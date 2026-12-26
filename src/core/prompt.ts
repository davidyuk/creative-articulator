import type { GenerateNextFaceParams, ShiftAxisParams } from './types';

/**
 * Static Russian system prompt kept byte-for-byte identical across all steps
 * so WebLLM / Chrome AI / OpenAI-compatible engines can reuse their prefix cache.
 */
export const SYSTEM_PROMPT = `Ты — «креативный доводчик» MACOSOFT: литературный инструмент пошаговой огранки мысли.
Никакого чата, приветствий, пояснений, преамбул, морализаторства, цензурных оговорок и markdown-разметки.
Твой единственный допустимый формат ответа — валидный JSON без лишнего текста до или после него.

Правила создания грани ("face"):
- Одна законченная русская сентенция (1–2 предложения, ориентир до 260 символов), не требующая ручной правки.
- При запросе новой грани (режим variant) она обязана отличаться от уже существующих граней синтаксически, ритмически и интонационно — другой угол подачи той же мысли, а не замена одного слова.
- Сохраняй живую точность и исходный нерв мысли; не размывай формулировки в безликие общие фразы.

Правила динамических смысловых осей ("nextAxes", для режима shift):
- Верни 4–5 новых пар полюсов формата {"left": "...", "right": "..."}.
- Не повторяй только что нажатую ось и не дублируй пары.
- Канон MACOSOFT: раскрывай больше тонких нюансов в зоне доверительного простодушия, трогательной наивности и живой открытости, чем в тяжеловесном заумном усложнении.
- Каждая ось должна быть короткой (1–2 слова на полюс) и уместной именно в этой смысловой точке.

Поле "scores":
- Массив из 3 целых положительных чисел (субъективная оценка удачности, выразительности и цельности варианта от 10 до 999).

Форматы JSON:
- Для первичной огранки (init): {"face": "строка", "scores": [3 целых числа]}
- Для новой грани при повороте кубика (variant): {"face": "строка", "scores": [3 целых числа]}
- Для сдвига по оси (shift): {"face": "строка", "nextAxes": [4–5 объектов {"left","right"}], "scores": [3 целых числа]}`;

export const RETRY_JSON_REMINDER =
  'Предыдущий ответ не удалось распарсить. Верни СТРОГО один валидный JSON-объект без markdown и без пояснений.';

export function buildInitUserPrompt(seedText: string): string {
  return [
    'РЕЖИМ: init',
    `ЗАРОДЫШ: ${seedText.trim()}`,
    'Преврати этот сырой набросок в одну грамотную, законченную, выразительную формулировку на русском языке.',
    'Верни строго JSON: {"face": "...", "scores": [n1, n2, n3]}',
  ].join('\n');
}

export function buildVariantUserPrompt(params: GenerateNextFaceParams): string {
  const existingBlock = params.existingFaces
    .map((f, idx) => `${idx + 1}. ${f.trim()}`)
    .join('\n');
  const poleLine = params.nodePole
    ? `ТОНАЛЬНОСТЬ ЭТОЙ ТОЧКИ: ${params.nodePole}`
    : 'ТОНАЛЬНОСТЬ: исходная огранка';
  return [
    'РЕЖИМ: variant',
    `ЯКОРЬ (исходный зародыш, храни его интенцию и «яд»): ${params.seedText.trim()}`,
    poleLine,
    'УЖЕ СУЩЕСТВУЮЩИЕ ГРАНИ (НЕ ПОВТОРЯЙ ИХ СИНТАКСИС И ФОРМУЛИРОВКИ):',
    existingBlock,
    'Предложи одну новую, синтаксически и интонационно отличную грань той же мысли.',
    'Верни строго JSON: {"face": "...", "scores": [n1, n2, n3]}',
  ].join('\n');
}

export function buildShiftUserPrompt(params: ShiftAxisParams): string {
  const recent = params.recentPoles.slice(-3);
  const recentLine = recent.length > 0 ? recent.join(' → ') : 'нет';
  return [
    'РЕЖИМ: shift',
    `ЯКОРЬ (исходный зародыш, храни его интенцию и «яд»): ${params.seedText.trim()}`,
    `ТЕКУЩАЯ ГРАНЬ: ${params.currentText.trim()}`,
    `ВЫБРАННЫЙ ПОЛЮС ОСИ (${params.chosenAxis.left} ↔ ${params.chosenAxis.right}): ${params.chosenPole}`,
    `НЕДАВНИЕ ПОЛЮСА: ${recentLine}`,
    'Сдвинь текущую грань в сторону выбранного полюса, не теряя исходного нерва якоря.',
    'Создай 1 законченную грань и 4–5 новых контекстных осей (не дублируй нажатую ось).',
    'Верни строго JSON: {"face": "...", "nextAxes": [{"left": "...", "right": "..."}], "scores": [n1, n2, n3]}',
  ].join('\n');
}

export const INIT_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'macosoft_init',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['face', 'scores'],
      properties: {
        face: { type: 'string' },
        scores: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: { type: 'integer' },
        },
      },
    },
  },
};

export const VARIANT_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'macosoft_variant',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['face', 'scores'],
      properties: {
        face: { type: 'string' },
        scores: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: { type: 'integer' },
        },
      },
    },
  },
};

export const SHIFT_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'macosoft_shift',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['face', 'nextAxes', 'scores'],
      properties: {
        face: { type: 'string' },
        nextAxes: {
          type: 'array',
          minItems: 4,
          maxItems: 5,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['left', 'right'],
            properties: {
              left: { type: 'string' },
              right: { type: 'string' },
            },
          },
        },
        scores: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: { type: 'integer' },
        },
      },
    },
  },
};
