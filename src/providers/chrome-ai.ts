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

export async function checkChromeAIAvailability(): Promise<ProviderAvailability> {
  const status = await getChromeAIStatus();
  switch (status) {
    case 'available':
      return { available: true };
    case 'downloadable':
      return {
        available: true,
        reason: 'Модель Gemini Nano готова к загрузке (~4 ГБ весов, Chrome требует ~22 ГБ свободно на диске).',
      };
    case 'downloading':
      return {
        available: true,
        reason: 'Chrome уже скачивает Gemini Nano…',
      };
    case 'unavailable':
      return {
        available: false,
        reason: 'Gemini Nano недоступен на этом устройстве или не хватает свободного места (~22 ГБ).',
        hint: 'Проверьте chrome://on-device-internals либо переключитесь на WebLLM, OpenAI API или Mock.',
      };
    case 'unsupported':
    default:
      return {
        available: false,
        reason: 'Встроенный Chrome Prompt API (LanguageModel) не обнаружен в этом браузере.',
        hint: 'Нужен десктопный Chrome 148+ с включённым on-device AI. Можно использовать WebLLM, OpenAI API или Mock.',
      };
  }
}

export class ChromeAIProvider implements LLMProvider {
  readonly kind = 'chrome-ai' as const;
  private baseSession: ChromeAISession | null = null;
  private supportsConstraint = true;

  async checkAvailability(): Promise<ProviderAvailability> {
    return checkChromeAIAvailability();
  }

  async init(onProgress?: (progress: InitProgress) => void, signal?: AbortSignal): Promise<void> {
    const api = getLanguageModelAPI();
    if (!api) {
      throw new Error('В этом браузере недоступен встроенный API LanguageModel (Gemini Nano).');
    }

    const status = await api.availability();
    if (status === 'unavailable') {
      throw new Error(
        'Gemini Nano недоступен на этом устройстве (проверьте требования и chrome://on-device-internals).'
      );
    }

    if (this.baseSession) {
      onProgress?.({ progress: 1, text: 'Gemini Nano готов' });
      return;
    }

    if (signal?.aborted) {
      throw new DOMException('Операция отменена', 'AbortError');
    }

    if (status === 'downloadable' || status === 'downloading') {
      onProgress?.({ progress: 0.02, text: 'Загрузка Gemini Nano в Chrome…' });
    } else {
      onProgress?.({ progress: 0.4, text: 'Инициализация сессии Gemini Nano…' });
    }

    const session = await api.create({
      initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
      signal,
      monitor(monitor) {
        monitor.addEventListener('downloadprogress', (event) => {
          const loaded = typeof event.loaded === 'number' ? event.loaded : 0;
          const total = typeof event.total === 'number' && event.total > 0 ? event.total : 1;
          const ratio = Math.max(0, Math.min(1, loaded / total));
          onProgress?.({
            progress: ratio,
            text: `Загрузка Gemini Nano… ${Math.round(ratio * 100)}%`,
          });
        });
      },
    });

    if (signal?.aborted) {
      session.destroy();
      throw new DOMException('Операция отменена', 'AbortError');
    }

    this.baseSession = session;
    onProgress?.({ progress: 1, text: 'Gemini Nano готов' });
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
    if (!this.baseSession) {
      await this.init(undefined, signal);
    }
    const base = this.baseSession;
    if (!base) {
      throw new Error('Не удалось создать сессию Gemini Nano.');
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
          initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
          signal,
        });
        shouldDestroyWorking = true;
      }
    } else {
      const api = getLanguageModelAPI();
      if (!api) throw new Error('LanguageModel API недоступен.');
      workingSession = await api.create({
        initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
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
        throw new ParseError('Пустой ответ от Gemini Nano', '');
      }
      const tokens = Math.max(
        1,
        Math.round((SYSTEM_PROMPT.length + fullPrompt.length + response.length) / 3.6)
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
    const prompt = buildInitUserPrompt(seedText);
    const schema = INIT_RESPONSE_FORMAT.json_schema.schema as Record<string, unknown>;

    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runPrompt(
        prompt,
        schema,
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
          lastErr = err;
          continue;
        }
        throw err;
      }
    }
    throw lastErr ?? new Error('Не удалось разобрать ответ Gemini Nano');
  }

  async generateNextFace(
    params: GenerateNextFaceParams,
    signal?: AbortSignal
  ): Promise<GenerateNextFaceResult> {
    const prompt = buildVariantUserPrompt(params);
    const schema = VARIANT_RESPONSE_FORMAT.json_schema.schema as Record<string, unknown>;

    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runPrompt(
        prompt,
        schema,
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
          lastErr = err;
          continue;
        }
        throw err;
      }
    }
    throw lastErr ?? new Error('Не удалось разобрать ответ Gemini Nano');
  }

  async shiftAxis(params: ShiftAxisParams, signal?: AbortSignal): Promise<ShiftAxisResult> {
    const prompt = buildShiftUserPrompt(params);
    const schema = SHIFT_RESPONSE_FORMAT.json_schema.schema as Record<string, unknown>;

    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runPrompt(
        prompt,
        schema,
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
          lastErr = err;
          continue;
        }
        throw err;
      }
    }
    throw lastErr ?? new Error('Не удалось разобрать ответ Gemini Nano');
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
