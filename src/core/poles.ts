import {
  FALLBACK_AXES_POOL,
  FALLBACK_AXES_POOL_EN,
  INITIAL_AXES,
  INITIAL_AXES_EN,
  MAX_FACE_LENGTH,
} from './constants';
import type { Axis, Locale } from './types';

export interface PoleStep {
  pole: string;
  axis?: Axis;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function addAntonymPair(map: Map<string, Set<string>>, a: string, b: string): void {
  const left = normalizeToken(a);
  const right = normalizeToken(b);
  if (!left || !right || left === right) return;
  if (!map.has(left)) map.set(left, new Set());
  if (!map.has(right)) map.set(right, new Set());
  map.get(left)!.add(right);
  map.get(right)!.add(left);
}

/**
 * Builds a symmetric antonym dictionary from both RU and EN axis pools
 * plus every dynamic axis encountered along the current path.
 */
function buildAntonymMap(steps: PoleStep[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const axis of [
    ...INITIAL_AXES,
    ...FALLBACK_AXES_POOL,
    ...INITIAL_AXES_EN,
    ...FALLBACK_AXES_POOL_EN,
  ]) {
    addAntonymPair(map, axis.left, axis.right);
  }
  for (const step of steps) {
    if (step.axis) {
      addAntonymPair(map, step.axis.left, step.axis.right);
    }
  }
  return map;
}

/**
 * Reduces a sequence of chosen poles by cancelling out antonym pairs 1-to-1
 * and folding repeated identical poles into explicit intensity multipliers ("жёстче ×3").
 */
export function simplifyPolePath(steps: PoleStep[]): string[] {
  const antonyms = buildAntonymMap(steps);
  const active: Array<{ key: string; label: string; count: number }> = [];

  for (const step of steps) {
    const label = step.pole.trim();
    const key = normalizeToken(label);
    if (!key) continue;

    const opposites = antonyms.get(key);
    let cancelledIndex = -1;
    if (opposites) {
      for (let i = active.length - 1; i >= 0; i -= 1) {
        if (opposites.has(active[i].key)) {
          cancelledIndex = i;
          break;
        }
      }
    }

    if (cancelledIndex !== -1) {
      const target = active[cancelledIndex];
      if (target.count > 1) {
        target.count -= 1;
      } else {
        active.splice(cancelledIndex, 1);
      }
      continue;
    }

    const existing = active.find((item) => item.key === key);
    if (existing) {
      existing.count += 1;
      continue;
    }

    active.push({ key, label, count: 1 });
  }

  return active.map((item) => (item.count > 1 ? `${item.label} ×${item.count}` : item.label));
}

export function computePoleWeight(activePoles: string[]): number {
  let total = 0;
  for (const entry of activePoles) {
    const match = entry.match(/×(\d+)$/);
    total += match ? Number(match[1]) : 1;
  }
  return total;
}

export function computeTargetMaxChars(activePoleCount: number): number {
  const count = Math.max(0, activePoleCount);
  if (count === 0) return 180;
  const target = Math.round(180 + count * 115 + Math.pow(count, 1.35) * 18);
  return Math.min(MAX_FACE_LENGTH, target);
}

/**
 * Progressive literary/expressive instruction so deeper steps actually introduce
 * new expressive devices instead of stretching the same thesis into more words.
 */
export function buildExpressiveDirective(poleWeight: number, locale: Locale = 'ru'): string {
  if (locale === 'en') {
    if (poleWeight <= 1) {
      return 'FORM: one crisp, finished formulation with no padding.';
    }
    if (poleWeight === 2) {
      return 'FORM: do not paraphrase the thesis literally — introduce a fresh image, metaphor, comparison, or sharp contrast.';
    }
    if (poleWeight === 3) {
      return 'FORM: go beyond direct statement — use a rhetorical question, paradox, or unexpected turn of thought.';
    }
    if (poleWeight === 4) {
      return 'FORM: reveal the thought through a concrete everyday scene, micro-example, short spoken line, or exchange (show, do not restate).';
    }
    return 'FORM: craft a complete miniature — combine a vivid image, a concrete example or rhetorical question, and a punchy ending without repeating the seed thesis verbatim.';
  }

  if (poleWeight <= 1) {
    return 'ФОРМА: одна отточенная, цельная формулировка без лишнего раздувания.';
  }
  if (poleWeight === 2) {
    return 'ФОРМА: не пересказывай тезис буквально — введи свежий образ, метафору, сравнение или резкий контраст.';
  }
  if (poleWeight === 3) {
    return 'ФОРМА: выйди за рамки прямой констатации — используй риторический вопрос, парадокс или неожиданный поворот мысли.';
  }
  if (poleWeight === 4) {
    return 'ФОРМА: раскрой мысль через конкретную жизненную сцену, микро-пример, короткую реплику или диалог (покажи, а не пересказывай).';
  }
  return 'ФОРМА: собери законченную миниатюру — соедини яркий образ, конкретный пример или риторический вопрос и неожиданный ударный финал, не повторяя исходный тезис теми же словами.';
}
