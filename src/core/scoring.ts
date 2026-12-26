import type { ManitouScores } from './types';

function tokenizeWords(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return matches ?? [];
}

/**
 * Computes lexical density ratio (unique content-like tokens / total tokens) in [0, 1].
 */
export function lexicalDensity(text: string): number {
  const words = tokenizeWords(text);
  if (words.length === 0) return 0;
  const unique = new Set(words);
  const ratio = unique.size / words.length;
  // Slightly favor crisp phrases with non-trivial vocabulary length
  const avgLen = words.reduce((acc, w) => acc + Math.min(w.length, 10), 0) / words.length;
  const lengthBonus = Math.min(1, avgLen / 7.5);
  return Math.min(1, ratio * 0.72 + lengthBonus * 0.28);
}

/**
 * Measures normalized Jaccard word distance from seed text in [0, 1].
 * 0 = identical word bag; 1 = completely transformed phrasing.
 */
export function distanceFromSeed(seedText: string, candidateText: string): number {
  const seedSet = new Set(tokenizeWords(seedText));
  const candSet = new Set(tokenizeWords(candidateText));
  if (seedSet.size === 0 && candSet.size === 0) return 0;
  if (seedSet.size === 0 || candSet.size === 0) return 1;

  let intersection = 0;
  for (const token of seedSet) {
    if (candSet.has(token)) intersection += 1;
  }
  const union = seedSet.size + candSet.size - intersection;
  return union === 0 ? 0 : 1 - intersection / union;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 10;
  return Math.max(1, Math.min(99999, Math.round(value)));
}

/**
 * Deterministic local calculation of the 3 numeric Manitou columns.
 * Used as fallback when LLM omits/breaks `scores`, and blended gently with LLM output
 * so numbers stay monotonic-feeling and grounded in lexical quality and transformation depth.
 */
export function computeLocalScores(
  seedText: string,
  faces: string[],
  stepIndex: number,
  previousScores?: ManitouScores
): ManitouScores {
  const combined = faces.join(' ');
  const avgDensity = lexicalDensity(combined);
  const avgDist =
    faces.length > 0
      ? faces.reduce((sum, f) => sum + distanceFromSeed(seedText, f), 0) / faces.length
      : 0;
  const avgLen =
    faces.length > 0
      ? faces.reduce((sum, f) => sum + f.trim().length, 0) / faces.length
      : 0;

  // Sweet spot around 90–220 characters for aphoristic sentence polish
  const rhythmFactor =
    avgLen === 0 ? 0 : Math.max(0.25, 1 - Math.abs(avgLen - 135) / 260);
  const punctuationVariety = new Set(combined.match(/[—–,:;?!.…]/g) ?? []).size;

  const base0 = (previousScores?.[0] ?? 0) + Math.round(14 + avgDensity * 28 + stepIndex * 7);
  const base1 =
    (previousScores?.[1] ?? 0) + Math.round(12 + avgDist * 34 + rhythmFactor * 19 + stepIndex * 9);
  const base2 =
    (previousScores?.[2] ?? 0) +
    Math.round(9 + punctuationVariety * 4 + avgDensity * 16 + avgDist * 14 + stepIndex * 5);

  return [clampScore(base0), clampScore(base1), clampScore(base2)];
}

/**
 * Combines optional LLM-provided scores with deterministic local fallback.
 * If LLM sends valid integers, we blend them upward relative to previous state so
 * scores reflect the model's judgment without jumping erratically to 0 or shrinking on progress.
 */
export function resolveScores(
  llmScores: ManitouScores | undefined,
  seedText: string,
  faces: string[],
  stepIndex: number,
  previousScores?: ManitouScores
): ManitouScores {
  const local = computeLocalScores(seedText, faces, stepIndex, previousScores);
  if (!llmScores) return local;

  const out: ManitouScores = [local[0], local[1], local[2]];
  for (let i = 0; i < 3; i += 1) {
    const candidate = clampScore(llmScores[i]);
    if (previousScores) {
      // Nudge forward softly using LLM signal while preventing abrupt drops below local floor
      const blended = Math.round(local[i] * 0.6 + Math.max(previousScores[i] + 5, candidate) * 0.4);
      out[i] = clampScore(blended);
    } else {
      out[i] = clampScore(Math.round(local[i] * 0.45 + candidate * 0.55));
    }
  }
  return out;
}

/**
 * Boost applied when the user clicks «В маниту».
 * Scales with lexical density and transformation distance of the copied face.
 */
export function computeManitouBoost(
  current: ManitouScores,
  seedText: string,
  copiedFace: string
): ManitouScores {
  const density = lexicalDensity(copiedFace);
  const dist = distanceFromSeed(seedText, copiedFace);
  const boost0 = Math.round(28 + density * 44);
  const boost1 = Math.round(35 + dist * 58);
  const boost2 = Math.round(19 + (density + dist) * 32);
  return [
    clampScore(current[0] + boost0),
    clampScore(current[1] + boost1),
    clampScore(current[2] + boost2),
  ];
}
