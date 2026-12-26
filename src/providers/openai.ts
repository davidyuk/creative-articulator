import { getInitialAxes } from '../core/constants';
import { MESSAGES } from '../core/i18n';
import {
  ParseError,
  parseInitResponse,
  parseShiftResponse,
  parseVariantResponse,
} from '../core/parse';
import {
  buildInitUserPrompt,
  buildShiftUserPrompt,
  buildVariantUserPrompt,
  getRetryJsonReminder,
  getShiftResponseFormat,
  getSystemPrompt,
  INIT_RESPONSE_FORMAT,
  VARIANT_RESPONSE_FORMAT,
} from '../core/prompt';
import { resolveScore } from '../core/scoring';
import type {
  GenerateInitialResult,
  GenerateNextFaceParams,
  GenerateNextFaceResult,
  InitProgress,
  LLMProvider,
  Locale,
  OpenAISettings,
  ProviderAvailability,
  ShiftAxisParams,
  ShiftAxisResult,
} from '../core/types';

function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

function isLocalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]'
    );
  } catch {
    return /localhost|127\.0\.0\.1/.test(url);
  }
}

export function formatNetworkError(err: unknown, baseUrl: string, locale: Locale = 'ru'): string {
  const t = MESSAGES[locale];
  if (err instanceof TypeError && /failed to fetch|load failed|networkerror/i.test(err.message)) {
    if (isLocalUrl(baseUrl)) {
      return t.corsLocalHint;
    }
    return t.openaiNetworkError(baseUrl);
  }
  return err instanceof Error ? err.message : t.openaiUnknownNetworkError;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: {
    message?: string;
  };
}

interface CallChatResult {
  content: string;
  tokens: number;
}

type ResponseFormatMode = 'json_schema' | 'json_object' | 'none';
type PromptMode = 'init' | 'variant' | 'shift';

export class OpenAICompatibleProvider implements LLMProvider {
  readonly kind = 'openai' as const;
  private formatMode: ResponseFormatMode = 'json_schema';

  constructor(
    private readonly settings: OpenAISettings,
    private readonly locale: Locale = 'ru'
  ) {}

  private get baseUrl(): string {
    return normalizeBaseUrl(this.settings.baseUrl);
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const key = this.settings.apiKey.trim();
    if (key) {
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  }

  async checkAvailability(): Promise<ProviderAvailability> {
    const t = MESSAGES[this.locale];
    if (!this.baseUrl) {
      return { available: false, reason: t.errNoBaseUrl };
    }
    if (!this.settings.model.trim()) {
      return { available: false, reason: t.errNoModel };
    }

    try {
      const response = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: this.buildHeaders(),
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        return {
          available: false,
          reason: t.openaiServerHttp(response.status, text ? text.slice(0, 140) : ''),
        };
      }
      return { available: true };
    } catch (err) {
      const message = formatNetworkError(err, this.baseUrl, this.locale);
      return {
        available: false,
        reason: message,
        hint: isLocalUrl(this.baseUrl) ? t.openaiCorsHintShort : undefined,
      };
    }
  }

  async init(onProgress?: (progress: InitProgress) => void): Promise<void> {
    onProgress?.({ progress: 1, text: MESSAGES[this.locale].openaiConnected(this.settings.model) });
  }

  private async callChat(
    userPrompt: string,
    mode: PromptMode,
    signal?: AbortSignal,
    extraReminder?: string
  ): Promise<CallChatResult> {
    const systemPrompt = getSystemPrompt(this.locale);
    const messages: Array<{ role: 'system' | 'user'; content: string }> = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: extraReminder ? `${userPrompt}\n\n${extraReminder}` : userPrompt,
      },
    ];

    const attemptOrder: ResponseFormatMode[] =
      this.formatMode === 'json_schema'
        ? ['json_schema', 'json_object', 'none']
        : this.formatMode === 'json_object'
          ? ['json_object', 'none']
          : ['none'];

    let lastError: Error | null = null;

    for (const fmt of attemptOrder) {
      const body: Record<string, unknown> = {
        model: this.settings.model.trim(),
        messages,
        temperature: 0.85,
        max_tokens: 900,
      };

      if (fmt === 'json_schema') {
        body.response_format =
          mode === 'init'
            ? INIT_RESPONSE_FORMAT
            : mode === 'variant'
              ? VARIANT_RESPONSE_FORMAT
              : getShiftResponseFormat(this.locale);
      } else if (fmt === 'json_object') {
        body.response_format = { type: 'json_object' };
      }

      let response: Response;
      try {
        response = await fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify(body),
          signal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        throw new Error(formatNetworkError(err, this.baseUrl, this.locale));
      }

      if (response.status === 400 && fmt !== 'none') {
        this.formatMode = fmt === 'json_schema' ? 'json_object' : 'none';
        const errText = await response.text().catch(() => '');
        lastError = new Error(`HTTP 400: ${errText.slice(0, 200)}`);
        continue;
      }

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(`HTTP ${response.status}${errText ? `: ${errText.slice(0, 220)}` : ''}`);
      }

      const data = (await response.json()) as ChatCompletionResponse;
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new ParseError(MESSAGES[this.locale].openaiEmptyResponse, JSON.stringify(data));
      }

      const reportedTokens =
        typeof data.usage?.total_tokens === 'number' && data.usage.total_tokens > 0
          ? data.usage.total_tokens
          : (data.usage?.prompt_tokens ?? 0) + (data.usage?.completion_tokens ?? 0);
      const tokens =
        reportedTokens > 0
          ? Math.round(reportedTokens)
          : Math.max(1, Math.round((systemPrompt.length + userPrompt.length + content.length) / 3.6));

      this.formatMode = fmt;
      return { content, tokens };
    }

    throw lastError ?? new Error(MESSAGES[this.locale].openaiNoResponse);
  }

  async generateInitial(seedText: string, signal?: AbortSignal): Promise<GenerateInitialResult> {
    const prompt = buildInitUserPrompt(seedText, this.locale);

    let lastParseError: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.callChat(
        prompt,
        'init',
        signal,
        attempt === 1 ? getRetryJsonReminder(this.locale) : undefined
      );
      try {
        const parsed = parseInitResponse(raw, this.locale);
        const score = resolveScore(parsed.score, seedText, [parsed.face], 0);
        return {
          face: parsed.face,
          axes: getInitialAxes(this.locale),
          score,
          tokens,
          warning: parsed.note,
        };
      } catch (err) {
        if (err instanceof ParseError && attempt === 0) {
          lastParseError = err;
          continue;
        }
        throw err;
      }
    }
    throw lastParseError ?? new Error(MESSAGES[this.locale].openaiParseFailed);
  }

  async generateNextFace(
    params: GenerateNextFaceParams,
    signal?: AbortSignal
  ): Promise<GenerateNextFaceResult> {
    const prompt = buildVariantUserPrompt(params, this.locale);

    let lastParseError: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.callChat(
        prompt,
        'variant',
        signal,
        attempt === 1 ? getRetryJsonReminder(this.locale) : undefined
      );
      try {
        const parsed = parseVariantResponse(raw, params.existingFaces, this.locale);
        const score = resolveScore(
          parsed.score,
          params.seedText,
          [...params.existingFaces, parsed.face],
          params.stepIndex,
          params.currentScore
        );
        return {
          face: parsed.face,
          score,
          tokens,
          warning: parsed.note,
        };
      } catch (err) {
        if (err instanceof ParseError && attempt === 0) {
          lastParseError = err;
          continue;
        }
        throw err;
      }
    }
    throw lastParseError ?? new Error(MESSAGES[this.locale].openaiParseFailed);
  }

  async shiftAxis(params: ShiftAxisParams, signal?: AbortSignal): Promise<ShiftAxisResult> {
    const prompt = buildShiftUserPrompt(params, this.locale);

    let lastParseError: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.callChat(
        prompt,
        'shift',
        signal,
        attempt === 1 ? getRetryJsonReminder(this.locale) : undefined
      );
      try {
        const parsed = parseShiftResponse(raw, params.chosenAxis, this.locale);
        const score = resolveScore(
          parsed.score,
          params.seedText,
          [parsed.face],
          params.stepIndex + 1,
          params.currentScore
        );
        return {
          face: parsed.face,
          nextAxes: parsed.nextAxes,
          score,
          tokens,
          warning: parsed.note,
        };
      } catch (err) {
        if (err instanceof ParseError && attempt === 0) {
          lastParseError = err;
          continue;
        }
        throw err;
      }
    }
    throw lastParseError ?? new Error(MESSAGES[this.locale].openaiParseFailed);
  }

  dispose(): void {
    // Stateless HTTP client
  }
}
