import {
  buildExpressiveDirective,
  computePoleWeight,
  computeTargetMaxChars,
  simplifyPolePath,
} from './poles';
import type { GenerateNextFaceParams, Locale, ShiftAxisParams } from './types';

/**
 * Static system prompts kept byte-for-byte identical per locale
 * so WebLLM / Chrome AI / OpenAI-compatible engines reuse their prefix cache.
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

export const SYSTEM_PROMPT_EN = `You are the "Creative Articulator": a literary instrument for step-by-step sculpting of a thought.
No chat, greetings, explanations, preambles, moralizing, disclaimers, or markdown formatting.
Your only valid output is raw JSON with no extra text before or after it.

Rules for generating a face ("face"):
- A polished, self-contained English text within the specified character cap (MAX CHARS), needing no manual editing.
- Follow the FORM directive: do not pad or paraphrase the seed thesis with the same words — on deeper steps introduce new expressive devices (metaphors, contrasts, rhetorical questions, concrete scenes, examples, dialogue lines, paradoxes).
- When a pole carries a multiplier (e.g. "sharper ×3"), noticeably intensify its tone and register compared to the previous step.
- In variant mode, the new face must differ from existing faces syntactically, rhythmically, and intonationally — a genuinely different angle, not a synonym swap.
- Preserve vivid precision and the original nerve of the thought; never dilute it into bland generalities.

Rules for dynamic semantic axes ("nextAxes", for shift mode):
- Return 6–7 fresh pole pairs formatted as {"left": "...", "right": "..."}.
- Do not repeat the axis that was just clicked and do not duplicate pairs.
- Choose only semantic, tonal, and emotional axes (tone, warmth, openness, edge, irony, speech register) — avoid structural axes like "thesis ↔ example" or "statement ↔ question".
- Open richer shades around trusting simplicity, touching naivety, and living openness than around heavy-handed intellectual complication.
- Keep each pole short (1–2 words) and fitting for this exact point in the trajectory.

Field "score":
- One positive integer (subjective rating of craft, resonance, and coherence from 10 to 999).

JSON formats:
- For a new face on cube turn (variant): {"face": "string", "score": integer}
- For an axis shift (shift): {"face": "string", "nextAxes": [6–7 objects {"left","right"}], "score": integer}`;

export function getSystemPrompt(locale: Locale = 'ru'): string {
  return locale === 'en' ? SYSTEM_PROMPT_EN : SYSTEM_PROMPT;
}

export const RETRY_JSON_REMINDER =
  'Предыдущий ответ не удалось распарсить. Верни СТРОГО один валидный JSON-объект без markdown и без пояснений.';

export const RETRY_JSON_REMINDER_EN =
  'The previous response could not be parsed. Return STRICTLY one valid JSON object with no markdown or commentary.';

export function getRetryJsonReminder(locale: Locale = 'ru'): string {
  return locale === 'en' ? RETRY_JSON_REMINDER_EN : RETRY_JSON_REMINDER;
}

export function buildInitUserPrompt(seedText: string, locale: Locale = 'ru'): string {
  if (locale === 'en') {
    return [
      'MODE: init',
      `SEED: ${seedText.trim()}`,
      `MAX CHARS: ${computeTargetMaxChars(0)}`,
      'Turn this rough sketch into one crisp, polished, expressive English formulation.',
      'Return strictly JSON: {"face": "...", "score": n}',
    ].join('\n');
  }
  return [
    'РЕЖИМ: init',
    `ЗАРОДЫШ: ${seedText.trim()}`,
    `МАКС. СИМВОЛОВ: ${computeTargetMaxChars(0)}`,
    'Преврати этот сырой набросок в одну грамотную, законченную, выразительную формулировку на русском языке.',
    'Верни строго JSON: {"face": "...", "score": n}',
  ].join('\n');
}

export function buildVariantUserPrompt(
  params: GenerateNextFaceParams,
  locale: Locale = 'ru'
): string {
  const activePoles = simplifyPolePath(params.poleHistory);
  const weight = computePoleWeight(activePoles);
  const maxChars = computeTargetMaxChars(weight);
  const directive = buildExpressiveDirective(weight, locale);
  const existingBlock = params.existingFaces
    .map((f, idx) => `${idx + 1}. ${f.trim()}`)
    .join('\n');

  if (locale === 'en') {
    const polesLine = activePoles.length > 0 ? activePoles.join(', ') : 'none';
    return [
      'MODE: variant',
      `ANCHOR (original seed thought — preserve its intent and bite): ${params.seedText.trim()}`,
      `ACTIVE POLES: ${polesLine}`,
      `MAX CHARS: ${maxChars}`,
      directive,
      'EXISTING FACES (DO NOT REPEAT THEIR SYNTAX OR PHRASING):',
      existingBlock,
      'Write one fresh, syntactically and intonationally distinct face for the same thought.',
      'Return strictly JSON: {"face": "...", "score": n}',
    ].join('\n');
  }

  const polesLine = activePoles.length > 0 ? activePoles.join(', ') : 'нет';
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

export function buildShiftUserPrompt(params: ShiftAxisParams, locale: Locale = 'ru'): string {
  const activePoles = simplifyPolePath([
    ...params.poleHistory,
    { pole: params.chosenPole, axis: params.chosenAxis },
  ]);
  const weight = computePoleWeight(activePoles);
  const maxChars = computeTargetMaxChars(weight);
  const directive = buildExpressiveDirective(weight, locale);

  if (locale === 'en') {
    const polesLine = activePoles.length > 0 ? activePoles.join(', ') : 'none';
    return [
      'MODE: shift',
      `ANCHOR (original seed thought — preserve its intent and bite): ${params.seedText.trim()}`,
      `CURRENT FACE: ${params.currentText.trim()}`,
      `ACTIVE POLES: ${polesLine}`,
      `MAX CHARS: ${maxChars}`,
      directive,
      'Shift the current face according to all active poles without losing the original nerve of the anchor.',
      'Create 1 finished face and 6–7 fresh contextual axes (do not duplicate the clicked axis).',
      'Return strictly JSON: {"face": "...", "nextAxes": [{"left": "...", "right": "..."}], "score": n}',
    ].join('\n');
  }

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
