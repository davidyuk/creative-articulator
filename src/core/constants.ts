import { detectBrowserLocale } from './i18n';
import type { AppSettings, Axis, Locale } from './types';

export const INITIAL_AXES: Axis[] = [
  { left: 'проще', right: 'сложнее' },
  { left: 'наивней', right: 'умнее' },
  { left: 'добрее', right: 'злее' },
  { left: 'задушевнее', right: 'острее' },
  { left: 'мягче', right: 'безжалостней' },
  { left: 'теплее', right: 'холоднее' },
  { left: 'чинно', right: 'развязно' },
];

export const INITIAL_AXES_EN: Axis[] = [
  { left: 'simpler', right: 'more complex' },
  { left: 'more naive', right: 'smarter' },
  { left: 'kinder', right: 'meaner' },
  { left: 'warmer', right: 'sharper' },
  { left: 'softer', right: 'more ruthless' },
  { left: 'gentler', right: 'colder' },
  { left: 'polite', right: 'brazen' },
];

/**
 * Pool used by the parser to top up `nextAxes` when a small model returns fewer axes.
 * Follows the book canon: richer shading around trusting simplicity, touching naivety,
 * and living openness than around heavy intellectual complication.
 */
export const FALLBACK_AXES_POOL: Axis[] = [
  { left: 'простодушнее', right: 'лукавее' },
  { left: 'трогательнее', right: 'суше' },
  { left: 'теплее', right: 'холоднее' },
  { left: 'искреннее', right: 'ироничнее' },
  { left: 'открытей', right: 'язвительней' },
  { left: 'нежнее', right: 'резче' },
  { left: 'светлее', right: 'мрачнее' },
  { left: 'доверчивей', right: 'трезвее' },
  { left: 'живее', right: 'отстранённей' },
  { left: 'короче', right: 'обстоятельней' },
  { left: 'честнее', right: 'хитрее' },
  { left: 'книжно', right: 'разговорней' },
  { left: 'чинно', right: 'развязно' },
  { left: 'тише', right: 'громче' },
  { left: 'ближе', right: 'возвышенней' },
  { left: 'смешнее', right: 'печальней' },
  { left: 'по-домашнему', right: 'торжественней' },
  { left: 'ласковей', right: 'колче' },
  { left: 'яснее', right: 'загадочней' },
  { left: 'наивней', right: 'циничнее' },
  { left: 'детским голосом', right: 'взрослым тоном' },
];

export const FALLBACK_AXES_POOL_EN: Axis[] = [
  { left: 'artless', right: 'sly' },
  { left: 'tenderer', right: 'drier' },
  { left: 'warmer', right: 'colder' },
  { left: 'sincerer', right: 'more ironic' },
  { left: 'more open', right: 'more biting' },
  { left: 'gentler', right: 'blunter' },
  { left: 'brighter', right: 'darker' },
  { left: 'trusting', right: 'sober' },
  { left: 'livelier', right: 'detached' },
  { left: 'shorter', right: 'more elaborate' },
  { left: 'more honest', right: 'craftier' },
  { left: 'literary', right: 'colloquial' },
  { left: 'polite', right: 'brazen' },
  { left: 'quieter', right: 'louder' },
  { left: 'closer', right: 'loftier' },
  { left: 'funnier', right: 'sadder' },
  { left: 'homely', right: 'solemn' },
  { left: 'sweeter', right: 'pricklier' },
  { left: 'clearer', right: 'more cryptic' },
  { left: 'more naive', right: 'more cynical' },
  { left: 'childlike', right: 'world-weary' },
];

export function getInitialAxes(locale: Locale): Axis[] {
  return (locale === 'en' ? INITIAL_AXES_EN : INITIAL_AXES).map((a) => ({ ...a }));
}

export function getFallbackAxesPool(locale: Locale): Axis[] {
  return locale === 'en' ? FALLBACK_AXES_POOL_EN : FALLBACK_AXES_POOL;
}

export const INITIAL_SCORE = 0;

export const MAX_FACE_LENGTH = 1000;
export const MAX_FACES_PER_NODE = 5;
export const MIN_AXES_COUNT = 6;
export const MAX_AXES_COUNT = 7;

export function createDefaultSettings(): AppSettings {
  return {
    locale: detectBrowserLocale(),
    provider: 'webllm',
    openai: {
      baseUrl: 'http://localhost:11434/v1',
      apiKey: '',
      model: 'qwen2.5:3b',
    },
    webllm: {
      modelId: '',
    },
  };
}

export const DEFAULT_SETTINGS: AppSettings = createDefaultSettings();

export const STORAGE_KEY = 'macosoft.settings.v1';
export const MAX_SEED_LENGTH = 360;
