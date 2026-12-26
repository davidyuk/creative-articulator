import { MESSAGES } from '../core/i18n';
import type { Locale, ProviderAvailability } from '../core/types';

export async function checkWebGPUAvailability(
  locale: Locale = 'ru'
): Promise<ProviderAvailability> {
  const t = MESSAGES[locale];
  if (typeof navigator === 'undefined' || !('gpu' in navigator) || !navigator.gpu) {
    return {
      available: false,
      reason: t.webgpuUnavailableMsg,
      hint: t.webgpuUnavailableHint,
    };
  }
  try {
    const gpu = navigator.gpu as { requestAdapter(): Promise<unknown | null> };
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      return {
        available: false,
        reason: t.webgpuNoAdapterMsg,
        hint: t.webgpuNoAdapterHint,
      };
    }
    return { available: true };
  } catch {
    return {
      available: false,
      reason: t.webgpuErrorMsg,
      hint: t.webgpuErrorHint,
    };
  }
}
