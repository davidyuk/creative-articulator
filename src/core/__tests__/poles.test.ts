import { describe, expect, it } from 'vitest';
import { computeTargetMaxChars, simplifyPolePath } from '../poles';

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

  it('deduplicates repeated identical poles while preserving order', () => {
    const result = simplifyPolePath([
      { pole: 'злее' },
      { pole: 'циничнее' },
      { pole: 'Злее' },
    ]);
    expect(result).toEqual(['злее', 'циничнее']);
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
