import { z } from 'zod';
import {
  getFallbackAxesPool,
  getInitialAxes,
  MAX_AXES_COUNT,
  MAX_FACE_LENGTH,
  MIN_AXES_COUNT,
} from './constants';
import { MESSAGES } from './i18n';
import type { Axis, Locale } from './types';

export class ParseError extends Error {
  constructor(message: string, public readonly raw: string) {
    super(message);
    this.name = 'ParseError';
  }
}

const RawAxisSchema = z.object({
  left: z.union([z.string(), z.number()]).transform((v) => String(v).trim()),
  right: z.union([z.string(), z.number()]).transform((v) => String(v).trim()),
});

const LoosePayloadSchema = z.object({
  face: z.unknown().optional(),
  faces: z.array(z.unknown()).optional(),
  nextAxes: z.array(z.unknown()).optional(),
  axes: z.array(z.unknown()).optional(),
  score: z.unknown().optional(),
});

export interface ParsedFacePayload {
  face: string;
  score?: number;
  normalized: boolean;
  note?: string;
}

export interface ParsedShiftPayload {
  face: string;
  nextAxes: Axis[];
  score?: number;
  normalized: boolean;
  note?: string;
}

/**
 * Strips markdown code fences, <think> reasoning tags, and any prose
 * before the first `{` and after the last `}`.
 */
export function extractJsonSubstring(raw: string, locale: Locale = 'ru'): string {
  const withoutFences = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  const firstBrace = withoutFences.indexOf('{');
  const lastBrace = withoutFences.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new ParseError(MESSAGES[locale].parseNoJson, raw);
  }
  return withoutFences.slice(firstBrace, lastBrace + 1);
}

function parseJsonLenient(jsonText: string, raw: string, locale: Locale = 'ru'): unknown {
  try {
    return JSON.parse(jsonText);
  } catch {
    const cleaned = jsonText.replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(cleaned);
    } catch {
      throw new ParseError(MESSAGES[locale].parseInvalidJson, raw);
    }
  }
}

function cleanFaceText(value: unknown): string {
  if (typeof value !== 'string') return '';
  let text = value
    .replace(/^\s*\d+[.)]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.startsWith('"') && text.endsWith('"') && text.length > 2) {
    text = text.slice(1, -1).trim();
  }
  if (text.length > MAX_FACE_LENGTH) {
    const sliced = text.slice(0, MAX_FACE_LENGTH);
    const lastStop = Math.max(
      sliced.lastIndexOf('.'),
      sliced.lastIndexOf('!'),
      sliced.lastIndexOf('?'),
      sliced.lastIndexOf('…')
    );
    text = lastStop > 120 ? sliced.slice(0, lastStop + 1).trim() : `${sliced.trimEnd()}…`;
  }
  return text;
}

function extractBestFace(
  data: z.infer<typeof LoosePayloadSchema>,
  rawFull: string,
  avoidFaces: string[] = [],
  locale: Locale = 'ru'
): { face: string; normalized: boolean; note?: string } {
  const t = MESSAGES[locale];
  const candidates: string[] = [];

  if (data.face !== undefined) {
    const single = cleanFaceText(data.face);
    if (single.length >= 2) candidates.push(single);
  }
  if (Array.isArray(data.faces)) {
    for (const entry of data.faces) {
      const cleaned = cleanFaceText(entry);
      if (cleaned.length >= 2 && !candidates.includes(cleaned)) {
        candidates.push(cleaned);
      }
    }
  }

  if (candidates.length === 0) {
    throw new ParseError(t.parseNoFace, rawFull);
  }

  const avoidSet = new Set(avoidFaces.map((f) => f.trim().toLowerCase()));
  const fresh = candidates.find((c) => !avoidSet.has(c.trim().toLowerCase()));

  if (fresh) {
    const usedArrayFallback = data.face === undefined && Array.isArray(data.faces);
    return {
      face: fresh,
      normalized: usedArrayFallback,
      note: usedArrayFallback ? t.parseFacesArrayFallback : undefined,
    };
  }

  return {
    face: candidates[0],
    normalized: true,
    note: t.parseRepeatedFace,
  };
}

function axisKey(axis: Axis): string {
  const pair = [axis.left.toLowerCase().trim(), axis.right.toLowerCase().trim()].sort();
  return `${pair[0]}::${pair[1]}`;
}

function cleanPole(text: string): string {
  return text.replace(/[↔⇄<>|]/g, '').replace(/\s+/g, ' ').trim();
}

function normalizeAxes(
  rawAxes: unknown[] | undefined,
  excludedAxis?: Axis,
  locale: Locale = 'ru'
): { axes: Axis[]; normalized: boolean; note?: string } {
  const seen = new Set<string>();
  const excludedKey = excludedAxis ? axisKey(excludedAxis) : null;
  if (excludedKey) seen.add(excludedKey);

  const valid: Axis[] = [];
  let normalized = false;

  for (const entry of rawAxes ?? []) {
    const parsed = RawAxisSchema.safeParse(entry);
    if (!parsed.success) {
      normalized = true;
      continue;
    }
    const left = cleanPole(parsed.data.left);
    const right = cleanPole(parsed.data.right);
    if (!left || !right || left.toLowerCase() === right.toLowerCase()) {
      normalized = true;
      continue;
    }
    if (left.length > 32 || right.length > 32) {
      normalized = true;
      continue;
    }
    const axis: Axis = { left, right };
    const key = axisKey(axis);
    if (seen.has(key)) {
      normalized = true;
      continue;
    }
    seen.add(key);
    valid.push(axis);
    if (valid.length >= MAX_AXES_COUNT) break;
  }

  let note: string | undefined;
  if (valid.length < MIN_AXES_COUNT) {
    normalized = true;
    note = MESSAGES[locale].parseAxesToppedUp(valid.length);
    const pool = [...getFallbackAxesPool(locale), ...getInitialAxes(locale)];
    for (const fallback of pool) {
      const key = axisKey(fallback);
      if (!seen.has(key)) {
        seen.add(key);
        valid.push(fallback);
      }
      if (valid.length >= MIN_AXES_COUNT) break;
    }
  }

  return { axes: valid, normalized, note };
}

function normalizeScore(rawScore: unknown): number | undefined {
  if (rawScore === undefined || rawScore === null) return undefined;
  const val = Number(rawScore);
  return Number.isFinite(val) ? Math.max(1, Math.round(val)) : undefined;
}

export function parseInitResponse(raw: string, locale: Locale = 'ru'): ParsedFacePayload {
  const jsonText = extractJsonSubstring(raw, locale);
  const parsedRaw = parseJsonLenient(jsonText, raw, locale);
  const safe = LoosePayloadSchema.safeParse(parsedRaw);
  if (!safe.success) {
    throw new ParseError(MESSAGES[locale].parseInvalidInitStruct, raw);
  }

  const faceRes = extractBestFace(safe.data, raw, [], locale);
  const score = normalizeScore(safe.data.score);

  return {
    face: faceRes.face,
    score,
    normalized: faceRes.normalized,
    note: faceRes.note,
  };
}

export function parseVariantResponse(
  raw: string,
  existingFaces: string[],
  locale: Locale = 'ru'
): ParsedFacePayload {
  const jsonText = extractJsonSubstring(raw, locale);
  const parsedRaw = parseJsonLenient(jsonText, raw, locale);
  const safe = LoosePayloadSchema.safeParse(parsedRaw);
  if (!safe.success) {
    throw new ParseError(MESSAGES[locale].parseInvalidVariantStruct, raw);
  }

  const faceRes = extractBestFace(safe.data, raw, existingFaces, locale);
  const score = normalizeScore(safe.data.score);

  return {
    face: faceRes.face,
    score,
    normalized: faceRes.normalized,
    note: faceRes.note,
  };
}

export function parseShiftResponse(
  raw: string,
  excludedAxis?: Axis,
  locale: Locale = 'ru'
): ParsedShiftPayload {
  const jsonText = extractJsonSubstring(raw, locale);
  const parsedRaw = parseJsonLenient(jsonText, raw, locale);
  const safe = LoosePayloadSchema.safeParse(parsedRaw);
  if (!safe.success) {
    throw new ParseError(MESSAGES[locale].parseInvalidShiftStruct, raw);
  }

  const faceRes = extractBestFace(safe.data, raw, [], locale);
  const axesSource = safe.data.nextAxes ?? safe.data.axes;
  const axesRes = normalizeAxes(axesSource, excludedAxis, locale);
  const score = normalizeScore(safe.data.score);

  const notes = [faceRes.note, axesRes.note].filter(Boolean).join(' ');

  return {
    face: faceRes.face,
    nextAxes: axesRes.axes,
    score,
    normalized: faceRes.normalized || axesRes.normalized,
    note: notes || undefined,
  };
}
