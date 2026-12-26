import type { ProviderAvailability } from '../core/types';

export async function checkWebGPUAvailability(): Promise<ProviderAvailability> {
  if (typeof navigator === 'undefined' || !('gpu' in navigator) || !navigator.gpu) {
    return {
      available: false,
      reason: 'В этом браузере недоступен WebGPU.',
      hint: 'Включите «Муляж» для быстрой проверки UX или подключите OpenAI-compatible (Ollama / llama-server / облако).',
    };
  }
  try {
    const gpu = navigator.gpu as { requestAdapter(): Promise<unknown | null> };
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      return {
        available: false,
        reason: 'Не найден совместимый WebGPU-адаптер.',
        hint: 'Попробуйте современный Chrome/Edge с аппаратным ускорением, либо переключитесь на Муляж / OpenAI-compatible.',
      };
    }
    return { available: true };
  } catch {
    return {
      available: false,
      reason: 'Ошибка инициализации WebGPU.',
      hint: 'Переключитесь на Муляж или OpenAI-compatible.',
    };
  }
}
