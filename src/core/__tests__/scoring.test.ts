import { describe, expect, it } from 'vitest';
import {
  computeLocalScore,
  computeManitouBoost,
  distanceFromSeed,
  lexicalDensity,
  resolveScore,
} from '../scoring';

describe('scoring', () => {
  it('computes lexical density within [0, 1]', () => {
    expect(lexicalDensity('')).toBe(0);
    const repetitive = lexicalDensity('дом дом дом дом дом');
    const rich = lexicalDensity('хрустальный вечер открывает забытую нежность памяти');
    expect(rich).toBeGreaterThan(repetitive);
    expect(rich).toBeLessThanOrEqual(1);
  });

  it('computes distance from seed correctly', () => {
    expect(distanceFromSeed('мир труд май', 'мир труд май')).toBe(0);
    expect(distanceFromSeed('мир труд май', 'ночь улица фонарь')).toBe(1);
    const partial = distanceFromSeed('тихий вечер у моря', 'тихий свет над старым морем');
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(1);
  });

  it('computeLocalScore grows with steps and stays a positive integer', () => {
    const s0 = computeLocalScore(
      'мы все устали притворяться',
      ['Люди устали носить маски и всё чаще ищут простого разговора.'],
      0
    );
    const s1 = computeLocalScore(
      'мы все устали притворяться',
      ['Притворство выматывает сильнее работы — иногда хочется просто выдохнуть рядом с живым человеком.'],
      1,
      s0
    );
    expect(s1).toBeGreaterThan(s0);
    expect(Number.isInteger(s0)).toBe(true);
    expect(Number.isInteger(s1)).toBe(true);
    expect(s0).toBeGreaterThan(0);
  });

  it('resolveScore blends LLM score with local calculation and falls back when absent', () => {
    const localOnly = resolveScore(undefined, 'зародыш мысли', ['Готовая сентенция.'], 0);
    expect(localOnly).toBeGreaterThan(0);

    const blended = resolveScore(300, 'зародыш мысли', ['Готовая сентенция.'], 0);
    expect(blended).toBeGreaterThan(localOnly);
  });

  it('computeManitouBoost noticeably increases score', () => {
    const before = 55;
    const after = computeManitouBoost(
      before,
      'хочу тепла',
      'Нежность не просит доказательств — она просто зажигает свет в пустой комнате.'
    );
    expect(after).toBeGreaterThan(before + 30);
  });
});
