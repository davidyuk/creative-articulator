import {
  buildExpressiveDirective,
  computePoleWeight,
  computeTargetMaxChars,
  simplifyPolePath,
} from './poles';
import type { GenerateNextFaceParams, ShiftAxisParams } from './types';

/**
 * Static Russian system prompt kept byte-for-byte identical across all steps
 * so WebLLM / Chrome AI / OpenAI-compatible engines can reuse their prefix cache.
 */
export const SYSTEM_PROMPT = `Ты — «креативный доводчик»: литературный инструмент пошаговой огранки мысли.
Никакого чата, приветствий, пояснений, преамбул, морализаторства, цензурных оговорок и markdown-разметки.
Твой единственный допустимый формат ответа — валидный JSON без лишнего текста до или после него.

Правила создания грани ("face"):
- Законченный русский текст в пределах указанного лимита символов (МАКС. СИМВОЛОВ), не требующий ручной правки.
- Следуй указанию ФОРМА: не раздувай и не пересказывай исходный тезис одними и теми же словами — на более глубоких шагах вводи новые выразительные средства (метафоры, контрасты, риторические вопросы, конкретные сцены, примеры, реплики, парадоксы).
- Если полюс помечен множителем (например, «жёстче ×3»), заметно усиливай его интонацию и регистр речи по сравнению с предыдущим шагом.
- При запросе новой грани (режим variant) она обязана отличаться от уже существующих граней синтаксически, ритмически и интонационно — другой угол подачи той же мысли, а не замена одного слова.
- Сохраняй живую точность и исходный нерв мысли; не размывай формулировки в безликие общие фразы.

Правила динамических смысловых осей ("nextAxes", для режима shift):
- Верни 6–7 новых пар полюсов формата {"left": "...", "right": "..."}.
- Не повторяй только что нажатую ось и не дублируй пары.
- Подбирай только смысловые, интонационные и эмоциональные оси (тон, температура, открытость, резкость, ирония, регистр речи) — без структурных осей вроде «тезис ↔ пример» или «утверждение ↔ вопрос».
- Раскрывай больше тонких нюансов в зоне доверительного простодушия, трогательной наивности и живой открытости, чем в тяжеловесном заумном усложнении.
- Каждая ось должна быть короткой (1–2 слова на полюс) и уместной именно в этой смысловой точке.

Поле "score":
- Одно целое положительное число (субъективная оценка удачности, выразительности и цельности варианта от 10 до 999).

Форматы JSON:
- Для новой грани при повороте кубика (variant): {"face": "строка", "score": целое число}
- Для сдвига по оси (shift): {"face": "строка", "nextAxes": [6–7 объектов {"left","right"}], "score": целое число}`;

export const RETRY_JSON_REMINDER =
  'Предыдущий ответ не удалось распарсить. Верни СТРОГО один валидный JSON-объект без markdown и без пояснений.';

export function buildInitUserPrompt(seedText: string): string {
  return [
    'РЕЖИМ: init',
    `ЗАРОДЫШ: ${seedText.trim()}`,
    `МАКС. СИМВОЛОВ: ${computeTargetMaxChars(0)}`,
    'Преврати этот сырой набросок в одну грамотную, законченную, выразительную формулировку на русском языке.',
    'Верни строго JSON: {"face": "...", "score": n}',
  ].join('\n');
}

export function buildVariantUserPrompt(params: GenerateNextFaceParams): string {
  const activePoles = simplifyPolePath(params.poleHistory);
  const weight = computePoleWeight(activePoles);
  const maxChars = computeTargetMaxChars(weight);
  const directive = buildExpressiveDirective(weight);
  const polesLine = activePoles.length > 0 ? activePoles.join(', ') : 'нет';
  const existingBlock = params.existingFaces
    .map((f, idx) => `${idx + 1}. ${f.trim()}`)
    .join('\n');

  return [
    'РЕЖИМ: variant',
    `ЯКОРЬ (исходный зародыш, храни его интенцию и «яд»): ${params.seedText.trim()}`,
    `АКТИВНЫЕ ПОЛЮСА: ${polesLine}`,
    `МАКС. СИМВОЛОВ: ${maxChars}`,
    directive,
    'УЖЕ СУЩЕСТВУЮЩИЕ ГРАНИ (НЕ ПОВТОРЯЙ ИХ СИНТАКСИС И ФОРМУЛИРОВКИ):',
    existingBlock,
    'Предложи одну новую, синтаксически и интонационно отличную грань той же мысли.',
    'Верни строго JSON: {"face": "...", "score": n}',
  ].join('\n');
}

export function buildShiftUserPrompt(params: ShiftAxisParams): string {
  const activePoles = simplifyPolePath([
    ...params.poleHistory,
    { pole: params.chosenPole, axis: params.chosenAxis },
  ]);
  const weight = computePoleWeight(activePoles);
  const maxChars = computeTargetMaxChars(weight);
  const directive = buildExpressiveDirective(weight);
  const polesLine = activePoles.length > 0 ? activePoles.join(', ') : 'нет';

  return [
    'РЕЖИМ: shift',
    `ЯКОРЬ (исходный зародыш, храни его интенцию и «яд»): ${params.seedText.trim()}`,
    `ТЕКУЩАЯ ГРАНЬ: ${params.currentText.trim()}`,
    `АКТИВНЫЕ ПОЛЮСА: ${polesLine}`,
    `МАКС. СИМВОЛОВ: ${maxChars}`,
    directive,
    'Сдвинь текущую грань в соответствии со всеми активными полюсами, не теряя исходного нерва якоря.',
    'Создай 1 законченную грань и 6–7 новых контекстных осей (не дублируй нажатую ось).',
    'Верни строго JSON: {"face": "...", "nextAxes": [{"left": "...", "right": "..."}], "score": n}',
  ].join('\n');
}

export const INIT_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'articulator_init',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['face', 'score'],
      properties: {
        face: { type: 'string' },
        score: { type: 'integer' },
      },
    },
  },
};

export const VARIANT_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'articulator_variant',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['face', 'score'],
      properties: {
        face: { type: 'string' },
        score: { type: 'integer' },
      },
    },
  },
};

export const SHIFT_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'articulator_shift',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['face', 'nextAxes', 'score'],
      properties: {
        face: { type: 'string' },
        nextAxes: {
          type: 'array',
          minItems: 6,
          maxItems: 7,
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
        score: { type: 'integer' },
      },
    },
  },
};
