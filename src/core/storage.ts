import { DEFAULT_SETTINGS, STORAGE_KEY } from './constants';
import type { AppSettings, ProviderKind } from './types';

function isProviderKind(value: unknown): value is ProviderKind {
  return value === 'webllm' || value === 'chrome-ai' || value === 'openai' || value === 'mock';
}

export function loadSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      provider: isProviderKind(parsed.provider) ? parsed.provider : DEFAULT_SETTINGS.provider,
      openai: {
        baseUrl:
          typeof parsed.openai?.baseUrl === 'string' && parsed.openai.baseUrl.trim()
            ? parsed.openai.baseUrl.trim()
            : DEFAULT_SETTINGS.openai.baseUrl,
        apiKey: typeof parsed.openai?.apiKey === 'string' ? parsed.openai.apiKey : '',
        model:
          typeof parsed.openai?.model === 'string' && parsed.openai.model.trim()
            ? parsed.openai.model.trim()
            : DEFAULT_SETTINGS.openai.model,
      },
      webllm: {
        modelId: typeof parsed.webllm?.modelId === 'string' ? parsed.webllm.modelId : '',
      },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const TIMING_STORAGE_KEY = 'macosoft.timing.v1';

const DEFAULT_LATENCY_MS: Record<ProviderKind, number> = {
  mock: 320,
  openai: 4500,
  'chrome-ai': 3500,
  webllm: 6500,
};

function readTimingMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(TIMING_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function loadEstimatedLatency(provider: ProviderKind, mode: 'shift' | 'variant'): number {
  const map = readTimingMap();
  const key = `${provider}:${mode}`;
  const stored = map[key];
  if (typeof stored === 'number' && Number.isFinite(stored) && stored >= 200 && stored <= 30000) {
    return stored;
  }
  return DEFAULT_LATENCY_MS[provider];
}

export function recordLatency(
  provider: ProviderKind,
  mode: 'shift' | 'variant',
  elapsedMs: number
): number {
  const clamped = Math.max(200, Math.min(30000, Math.round(elapsedMs)));
  const prev = loadEstimatedLatency(provider, mode);
  const next = Math.round(prev * 0.45 + clamped * 0.55);
  try {
    const map = readTimingMap();
    map[`${provider}:${mode}`] = next;
    window.localStorage.setItem(TIMING_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
  return next;
}
