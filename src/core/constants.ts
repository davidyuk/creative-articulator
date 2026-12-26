import type { AppSettings, Axis, ManitouScores } from './types';

export const INITIAL_AXES: Axis[] = [
  { left: 'проще', right: 'сложнее' },
  { left: 'наивней', right: 'умнее' },
  { left: 'добрее', right: 'злее' },
  { left: 'задушевнее', right: 'острее' },
  { left: 'мягче', right: 'безжалостней' },
];

/**
 * Pool used by the parser to top up `nextAxes` when a small model returns fewer than 4 axes.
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
  { left: 'ближе', right: 'возвышенней' },
  { left: 'смешнее', right: 'печальней' },
  { left: 'по-домашнему', right: 'торжественней' },
  { left: 'ласковей', right: 'колче' },
  { left: 'яснее', right: 'загадочней' },
  { left: 'наивней', right: 'циничнее' },
  { left: 'детским голосом', right: 'взрослым тоном' },
];

export const INITIAL_SCORES: ManitouScores = [0, 0, 0];

export const MAX_FACE_LENGTH = 420;
export const MAX_FACES_PER_NODE = 5;
export const MIN_AXES_COUNT = 4;
export const MAX_AXES_COUNT = 5;

export const DEFAULT_SETTINGS: AppSettings = {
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

export const STORAGE_KEY = 'macosoft.settings.v1';
export const MAX_SEED_LENGTH = 360;
