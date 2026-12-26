import { INITIAL_AXES } from '../core/constants';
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
  INIT_RESPONSE_FORMAT,
  RETRY_JSON_REMINDER,
  SHIFT_RESPONSE_FORMAT,
  SYSTEM_PROMPT,
  VARIANT_RESPONSE_FORMAT,
} from '../core/prompt';
import { resolveScores } from '../core/scoring';
import type {
  GenerateInitialResult,
  GenerateNextFaceParams,
  GenerateNextFaceResult,
  InitProgress,
  LLMProvider,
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

export function formatNetworkError(err: unknown, baseUrl: string): string {
  if (err instanceof TypeError && /failed to fetch|load failed|networkerror/i.test(err.message)) {
    if (isLocalUrl(baseUrl)) {
      return (
        'Не удалось подключиться к локальному серверу (возможна блокировка CORS). ' +
        'Для Ollama запустите с OLLAMA_ORIGINS=* ; для llama-server включите CORS (--props / прокси с заголовками Access-Control-Allow-Origin).'
      );
    }
    return `Сетевая ошибка при обращении к ${baseUrl}. Проверьте URL и настройки CORS на сервере.`;
  }
  return err instanceof Error ? err.message : 'Неизвестная ошибка сети';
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

  constructor(private readonly settings: OpenAISettings) {}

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
    if (!this.baseUrl) {
      return { available: false, reason: 'Не указан baseUrl.' };
    }
    if (!this.settings.model.trim()) {
      return { available: false, reason: 'Не указано имя модели.' };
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
          reason: `Сервер ответил HTTP ${response.status}${text ? `: ${text.slice(0, 140)}` : ''}`,
        };
      }
      return { available: true };
    } catch (err) {
      const message = formatNetworkError(err, this.baseUrl);
      return {
        available: false,
        reason: message,
        hint: isLocalUrl(this.baseUrl)
          ? 'Ollama: OLLAMA_ORIGINS=* ollama serve · llama-server: проверьте CORS'
          : undefined,
      };
    }
  }

  async init(onProgress?: (progress: InitProgress) => void): Promise<void> {
    onProgress?.({ progress: 1, text: `Подключено к ${this.settings.model}` });
  }

  private async callChat(
    userPrompt: string,
    mode: PromptMode,
    signal?: AbortSignal,
    extraReminder?: string
  ): Promise<CallChatResult> {
    const messages: Array<{ role: 'system' | 'user'; content: string }> = [
      { role: 'system', content: SYSTEM_PROMPT },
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
        max_tokens: 550,
      };

      if (fmt === 'json_schema') {
        body.response_format =
          mode === 'init'
            ? INIT_RESPONSE_FORMAT
            : mode === 'variant'
              ? VARIANT_RESPONSE_FORMAT
              : SHIFT_RESPONSE_FORMAT;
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
        throw new Error(formatNetworkError(err, this.baseUrl));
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
        throw new ParseError('Пустой ответ модели', JSON.stringify(data));
      }

      const reportedTokens =
        typeof data.usage?.total_tokens === 'number' && data.usage.total_tokens > 0
          ? data.usage.total_tokens
          : (data.usage?.prompt_tokens ?? 0) + (data.usage?.completion_tokens ?? 0);
      const tokens =
        reportedTokens > 0
          ? Math.round(reportedTokens)
          : Math.max(1, Math.round((SYSTEM_PROMPT.length + userPrompt.length + content.length) / 3.6));

      this.formatMode = fmt;
      return { content, tokens };
    }

    throw lastError ?? new Error('Не удалось получить ответ от OpenAI-compatible сервера');
  }

  async generateInitial(seedText: string, signal?: AbortSignal): Promise<GenerateInitialResult> {
    const prompt = buildInitUserPrompt(seedText);

    let lastParseError: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.callChat(
        prompt,
        'init',
        signal,
        attempt === 1 ? RETRY_JSON_REMINDER : undefined
      );
      try {
        const parsed = parseInitResponse(raw);
        const scores = resolveScores(parsed.scores, seedText, [parsed.face], 0);
        return {
          face: parsed.face,
          axes: INITIAL_AXES.map((a) => ({ ...a })),
          scores,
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
    throw lastParseError ?? new Error('Не удалось распарсить ответ модели');
  }

  async generateNextFace(
    params: GenerateNextFaceParams,
    signal?: AbortSignal
  ): Promise<GenerateNextFaceResult> {
    const prompt = buildVariantUserPrompt(params);

    let lastParseError: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.callChat(
        prompt,
        'variant',
        signal,
        attempt === 1 ? RETRY_JSON_REMINDER : undefined
      );
      try {
        const parsed = parseVariantResponse(raw, params.existingFaces);
        const scores = resolveScores(
          parsed.scores,
          params.seedText,
          [...params.existingFaces, parsed.face],
          params.stepIndex,
          params.currentScores
        );
        return {
          face: parsed.face,
          scores,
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
    throw lastParseError ?? new Error('Не удалось распарсить ответ модели');
  }

  async shiftAxis(params: ShiftAxisParams, signal?: AbortSignal): Promise<ShiftAxisResult> {
    const prompt = buildShiftUserPrompt(params);

    let lastParseError: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.callChat(
        prompt,
        'shift',
        signal,
        attempt === 1 ? RETRY_JSON_REMINDER : undefined
      );
      try {
        const parsed = parseShiftResponse(raw, params.chosenAxis);
        const scores = resolveScores(
          parsed.scores,
          params.seedText,
          [parsed.face],
          params.stepIndex + 1,
          params.currentScores
        );
        return {
          face: parsed.face,
          nextAxes: parsed.nextAxes,
          scores,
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
    throw lastParseError ?? new Error('Не удалось распарсить ответ модели');
  }

  dispose(): void {
    // Stateless HTTP client
  }
}
