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
 * Deterministic local calculation of the single numeric Manitou score.
 * Used as fallback when LLM omits/breaks `score`, and blended softly with LLM output
 * so the counter stays grounded in lexical quality and transformation depth.
 */
export function computeLocalScore(
  seedText: string,
  faces: string[],
  stepIndex: number,
  previousScore = 0
): number {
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

  const rhythmFactor =
    avgLen === 0 ? 0 : Math.max(0.25, 1 - Math.abs(avgLen - 180) / 360);
  const punctuationVariety = new Set(combined.match(/[—–,:;?!.…]/g) ?? []).size;

  const delta = Math.round(
    14 +
      avgDensity * 26 +
      avgDist * 30 +
      rhythmFactor * 14 +
      punctuationVariety * 2 +
      stepIndex * 6
  );

  return clampScore(previousScore + delta);
}

/**
 * Combines optional LLM-provided integer `score` with deterministic local fallback.
 */
export function resolveScore(
  llmScore: number | undefined,
  seedText: string,
  faces: string[],
  stepIndex: number,
  previousScore?: number
): number {
  const local = computeLocalScore(seedText, faces, stepIndex, previousScore ?? 0);
  if (llmScore === undefined) return local;

  const candidate = clampScore(llmScore);
  if (previousScore !== undefined) {
    const blended = Math.round(local * 0.6 + Math.max(previousScore + 5, candidate) * 0.4);
    return clampScore(blended);
  }
  return clampScore(Math.round(local * 0.45 + candidate * 0.55));
}

/**
 * Boost applied when the user clicks «В маниту» for a previously uncredited face.
 */
export function computeManitouBoost(
  current: number,
  seedText: string,
  copiedFace: string
): number {
  const density = lexicalDensity(copiedFace);
  const dist = distanceFromSeed(seedText, copiedFace);
  const boost = Math.round(35 + density * 45 + dist * 48);
  return clampScore(current + boost);
}
