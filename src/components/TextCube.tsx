import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { MAX_FACES_PER_NODE } from '../core/constants';
import { MESSAGES } from '../core/i18n';
import type { Locale } from '../core/types';

interface TextCubeProps {
  locale: Locale;
  faces: string[];
  activeFace: number;
  cubeStep: number;
  maxFaces?: number;
  contextLabel?: string | null;
  isLoadingFace: boolean;
  isLoadingShift: boolean;
  onTurnPrev: () => void;
  onTurnNext: () => void;
  onSelectFace: (faceIndex: number) => void;
  cubeRef?: RefObject<HTMLDivElement | null>;
}

const FACE_ANGLES = [0, 90, 180, 270] as const;

function mod4(n: number): number {
  return ((n % 4) + 4) % 4;
}

function computeLineHeight(fontSize: number): number {
  if (fontSize >= 38) return 1.18;
  if (fontSize >= 26) return 1.26;
  if (fontSize >= 19) return 1.34;
  return 1.4;
}

/**
 * Binary-searches the largest font size that fills the available card area
 * without overflowing vertically or horizontally (zero internal scrolling).
 */
function AutoFitFaceText({
  text,
  isFront,
  isPreviewNew,
  isBusy,
  isDesktop,
  containerWidth,
}: {
  text: string;
  isFront: boolean;
  isPreviewNew: boolean;
  isBusy: boolean;
  isDesktop: boolean;
  containerWidth: number;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLParagraphElement | null>(null);
  const [fontSize, setFontSize] = useState(() => (isPreviewNew ? 22 : isDesktop ? 28 : 20));

  useLayoutEffect(() => {
    const box = boxRef.current;
    const p = textRef.current;
    if (!box || !p || !text) {
      return;
    }

    if (isPreviewNew) {
      const previewSize = isDesktop ? 22 : 17;
      p.style.fontSize = `${previewSize}px`;
      p.style.lineHeight = '1.35';
      setFontSize(previewSize);
      return;
    }

    const availH = box.clientHeight;
    const availW = box.clientWidth;
    if (availH <= 0 || availW <= 0) return;

    const minSize = 10;
    const maxSize = isDesktop ? 58 : 38;
    let lo = minSize;
    let hi = maxSize;
    let best = minSize;

    // 10 iterations give ~0.05px precision inside < 0.2ms
    for (let i = 0; i < 11; i += 1) {
      const mid = (lo + hi) / 2;
      p.style.fontSize = `${mid}px`;
      p.style.lineHeight = String(computeLineHeight(mid));
      if (p.scrollHeight <= availH - 2 && p.scrollWidth <= availW) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const finalSize = Math.floor(best * 2) / 2;
    p.style.fontSize = `${finalSize}px`;
    p.style.lineHeight = String(computeLineHeight(finalSize));
    setFontSize(finalSize);
  }, [text, isPreviewNew, isDesktop, containerWidth]);

  const trimmedLen = text.trim().length;
  const shouldCenter = isPreviewNew || trimmedLen <= 160;
  const lineHeight = isPreviewNew ? 1.35 : computeLineHeight(fontSize);

  return (
    <div
      ref={boxRef}
      className={`my-auto flex-1 min-h-0 flex items-center justify-center overflow-hidden py-1 ${
        isFront ? 'cursor-text' : ''
      }`}
    >
      <p
        ref={textRef}
        data-cube-text={isFront ? 'true' : undefined}
        style={{ fontSize: `${fontSize}px`, lineHeight }}
        className={`font-literary w-full transition-opacity duration-300 ${
          shouldCenter ? 'text-center text-balance' : 'text-left'
        } ${
          isPreviewNew
            ? 'text-[#d6c39c]/60 italic'
            : isBusy && isFront
              ? 'text-[#efede7] opacity-45'
              : 'text-[#efede7] opacity-100'
        }`}
      >
        {text}
      </p>
    </div>
  );
}

export function TextCube({
  locale,
  faces,
  activeFace,
  cubeStep,
  maxFaces = MAX_FACES_PER_NODE,
  contextLabel,
  isLoadingFace,
  isLoadingShift,
  onTurnPrev,
  onTurnNext,
  onSelectFace,
  cubeRef,
}: TextCubeProps) {
  const t = MESSAGES[locale];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [halfWidth, setHalfWidth] = useState(290);
  const [isDesktop, setIsDesktop] = useState(true);
  const [dragDeltaX, setDragDeltaX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    decided: 'none' | 'horizontal' | 'vertical';
    startedOnText: boolean;
    pointerType: string;
  } | null>(null);

  const isBusy = isLoadingFace || isLoadingShift;
  const canGenerateMore = faces.length < maxFaces;
  const canGoPrev = faces.length > 1;
  const canGoNext = faces.length > 1 || canGenerateMore;

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      // Use offsetWidth (unscaled layout width) so parent scale animations
      // never shrink translateZ and cause the 4 prism faces to intersect.
      const width = el.offsetWidth;
      if (width > 0) {
        setHalfWidth(width / 2);
      }
      setIsDesktop(window.innerWidth >= 640);
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        if (!canGoPrev || isBusy) return;
        e.preventDefault();
        onTurnPrev();
      } else if (e.key === 'ArrowRight') {
        if (!canGoNext || isBusy) return;
        e.preventDefault();
        onTurnNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canGoNext, canGoPrev, isBusy, onTurnNext, onTurnPrev]);

  const clearDrag = useCallback(() => {
    dragRef.current = null;
    setIsDragging(false);
    setDragDeltaX(0);
  }, []);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isBusy) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;

    const startedOnText = Boolean(target?.closest('[data-cube-text="true"]'));
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      decided: 'none',
      startedOnText,
      pointerType: e.pointerType,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (drag.decided === 'none') {
      if (absX < 10 && absY < 10) return;

      if (drag.startedOnText && drag.pointerType === 'mouse') {
        drag.decided = 'vertical';
        return;
      }

      if (absY >= absX * 0.72) {
        drag.decided = 'vertical';
        return;
      }

      if (absX > absY * 1.4) {
        const selection = window.getSelection?.()?.toString();
        if (selection && selection.length > 0) {
          drag.decided = 'vertical';
          return;
        }
        drag.decided = 'horizontal';
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      } else {
        return;
      }
    }

    if (drag.decided === 'horizontal') {
      setDragDeltaX(dx);
    }
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    if (drag.decided === 'horizontal' && !isBusy) {
      const dx = e.clientX - drag.startX;
      const threshold = Math.max(48, halfWidth * 0.24);
      if (dx <= -threshold && canGoNext) {
        onTurnNext();
      } else if (dx >= threshold && canGoPrev) {
        onTurnPrev();
      }
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    clearDrag();
  };

  const frontSlot = mod4(cubeStep);
  const nextSlot = mod4(cubeStep + 1);
  const prevSlot = mod4(cubeStep - 1);

  const isAtFrontier = activeFace === faces.length - 1;
  const nextShowsNewPrompt = isAtFrontier && canGenerateMore;
  const nextFaceIndex = (activeFace + 1) % faces.length;
  const prevFaceIndex = (activeFace - 1 + faces.length) % faces.length;

  const dragAngleOffset = isDragging
    ? Math.max(-52, Math.min(52, (dragDeltaX / (halfWidth * 2)) * 95))
    : 0;
  const totalRotationY = -cubeStep * 90 + dragAngleOffset;

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const transitionStyle =
    isDragging || prefersReduced
      ? 'none'
      : 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1)';

  return (
    <div className="w-full flex flex-col items-center gap-5 select-none">
      <div className="relative w-full max-w-[580px] flex items-center justify-center">
        <div
          ref={(node) => {
            containerRef.current = node;
            if (cubeRef) cubeRef.current = node;
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          style={{ touchAction: 'pan-y' }}
          className={`prism-scene w-full aspect-[4/3] sm:aspect-[16/11] max-h-[400px] min-h-[255px] ${
            isDragging ? 'cursor-grabbing' : isBusy ? 'cursor-wait' : 'cursor-grab'
          }`}
        >
          <div
            className="prism-body"
            style={{
              transform: `translateZ(-${halfWidth}px) rotateY(${totalRotationY}deg)`,
              transition: transitionStyle,
            }}
          >
            {FACE_ANGLES.map((angle, slot) => {
              const isFront = slot === frontSlot;
              const isNext = slot === nextSlot;
              const isPrev = slot === prevSlot;

              let label = '';
              let content = '';
              let isPreviewNew = false;

              if (isFront) {
                label = String(activeFace + 1).padStart(2, '0');
                content = faces[activeFace] ?? '';
              } else if (isNext) {
                if (nextShowsNewPrompt) {
                  isPreviewNew = true;
                  label = String(faces.length + 1).padStart(2, '0');
                  content = t.newFacePreview;
                } else if (faces.length > 1) {
                  label = String(nextFaceIndex + 1).padStart(2, '0');
                  content = faces[nextFaceIndex] ?? '';
                }
              } else if (isPrev && faces.length > 1) {
                label = String(prevFaceIndex + 1).padStart(2, '0');
                content = faces[prevFaceIndex] ?? '';
              }

              return (
                <div
                  key={slot}
                  aria-hidden={!isFront}
                  className={`prism-face flex flex-col justify-between gap-2 rounded-2xl border p-6 sm:px-10 sm:py-8 shadow-[0_28px_70px_rgba(0,0,0,0.52)] ${
                    isFront
                      ? 'border-white/[0.15] bg-gradient-to-b from-[#1d2028] to-[#15171d]'
                      : 'border-white/[0.07] bg-[#13151a]'
                  }`}
                  style={{
                    transform: `rotateY(${angle}deg) translateZ(${halfWidth}px)`,
                    pointerEvents: isFront ? 'auto' : 'none',
                    userSelect: isFront ? 'text' : 'none',
                    WebkitUserSelect: isFront ? 'text' : 'none',
                  }}
                >
                  {/* Minimal top face marker + current step pole */}
                  <div className="flex items-center justify-between text-[10px] sm:text-[11px] tracking-[0.2em] text-[#6d6a62] select-none pointer-events-none">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-numeric shrink-0">{label || '··'}</span>
                      {isFront && contextLabel ? (
                        <>
                          <span className="opacity-40" aria-hidden="true">
                            ·
                          </span>
                          <span className="truncate text-[#d6c39c]/85 tracking-[0.06em] normal-case">
                            {contextLabel}
                          </span>
                        </>
                      ) : null}
                    </div>
                    {isBusy && isFront ? (
                      <span className="text-[#d6c39c]/90 animate-soft-pulse shrink-0">···</span>
                    ) : (
                      <span className="opacity-40 shrink-0">◆</span>
                    )}
                  </div>

                  {/* Auto-fitted text body — never scrolls inside the card */}
                  <AutoFitFaceText
                    text={content}
                    isFront={isFront}
                    isPreviewNew={isPreviewNew}
                    isBusy={isBusy}
                    isDesktop={isDesktop}
                    containerWidth={halfWidth * 2}
                  />

                  <div className="h-[1px] w-full bg-white/[0.05] pointer-events-none select-none" />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Navigation bar: ‹  dots  › (larger controls on desktop, no + or explicit max count) */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onTurnPrev}
          disabled={!canGoPrev || isBusy}
          aria-label={t.prevFace}
          className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-white/[0.12] bg-[#14161b]/85 text-[#a8a59c] transition-colors hover:border-white/[0.28] hover:text-[#efede7] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
        >
          <svg
            className="h-4 w-4 sm:h-5 sm:w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <div className="flex items-center gap-2" role="tablist" aria-label={t.cubeFacesAria}>
          {faces.map((_, idx) => {
            const active = idx === activeFace;
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={t.faceLabel(idx + 1)}
                disabled={isBusy}
                onClick={() => onSelectFace(idx)}
                className={`h-2 sm:h-2.5 rounded-full transition-all duration-300 cursor-pointer disabled:cursor-not-allowed ${
                  active
                    ? 'w-7 sm:w-8 bg-[#d6c39c]'
                    : 'w-2 sm:w-2.5 bg-white/[0.2] hover:bg-white/[0.4]'
                }`}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={onTurnNext}
          disabled={!canGoNext || isBusy}
          aria-label={isAtFrontier && canGenerateMore ? t.generateNextFace : t.nextFace}
          title={isAtFrontier && canGenerateMore ? t.generateNextFace : t.nextFace}
          className={`flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full border bg-[#14161b]/85 transition-colors disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer ${
            isLoadingFace
              ? 'border-[#d6c39c]/60 text-[#f2e2bc] animate-soft-pulse'
              : 'border-white/[0.12] text-[#a8a59c] hover:border-white/[0.28] hover:text-[#efede7]'
          }`}
        >
          <svg
            className="h-4 w-4 sm:h-5 sm:w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
