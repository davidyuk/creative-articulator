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
  ProviderAvailability,
  ShiftAxisParams,
  ShiftAxisResult,
} from '../core/types';

export type ChromeAIRawStatus =
  | 'unsupported'
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'available';

interface ChromeAIDownloadProgressEvent extends Event {
  loaded?: number;
  total?: number;
}

interface ChromeAIMonitor {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: ChromeAIDownloadProgressEvent) => void
  ): void;
}

interface ChromeAISession {
  prompt(
    input: string,
    options?: {
      responseConstraint?: Record<string, unknown>;
      signal?: AbortSignal;
    }
  ): Promise<string>;
  clone?(options?: { signal?: AbortSignal }): Promise<ChromeAISession>;
  destroy(): void;
}

interface ChromeAILanguageModelAPI {
  availability(): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create(options?: {
    initialPrompts?: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    signal?: AbortSignal;
    monitor?: (monitor: ChromeAIMonitor) => void;
    temperature?: number;
    topK?: number;
  }): Promise<ChromeAISession>;
}

function getLanguageModelAPI(): ChromeAILanguageModelAPI | null {
  const api = (globalThis as { LanguageModel?: ChromeAILanguageModelAPI }).LanguageModel;
  if (!api || typeof api.availability !== 'function' || typeof api.create !== 'function') {
    return null;
  }
  return api;
}

export async function getChromeAIStatus(): Promise<ChromeAIRawStatus> {
  const api = getLanguageModelAPI();
  if (!api) return 'unsupported';
  try {
    return await api.availability();
  } catch {
    return 'unavailable';
  }
}

export async function checkChromeAIAvailability(
  locale: Locale = 'ru'
): Promise<ProviderAvailability> {
  const t = MESSAGES[locale];
  const status = await getChromeAIStatus();
  switch (status) {
    case 'available':
      return { available: true };
    case 'downloadable':
      return { available: true, reason: t.nanoDownloadableHint };
    case 'downloading':
      return { available: true, reason: t.nanoDownloadingHint };
    case 'unavailable':
      return { available: false, reason: t.nanoUnavailableMsg, hint: t.nanoUnavailableHint };
    case 'unsupported':
    default:
      return { available: false, reason: t.nanoUnsupportedMsg, hint: t.nanoUnsupportedHint };
  }
}

export class ChromeAIProvider implements LLMProvider {
  readonly kind = 'chrome-ai' as const;
  private baseSession: ChromeAISession | null = null;
  private supportsConstraint = true;

  constructor(private readonly locale: Locale = 'ru') {}

  async checkAvailability(): Promise<ProviderAvailability> {
    return checkChromeAIAvailability(this.locale);
  }

  async init(onProgress?: (progress: InitProgress) => void, signal?: AbortSignal): Promise<void> {
    const t = MESSAGES[this.locale];
    const api = getLanguageModelAPI();
    if (!api) {
      throw new Error(t.nanoApiMissing);
    }

    const status = await api.availability();
    if (status === 'unavailable') {
      throw new Error(t.nanoUnavailableRuntime);
    }

    if (this.baseSession) {
      onProgress?.({ progress: 1, text: t.nanoReadyProgress });
      return;
    }

    if (signal?.aborted) {
      throw new DOMException(t.operationCancelled, 'AbortError');
    }

    if (status === 'downloadable' || status === 'downloading') {
      onProgress?.({ progress: 0.02, text: t.nanoDownloadingChrome });
    } else {
      onProgress?.({ progress: 0.4, text: t.nanoInitSession });
    }

    const session = await api.create({
      initialPrompts: [{ role: 'system', content: getSystemPrompt(this.locale) }],
      signal,
      monitor(monitor) {
        monitor.addEventListener('downloadprogress', (event) => {
          const loaded = typeof event.loaded === 'number' ? event.loaded : 0;
          const total = typeof event.total === 'number' && event.total > 0 ? event.total : 1;
          const ratio = Math.max(0, Math.min(1, loaded / total));
          onProgress?.({
            progress: ratio,
            text: t.nanoDownloadProgress(Math.round(ratio * 100)),
          });
        });
      },
    });

    if (signal?.aborted) {
      session.destroy();
      throw new DOMException(t.operationCancelled, 'AbortError');
    }

    this.baseSession = session;
    onProgress?.({ progress: 1, text: t.nanoReadyProgress });
  }

  /**
   * Executes one stateless prompt by cloning the system-primed base session
   * (so context never bleeds across steps and prefix cache stays warm).
   */
  private async runPrompt(
    userPrompt: string,
    schema: Record<string, unknown>,
    signal?: AbortSignal,
    extraReminder?: string
  ): Promise<{ content: string; tokens: number }> {
    const t = MESSAGES[this.locale];
    if (!this.baseSession) {
      await this.init(undefined, signal);
    }
    const base = this.baseSession;
    if (!base) {
      throw new Error(t.nanoSessionCreateFailed);
    }

    const fullPrompt = extraReminder ? `${userPrompt}\n\n${extraReminder}` : userPrompt;

    let workingSession: ChromeAISession;
    let shouldDestroyWorking = false;

    if (typeof base.clone === 'function') {
      try {
        workingSession = await base.clone({ signal });
        shouldDestroyWorking = true;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        const api = getLanguageModelAPI();
        if (!api) throw err;
        workingSession = await api.create({
          initialPrompts: [{ role: 'system', content: getSystemPrompt(this.locale) }],
          signal,
        });
        shouldDestroyWorking = true;
      }
    } else {
      const api = getLanguageModelAPI();
      if (!api) throw new Error(t.nanoApiMissing);
      workingSession = await api.create({
        initialPrompts: [{ role: 'system', content: getSystemPrompt(this.locale) }],
        signal,
      });
      shouldDestroyWorking = true;
    }

    try {
      let response: string;
      if (this.supportsConstraint) {
        try {
          response = await workingSession.prompt(fullPrompt, {
            responseConstraint: schema,
            signal,
          });
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') throw err;
          // Fallback to unconstrained prompting if this Chrome build rejects the schema
          this.supportsConstraint = false;
          response = await workingSession.prompt(fullPrompt, { signal });
        }
      } else {
        response = await workingSession.prompt(fullPrompt, { signal });
      }

      if (!response || !response.trim()) {
        throw new ParseError(t.nanoEmptyResponse, '');
      }
      const tokens = Math.max(
        1,
        Math.round((getSystemPrompt(this.locale).length + fullPrompt.length + response.length) / 3.6)
      );
      return { content: response, tokens };
    } finally {
      if (shouldDestroyWorking) {
        try {
          workingSession.destroy();
        } catch {
          // Ignore double-destroy
        }
      }
    }
  }

  async generateInitial(seedText: string, signal?: AbortSignal): Promise<GenerateInitialResult> {
    const prompt = buildInitUserPrompt(seedText, this.locale);
    const schema = INIT_RESPONSE_FORMAT.json_schema.schema as Record<string, unknown>;

    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runPrompt(
        prompt,
        schema,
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
          lastErr = err;
          continue;
        }
        throw err;
      }
    }
    throw lastErr ?? new Error(MESSAGES[this.locale].nanoParseFailed);
  }

  async generateNextFace(
    params: GenerateNextFaceParams,
    signal?: AbortSignal
  ): Promise<GenerateNextFaceResult> {
    const prompt = buildVariantUserPrompt(params, this.locale);
    const schema = VARIANT_RESPONSE_FORMAT.json_schema.schema as Record<string, unknown>;

    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runPrompt(
        prompt,
        schema,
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
          lastErr = err;
          continue;
        }
        throw err;
      }
    }
    throw lastErr ?? new Error(MESSAGES[this.locale].nanoParseFailed);
  }

  async shiftAxis(params: ShiftAxisParams, signal?: AbortSignal): Promise<ShiftAxisResult> {
    const prompt = buildShiftUserPrompt(params, this.locale);
    const schema = getShiftResponseFormat(this.locale).json_schema.schema as Record<string, unknown>;

    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runPrompt(
        prompt,
        schema,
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
          lastErr = err;
          continue;
        }
        throw err;
      }
    }
    throw lastErr ?? new Error(MESSAGES[this.locale].nanoParseFailed);
  }

  dispose(): void {
    const session = this.baseSession;
    this.baseSession = null;
    if (session) {
      try {
        session.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
