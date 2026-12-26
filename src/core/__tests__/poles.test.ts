import { describe, expect, it } from 'vitest';
import {
  buildExpressiveDirective,
  computePoleWeight,
  computeTargetMaxChars,
  simplifyPolePath,
} from '../poles';

describe('simplifyPolePath', () => {
  it('cancels antonym pairs across non-adjacent steps', () => {
    const result = simplifyPolePath([
      { pole: 'злее', axis: { left: 'добрее', right: 'злее' } },
      { pole: 'циничнее', axis: { left: 'наивней', right: 'циничнее' } },
      { pole: 'добрее', axis: { left: 'добрее', right: 'злее' } },
    ]);
    expect(result).toEqual(['циничнее']);
  });

  it('cancels known pool antonyms even when axis metadata is omitted', () => {
    const result = simplifyPolePath([
      { pole: 'проще' },
      { pole: 'теплее' },
      { pole: 'сложнее' },
    ]);
    expect(result).toEqual(['теплее']);
  });

  it('cancels custom dynamic axis pairs encountered along the path', () => {
    const result = simplifyPolePath([
      { pole: 'шёпотом', axis: { left: 'шёпотом', right: 'криком' } },
      { pole: 'ближе' },
      { pole: 'криком', axis: { left: 'шёпотом', right: 'криком' } },
    ]);
    expect(result).toEqual(['ближе']);
  });

  it('folds repeated identical poles into explicit intensity multipliers', () => {
    const result = simplifyPolePath([
      { pole: 'жёстче' },
      { pole: 'циничнее' },
      { pole: 'Жёстче' },
      { pole: 'жёстче' },
    ]);
    expect(result).toEqual(['жёстче ×3', 'циничнее']);
    expect(computePoleWeight(result)).toBe(4);
  });

  it('cancels stacked poles 1-to-1 with their antonym', () => {
    const result = simplifyPolePath([
      { pole: 'злее' },
      { pole: 'злее' },
      { pole: 'добрее' },
    ]);
    expect(result).toEqual(['злее']);
  });

  it('returns empty array when all poles cancel out', () => {
    const result = simplifyPolePath([
      { pole: 'мягче' },
      { pole: 'безжалостней' },
    ]);
    expect(result).toEqual([]);
  });
});

describe('computeTargetMaxChars', () => {
  it('grows with active pole count and caps at 1000 characters', () => {
    const l0 = computeTargetMaxChars(0);
    const l1 = computeTargetMaxChars(1);
    const l3 = computeTargetMaxChars(3);
    const l10 = computeTargetMaxChars(10);

    expect(l0).toBe(180);
    expect(l1).toBeGreaterThan(l0);
    expect(l3).toBeGreaterThan(l1);
    expect(l10).toBe(1000);
  });
});

describe('buildExpressiveDirective', () => {
  it('escalates from concise phrasing to metaphors, questions, scenes, and miniatures in ru and en', () => {
    expect(buildExpressiveDirective(1, 'ru')).toContain('отточенная');
    expect(buildExpressiveDirective(2, 'ru')).toContain('метафору');
    expect(buildExpressiveDirective(3, 'ru')).toContain('риторический вопрос');
    expect(buildExpressiveDirective(4, 'ru')).toContain('жизненную сцену');
    expect(buildExpressiveDirective(5, 'ru')).toContain('миниатюру');

    expect(buildExpressiveDirective(2, 'en')).toContain('metaphor');
    expect(buildExpressiveDirective(3, 'en')).toContain('rhetorical question');
    expect(buildExpressiveDirective(5, 'en')).toContain('miniature');
  });

  it('cancels English antonym pairs symmetrically', () => {
    expect(simplifyPolePath([{ pole: 'kinder' }, { pole: 'more ironic' }, { pole: 'meaner' }])).toEqual([
      'more ironic',
    ]);
  });
});
