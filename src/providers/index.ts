import type {
  AppSettings,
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
import { ChromeAIProvider } from './chrome-ai';
import { MockProvider } from './mock';
import { OpenAICompatibleProvider } from './openai';
import { checkWebGPUAvailability } from './webgpu';

/**
 * Thin proxy that lazily imports `@mlc-ai/web-llm` only when the user actually
 * initializes WebLLM, keeping initial SPA load fast even on slow connections.
 */
class LazyWebLLMProvider implements LLMProvider {
  readonly kind = 'webllm' as const;
  private inner: LLMProvider | null = null;

  constructor(
    private readonly modelId: string,
    private readonly locale: Locale
  ) {}

  async checkAvailability(): Promise<ProviderAvailability> {
    return checkWebGPUAvailability(this.locale);
  }

  private async ensureInner(): Promise<LLMProvider> {
    if (!this.inner) {
      const mod = await import('./webllm');
      this.inner = new mod.WebLLMProvider(this.modelId, this.locale);
    }
    return this.inner;
  }

  async init(onProgress?: (progress: InitProgress) => void, signal?: AbortSignal): Promise<void> {
    const inner = await this.ensureInner();
    return inner.init(onProgress, signal);
  }

  async generateInitial(seedText: string, signal?: AbortSignal): Promise<GenerateInitialResult> {
    const inner = await this.ensureInner();
    return inner.generateInitial(seedText, signal);
  }

  async generateNextFace(
    params: GenerateNextFaceParams,
    signal?: AbortSignal
  ): Promise<GenerateNextFaceResult> {
    const inner = await this.ensureInner();
    return inner.generateNextFace(params, signal);
  }

  async shiftAxis(params: ShiftAxisParams, signal?: AbortSignal): Promise<ShiftAxisResult> {
    const inner = await this.ensureInner();
    return inner.shiftAxis(params, signal);
  }

  async dispose(): Promise<void> {
    const current = this.inner;
    this.inner = null;
    if (current) {
      await current.dispose();
    }
  }
}

export function createProvider(settings: AppSettings): LLMProvider {
  switch (settings.provider) {
    case 'mock':
      return new MockProvider(settings.locale);
    case 'chrome-ai':
      return new ChromeAIProvider(settings.locale);
    case 'openai':
      return new OpenAICompatibleProvider(settings.openai, settings.locale);
    case 'webllm':
      return new LazyWebLLMProvider(settings.webllm.modelId, settings.locale);
  }
}
