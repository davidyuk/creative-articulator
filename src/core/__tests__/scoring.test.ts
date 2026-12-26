import { describe, expect, it } from 'vitest';
import {
  computeLocalScores,
  computeManitouBoost,
  distanceFromSeed,
  lexicalDensity,
  resolveScores,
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

  it('computeLocalScores grows with steps and stays positive integers', () => {
    const s0 = computeLocalScores(
      'мы все устали притворяться',
      ['Люди устали носить маски и всё чаще ищут простого разговора.'],
      0
    );
    const s1 = computeLocalScores(
      'мы все устали притворяться',
      ['Притворство выматывает сильнее работы — иногда хочется просто выдохнуть рядом с живым человеком.'],
      1,
      s0
    );
    expect(s1[0]).toBeGreaterThan(s0[0]);
    expect(s1[1]).toBeGreaterThan(s0[1]);
    expect(s1[2]).toBeGreaterThan(s0[2]);
    for (const v of [...s0, ...s1]) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThan(0);
    }
  });

  it('resolveScores blends LLM scores with local calculation and falls back when absent', () => {
    const localOnly = resolveScores(undefined, 'зародыш мысли', ['Готовая сентенция.'], 0);
    expect(localOnly).toHaveLength(3);

    const blended = resolveScores([200, 300, 150], 'зародыш мысли', ['Готовая сентенция.'], 0);
    expect(blended[0]).toBeGreaterThan(localOnly[0]);
    expect(blended[1]).toBeGreaterThan(localOnly[1]);
  });

  it('computeManitouBoost noticeably increases all three columns', () => {
    const before: [number, number, number] = [40, 55, 28];
    const after = computeManitouBoost(
      before,
      'хочу тепла',
      'Нежность не просит доказательств — она просто зажигает свет в пустой комнате.'
    );
    expect(after[0]).toBeGreaterThan(before[0] + 20);
    expect(after[1]).toBeGreaterThan(before[1] + 25);
    expect(after[2]).toBeGreaterThan(before[2] + 15);
  });
});
