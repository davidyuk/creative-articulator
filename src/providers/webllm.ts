import {
  CreateWebWorkerMLCEngine,
  prebuiltAppConfig,
  type MLCEngineInterface,
  type ModelRecord,
} from '@mlc-ai/web-llm';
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
  RETRY_JSON_REMINDER,
  SYSTEM_PROMPT,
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
  WebLLMModelOption,
} from '../core/types';

function scoreModelCandidate(record: ModelRecord): number | null {
  const id = record.model_id;
  const lower = id.toLowerCase();

  // Only include chat/instruct models suitable for Russian text generation with q4f16_1
  if (!lower.includes('q4f16_1')) return null;
  if (
    lower.includes('embed') ||
    lower.includes('bge') ||
    lower.includes('whisper') ||
    lower.includes('coder') ||
    lower.includes('math')
  ) {
    return null;
  }

  if (/^qwen3-4b-q4f16_1/i.test(id)) return 100;
  if (/^qwen2\.5-3b-instruct-q4f16_1/i.test(id)) return 96;
  if (/^qwen3-1\.7b-q4f16_1/i.test(id)) return 88;
  if (/^qwen2\.5-1\.5b-instruct-q4f16_1/i.test(id)) return 84;
  if (/^qwen3\.5-4b-q4f16_1/i.test(id)) return 92;
  if (/^qwen3\.5-2b-q4f16_1/i.test(id)) return 82;
  if (/^qwen2\.5-7b-instruct-q4f16_1/i.test(id)) return 75;
  if (/^qwen3-0\.6b-q4f16_1/i.test(id)) return 55;
  if (/^qwen2\.5-0\.5b-instruct-q4f16_1/i.test(id)) return 50;
  return null;
}

function formatModelLabel(id: string): { label: string; sizeTag: string } {
  const sizeMatch = id.match(/(\d+(?:\.\d+)?B)/i);
  const sizeTag = sizeMatch ? sizeMatch[1].toUpperCase() : 'MLC';
  const clean = id
    .replace(/-q4f16_1-MLC$/i, '')
    .replace(/-MLC$/i, '')
    .replace(/-Instruct/i, ' Instruct');
  return { label: clean, sizeTag };
}

/**
 * Dynamically derives recommended models from `prebuiltAppConfig.model_list`
 * instead of relying on a single hardcoded model ID.
 */
export function listWebLLMModels(): WebLLMModelOption[] {
  const records = prebuiltAppConfig.model_list ?? [];
  const scored: WebLLMModelOption[] = [];

  for (const record of records) {
    const priority = scoreModelCandidate(record);
    if (priority === null) continue;
    const { label, sizeTag } = formatModelLabel(record.model_id);
    scored.push({
      id: record.model_id,
      label,
      sizeTag,
      vramMB: record.vram_required_MB,
      priority,
    });
  }

  scored.sort((a, b) => b.priority - a.priority || (a.vramMB ?? 0) - (b.vramMB ?? 0));

  // Fallback: if Qwen filter matched nothing in a future web-llm release, surface first compact q4f16_1 models
  if (scored.length === 0) {
    return records
      .filter((r) => r.model_id.toLowerCase().includes('q4f16_1') && (r.vram_required_MB ?? 0) <= 5000)
      .slice(0, 6)
      .map((r, idx) => {
        const { label, sizeTag } = formatModelLabel(r.model_id);
        return {
          id: r.model_id,
          label,
          sizeTag,
          vramMB: r.vram_required_MB,
          priority: 40 - idx,
        };
      });
  }

  // Deduplicate and return top balanced options (3B-4B + 1.5B/1.7B + compact fallback)
  return scored.slice(0, 6);
}

import { checkWebGPUAvailability } from './webgpu';

export { checkWebGPUAvailability };

export class WebLLMProvider implements LLMProvider {
  readonly kind = 'webllm' as const;
  private engine: MLCEngineInterface | null = null;
  private worker: Worker | null = null;
  private loadedModelId: string | null = null;
  private supportsJsonObjectFormat = true;

  constructor(private readonly requestedModelId: string) {}

  private resolveModelId(): string {
    const available = listWebLLMModels();
    if (
      this.requestedModelId &&
      prebuiltAppConfig.model_list.some((m) => m.model_id === this.requestedModelId)
    ) {
      return this.requestedModelId;
    }
    if (available.length > 0) return available[0].id;
    throw new Error('В prebuiltAppConfig не найдено подходящих моделей WebLLM.');
  }

  async checkAvailability(): Promise<ProviderAvailability> {
    return checkWebGPUAvailability();
  }

  async init(onProgress?: (progress: InitProgress) => void, signal?: AbortSignal): Promise<void> {
    const availability = await this.checkAvailability();
    if (!availability.available) {
      throw new Error(availability.reason ?? 'WebGPU недоступен');
    }

    const modelId = this.resolveModelId();
    if (this.engine && this.loadedModelId === modelId) {
      onProgress?.({ progress: 1, text: `Модель готова: ${modelId}` });
      return;
    }

    await this.dispose();

    if (signal?.aborted) {
      throw new DOMException('Загрузка отменена', 'AbortError');
    }

    const worker = new Worker(new URL('./webllm.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker = worker;

    const onAbort = () => {
      void this.dispose();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const engine = await CreateWebWorkerMLCEngine(
        worker,
        modelId,
        {
          initProgressCallback: (report) => {
            onProgress?.({
              progress: Math.max(0, Math.min(1, report.progress)),
              text: report.text,
            });
          },
        },
        {
          context_window_size: 2048,
        }
      );

      if (signal?.aborted) {
        await engine.unload().catch(() => {});
        worker.terminate();
        throw new DOMException('Загрузка отменена', 'AbortError');
      }

      this.engine = engine;
      this.loadedModelId = modelId;
      onProgress?.({ progress: 1, text: `Модель загружена: ${modelId}` });
    } catch (err) {
      worker.terminate();
      if (this.worker === worker) this.worker = null;
      this.engine = null;
      this.loadedModelId = null;
      throw err;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  private async runCompletion(
    userPrompt: string,
    signal?: AbortSignal,
    extraReminder?: string
  ): Promise<{ content: string; tokens: number }> {
    if (!this.engine) {
      throw new Error('Локальная модель WebLLM ещё не загружена.');
    }
    if (signal?.aborted) {
      throw new DOMException('Операция отменена', 'AbortError');
    }

    const onAbort = () => {
      void this.engine?.interruptGenerate();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const messages: Array<{ role: 'system' | 'user'; content: string }> = [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: extraReminder ? `${userPrompt}\n\n${extraReminder}` : userPrompt,
      },
    ];

    try {
      let response;
      if (this.supportsJsonObjectFormat) {
        try {
          response = await this.engine.chat.completions.create({
            messages,
            temperature: 0.8,
            max_tokens: 700,
            response_format: { type: 'json_object' },
          });
        } catch {
          this.supportsJsonObjectFormat = false;
          response = await this.engine.chat.completions.create({
            messages,
            temperature: 0.8,
            max_tokens: 700,
          });
        }
      } else {
        response = await this.engine.chat.completions.create({
          messages,
          temperature: 0.8,
          max_tokens: 700,
        });
      }

      if (signal?.aborted) {
        throw new DOMException('Операция отменена', 'AbortError');
      }

      const content = response.choices[0]?.message?.content;
      if (!content || !content.trim()) {
        throw new ParseError('Пустой ответ от WebLLM', '');
      }
      const reportedTokens = response.usage?.total_tokens;
      const tokens =
        typeof reportedTokens === 'number' && reportedTokens > 0
          ? Math.round(reportedTokens)
          : Math.max(1, Math.round((SYSTEM_PROMPT.length + userPrompt.length + content.length) / 3.6));
      return { content, tokens };
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  async generateInitial(seedText: string, signal?: AbortSignal): Promise<GenerateInitialResult> {
    const prompt = buildInitUserPrompt(seedText);
    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runCompletion(
        prompt,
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
    throw lastErr ?? new Error('Не удалось разобрать ответ WebLLM');
  }

  async generateNextFace(
    params: GenerateNextFaceParams,
    signal?: AbortSignal
  ): Promise<GenerateNextFaceResult> {
    const prompt = buildVariantUserPrompt(params);
    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runCompletion(
        prompt,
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
    throw lastErr ?? new Error('Не удалось разобрать ответ WebLLM');
  }

  async shiftAxis(params: ShiftAxisParams, signal?: AbortSignal): Promise<ShiftAxisResult> {
    const prompt = buildShiftUserPrompt(params);
    let lastErr: ParseError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { content: raw, tokens } = await this.runCompletion(
        prompt,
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
    throw lastErr ?? new Error('Не удалось разобрать ответ WebLLM');
  }

  async dispose(): Promise<void> {
    const engine = this.engine;
    const worker = this.worker;
    this.engine = null;
    this.worker = null;
    this.loadedModelId = null;

    if (engine) {
      await engine.unload().catch(() => {});
    }
    if (worker) {
      worker.terminate();
    }
  }
}
