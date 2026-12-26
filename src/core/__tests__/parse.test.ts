import { describe, expect, it } from 'vitest';
import {
  extractJsonSubstring,
  parseInitResponse,
  parseShiftResponse,
  parseVariantResponse,
  ParseError,
} from '../parse';

describe('extractJsonSubstring', () => {
  it('strips markdown code fences and surrounding prose', () => {
    const raw = 'Вот результат:\n```json\n{"face":"Чистая мысль.","scores":[10,20,30]}\n```\nГотово!';
    expect(extractJsonSubstring(raw)).toBe('{"face":"Чистая мысль.","scores":[10,20,30]}');
  });

  it('strips <think> reasoning blocks emitted by small reasoning models', () => {
    const raw = '<think>Нужно придумать {пример}</think>\n{"face":"Одна фраза."}';
    expect(extractJsonSubstring(raw)).toBe('{"face":"Одна фраза."}');
  });

  it('throws ParseError when no JSON object exists', () => {
    expect(() => extractJsonSubstring('Извините, я не могу ответить.')).toThrow(ParseError);
  });
});

describe('parseInitResponse', () => {
  it('parses a clean single-face init JSON payload', () => {
    const raw = JSON.stringify({
      face: 'Мы ищем тепло там, где привыкли видеть расчёт.',
      scores: [42, 61, 35],
    });
    const res = parseInitResponse(raw);
    expect(res.face).toBe('Мы ищем тепло там, где привыкли видеть расчёт.');
    expect(res.scores).toEqual([42, 61, 35]);
    expect(res.normalized).toBe(false);
  });

  it('falls back to faces array if model ignores single face field', () => {
    const raw = JSON.stringify({
      faces: ['1. Первая законченная мысль.', 'Вторая мысль.'],
      scores: [12, 24, 36],
    });
    const res = parseInitResponse(raw);
    expect(res.face).toBe('Первая законченная мысль.');
    expect(res.normalized).toBe(true);
  });

  it('handles trailing commas and invalid scores gracefully', () => {
    const raw = `{
      "face": "Иногда молчание точнее любого спора.",
      "scores": ["oops", 2],
    }`;
    const res = parseInitResponse(raw);
    expect(res.face).toBe('Иногда молчание точнее любого спора.');
    expect(res.scores).toBeUndefined();
  });

  it('throws ParseError when face/faces is empty or missing', () => {
    expect(() => parseInitResponse('{"scores":[1,2,3]}')).toThrow(ParseError);
    expect(() => parseInitResponse('{"face":""}')).toThrow(ParseError);
    expect(() => parseInitResponse('{"faces":[]}')).toThrow(ParseError);
  });
});

describe('parseVariantResponse', () => {
  it('skips existing face when array fallback contains a duplicate first', () => {
    const raw = JSON.stringify({
      faces: [
        'Иногда молчание точнее любого спора.',
        'Спорить можно бесконечно, а тишина решает сразу.',
      ],
    });
    const res = parseVariantResponse(raw, ['Иногда молчание точнее любого спора.']);
    expect(res.face).toBe('Спорить можно бесконечно, а тишина решает сразу.');
  });

  it('flags normalized when model repeats an existing face verbatim', () => {
    const raw = JSON.stringify({
      face: 'Иногда молчание точнее любого спора.',
    });
    const res = parseVariantResponse(raw, ['Иногда молчание точнее любого спора.']);
    expect(res.normalized).toBe(true);
  });
});

describe('parseShiftResponse', () => {
  it('parses valid shift payload and excludes pressed axis duplicates', () => {
    const raw = JSON.stringify({
      face: 'Светлее всего становится после простого признания.',
      nextAxes: [
        { left: 'добрее', right: 'злее' },
        { left: 'злее', right: 'добрее' },
        { left: 'нежнее', right: 'суше' },
        { left: 'простодушней', right: 'лукавей' },
        { left: 'теплее', right: 'отстранённей' },
        { left: 'живее', right: 'торжественней' },
      ],
      scores: [108, 134, 79],
    });

    const res = parseShiftResponse(raw, { left: 'добрее', right: 'злее' });
    expect(res.face).toBe('Светлее всего становится после простого признания.');
    expect(res.nextAxes).toHaveLength(4);
    expect(res.nextAxes.some((a) => a.left === 'добрее' || a.right === 'добрее')).toBe(false);
    expect(res.scores).toEqual([108, 134, 79]);
  });

  it('tops up nextAxes from fallback pool without duplicates when fewer than 4 are returned', () => {
    const raw = JSON.stringify({
      face: 'Новая грань после сдвига.',
      nextAxes: [{ left: 'простодушнее', right: 'лукавее' }],
    });

    const res = parseShiftResponse(raw, { left: 'трогательнее', right: 'суше' });
    expect(res.nextAxes.length).toBeGreaterThanOrEqual(4);
    expect(res.normalized).toBe(true);
    const keys = res.nextAxes.map((a) =>
      [a.left.toLowerCase(), a.right.toLowerCase()].sort().join('::')
    );
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain(['трогательнее', 'суше'].sort().join('::'));
  });
});
