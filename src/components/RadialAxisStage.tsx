import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MESSAGES } from '../core/i18n';
import type { Axis, AxisSide, Locale } from '../core/types';

export interface ActiveRayState {
  axisIndex: number;
  side: AxisSide;
  pole: string;
}

interface RadialAxisStageProps {
  locale: Locale;
  axes: Axis[];
  generationKey: number;
  isLoading: boolean;
  activeRay: ActiveRayState | null;
  onChoosePole: (axis: Axis, side: AxisSide, pole: string, axisIndex: number) => void;
  onCancel?: () => void;
  cubeSlot: ReactNode;
}

interface StarAnchor {
  axisIndex: number;
  axis: Axis;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  unitX: number;
  unitY: number;
}

function getSpreadT(count: number): number[] {
  if (count === 4) return [-0.34, 0.34, -0.95, 0.95];
  if (count === 5) return [0, -0.5, 0.5, -1, 1];
  if (count === 6) return [-0.22, 0.22, -0.62, 0.62, -1, 1];
  if (count === 7) return [0, -0.34, 0.34, -0.68, 0.68, -1, 1];
  if (count === 8) return [-0.15, 0.15, -0.44, 0.44, -0.73, 0.73, -1, 1];
  if (count <= 1) return [0];
  return Array.from({ length: count }, (_, i) => (i / (count - 1)) * 2 - 1);
}

function ReturnIcon() {
  return (
    <svg
      className="h-3 w-3 shrink-0 text-[#ebd4a4]"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

const STAR_TICKS = [
  { x: 0.08, y: 0.14, r: 1.1, o: 0.28 },
  { x: 0.19, y: 0.86, r: 1.2, o: 0.22 },
  { x: 0.29, y: 0.09, r: 0.9, o: 0.25 },
  { x: 0.42, y: 0.92, r: 1.0, o: 0.18 },
  { x: 0.59, y: 0.08, r: 1.1, o: 0.24 },
  { x: 0.72, y: 0.91, r: 1.0, o: 0.22 },
  { x: 0.84, y: 0.15, r: 1.2, o: 0.27 },
  { x: 0.93, y: 0.79, r: 1.0, o: 0.24 },
  { x: 0.14, y: 0.51, r: 0.8, o: 0.16 },
  { x: 0.87, y: 0.48, r: 0.8, o: 0.16 },
  { x: 0.36, y: 0.21, r: 0.7, o: 0.15 },
  { x: 0.65, y: 0.78, r: 0.7, o: 0.15 },
];

export function RadialAxisStage({
  locale,
  axes,
  generationKey,
  isLoading,
  activeRay,
  onChoosePole,
  onCancel,
  cubeSlot,
}: RadialAxisStageProps) {
  const t = MESSAGES[locale];
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 1240, height: 610 });
  const [hovered, setHovered] = useState<{ axisIndex: number; side: AxisSide } | null>(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setSize({
          width: rect.width,
          height: rect.height || 610,
        });
      }
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isDesktopStar = size.width >= 760;
  const centerX = size.width / 2;
  const centerY = isDesktopStar ? 276 : 160;

  const anchors = useMemo<StarAnchor[]>(() => {
    const tList = getSpreadT(axes.length);
    const cubeHalfW = Math.min(290, Math.max(166, size.width * 0.225));
    const spanY = axes.length <= 4 ? 174 : axes.length === 5 ? 210 : axes.length === 6 ? 228 : axes.length === 7 ? 242 : 254;
    const maxExtra = Math.min(118, Math.max(46, size.width * 0.095 - 8));

    return axes.map((axis, idx) => {
      const t = tList[idx] ?? 0;
      const yRight = t * spanY;
      const extraReach = maxExtra * (1 - 0.5 * t * t);
      const xOffset = cubeHalfW + Math.max(30, extraReach);
      const len = Math.hypot(xOffset, yRight) || 1;

      return {
        axisIndex: idx,
        axis,
        rightX: centerX + xOffset,
        rightY: centerY + yRight,
        leftX: centerX - xOffset,
        leftY: centerY - yRight,
        unitX: xOffset / len,
        unitY: yRight / len,
      };
    });
  }, [axes, centerX, centerY, size.width]);

  const travelVector = useMemo(() => {
    if (!isLoading || !activeRay) return { x: 0, y: 0 };
    const anchor = anchors.find((a) => a.axisIndex === activeRay.axisIndex);
    if (!anchor) return { x: 0, y: 0 };
    const dir = activeRay.side === 'right' ? 1 : -1;
    return { x: anchor.unitX * dir, y: anchor.unitY * dir };
  }, [activeRay, anchors, isLoading]);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const sceneParallaxTransform =
    !prefersReduced && isLoading && activeRay
      ? `translate3d(${-travelVector.x * 28}px, ${-travelVector.y * 18}px, 0) scale(1.03)`
      : 'translate3d(0, 0, 0) scale(1)';

  const cubeTravelTransform =
    !prefersReduced && isLoading && activeRay
      ? `translate3d(${travelVector.x * 16}px, ${travelVector.y * 10}px, 0) scale(0.975)`
      : 'translate3d(0, 0, 0) scale(1)';

  const renderRayState = (axisIndex: number, side: AxisSide) => {
    const isActive =
      isLoading && activeRay?.axisIndex === axisIndex && activeRay.side === side;
    const isHovered =
      !isLoading && hovered?.axisIndex === axisIndex && hovered.side === side;
    const isDimmed = isLoading && !isActive;
    return { isActive, isHovered, isDimmed };
  };

  const isSideExplored = (axis: Axis, side: AxisSide): boolean => {
    if (axis.exploredSides?.includes(side)) return true;
    return axis.exploredSide === side;
  };

  const isSideReturn = (axis: Axis, side: AxisSide): boolean =>
    Boolean(axis.isReturn && axis.returnSide === side);

  return (
    <div ref={stageRef} className="relative w-full flex flex-col items-center">
      {isDesktopStar ? (
        <div
          className="relative w-full h-[610px] flex items-center justify-center overflow-visible"
          aria-label={t.raysAria}
        >
          {/* Parallax instrument backdrop + SVG starburst rays */}
          <div
            className="pointer-events-none absolute inset-0 overflow-visible"
            style={{
              transform: sceneParallaxTransform,
              transition: 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <svg
              key={`rays-${generationKey}`}
              width={size.width}
              height={610}
              viewBox={`0 0 ${size.width} 610`}
              className="w-full h-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <filter
                  id="ray-glow"
                  filterUnits="userSpaceOnUse"
                  x={-40}
                  y={-40}
                  width={size.width + 80}
                  height={690}
                >
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {STAR_TICKS.map((star, i) => (
                <circle
                  key={i}
                  cx={star.x * size.width}
                  cy={star.y * 610}
                  r={star.r}
                  fill="#efede7"
                  opacity={star.o}
                />
              ))}

              <ellipse
                cx={centerX}
                cy={centerY}
                rx={Math.min(420, size.width * 0.33)}
                ry={236}
                fill="none"
                stroke="rgba(236, 234, 228, 0.045)"
                strokeDasharray="2 7"
              />
              <ellipse
                cx={centerX}
                cy={centerY}
                rx={Math.min(340, size.width * 0.265)}
                ry={176}
                fill="none"
                stroke="rgba(236, 234, 228, 0.035)"
              />

              {anchors.map((a, idx) => {
                const leftState = renderRayState(a.axisIndex, 'left');
                const rightState = renderRayState(a.axisIndex, 'right');
                const delay = `${idx * 45}ms`;

                const renderBeam = (
                  x2: number,
                  y2: number,
                  state: { isActive: boolean; isHovered: boolean; isDimmed: boolean },
                  side: AxisSide,
                  keySuffix: string
                ) => {
                  const isReturn = isSideReturn(a.axis, side);
                  const explored = isSideExplored(a.axis, side);
                  const stroke = state.isActive
                    ? '#f0dfb8'
                    : state.isHovered
                      ? '#d6c39c'
                      : isReturn
                        ? 'rgba(214, 195, 156, 0.42)'
                        : explored
                          ? 'rgba(214, 195, 156, 0.3)'
                          : 'rgba(236, 234, 228, 0.16)';
                  const strokeWidth = state.isActive
                    ? 2
                    : state.isHovered || isReturn
                      ? 1.5
                      : 1;
                  const opacity = state.isDimmed ? 0.2 : 1;

                  return (
                    <g
                      key={keySuffix}
                      style={{
                        opacity,
                        transition: 'opacity 320ms ease',
                      }}
                    >
                      <line
                        x1={centerX}
                        y1={centerY}
                        x2={x2}
                        y2={y2}
                        pathLength={1}
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                        strokeDasharray={isReturn && !state.isActive ? '4 4' : undefined}
                        filter={state.isActive || state.isHovered ? 'url(#ray-glow)' : undefined}
                        className={`${isReturn ? '' : 'ray-draw-out'} ${
                          state.isActive ? 'ray-active-pulse' : ''
                        }`}
                        style={isReturn ? undefined : { animationDelay: delay }}
                      />
                      <circle
                        cx={x2}
                        cy={y2}
                        r={state.isActive ? 4 : state.isHovered ? 3.5 : isReturn || explored ? 3 : 2.3}
                        fill={
                          state.isActive
                            ? '#f6e7c4'
                            : state.isHovered || isReturn || explored
                              ? '#d6c39c'
                              : 'rgba(236, 234, 228, 0.42)'
                        }
                        className="pole-bloom"
                        style={{
                          animationDelay: `${idx * 45 + 160}ms`,
                          transition: 'r 220ms ease, fill 220ms ease',
                        }}
                      />
                    </g>
                  );
                };

                return (
                  <g key={`axis-group-${a.axisIndex}`}>
                    {renderBeam(a.leftX, a.leftY, leftState, 'left', `l-${a.axisIndex}`)}
                    {renderBeam(a.rightX, a.rightY, rightState, 'right', `r-${a.axisIndex}`)}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Center cube floating above the ray hub (never keyed so 3D rotation stays smooth) */}
          <div
            className="relative z-10 w-full max-w-[580px]"
            style={{
              transform: cubeTravelTransform,
              transition: 'transform 640ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {cubeSlot}
          </div>

          {/* Ray tip clickable labels */}
          <div
            key={`poles-${generationKey}`}
            className="absolute inset-0 z-20 pointer-events-none"
            style={{
              transform: sceneParallaxTransform,
              transition: 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {anchors.map((a, idx) => {
              const leftState = renderRayState(a.axisIndex, 'left');
              const rightState = renderRayState(a.axisIndex, 'right');
              const delay = `${idx * 46 + 120}ms`;

              const renderPoleButton = (
                side: AxisSide,
                pole: string,
                state: { isActive: boolean; isHovered: boolean; isDimmed: boolean },
                x: number,
                y: number,
                align: 'left' | 'right'
              ) => {
                const isReturn = isSideReturn(a.axis, side);
                const explored = isSideExplored(a.axis, side);

                const returnHint = isReturn ? a.axis.returnTargetLabel : undefined;

                return (
                  <button
                    type="button"
                    disabled={isLoading}
                    onMouseEnter={() => setHovered({ axisIndex: a.axisIndex, side })}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => setHovered({ axisIndex: a.axisIndex, side })}
                    onBlur={() => setHovered(null)}
                    onClick={() => onChoosePole(a.axis, side, pole, a.axisIndex)}
                    title={
                      isReturn
                        ? t.returnTooltip(returnHint)
                        : explored
                          ? t.exploredTooltip
                          : undefined
                    }
                    className={`pointer-events-auto pole-bloom absolute max-w-[min(210px,20vw)] px-3.5 py-2 rounded-full text-xs sm:text-[14px] leading-snug tracking-wide transition-all duration-200 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5 ${
                      align === 'right' ? 'justify-end text-right' : 'justify-start text-left'
                    } ${
                      state.isActive
                        ? 'border border-[#d6c39c]/65 bg-[#d6c39c]/[0.18] text-[#fbf0d5] shadow-[0_0_24px_rgba(214,195,156,0.28)] scale-[1.05]'
                        : state.isHovered
                          ? 'border border-[#d6c39c]/50 bg-[#1b1d24]/95 text-[#f6eedb] shadow-[0_8px_24px_rgba(0,0,0,0.4)]'
                          : state.isDimmed
                            ? 'border border-white/[0.04] bg-[#121419]/60 text-[#726f67] opacity-35'
                            : isReturn
                              ? 'border border-dashed border-[#d6c39c]/45 bg-[#1b1812]/92 text-[#f0e0ba] hover:border-[#d6c39c]/75'
                              : explored
                                ? 'border border-[#d6c39c]/28 bg-[#16171d]/90 text-[#e6dfd0] hover:border-[#d6c39c]/55'
                                : 'border border-white/[0.09] bg-[#14161c]/88 text-[#d4d1c8] hover:border-[#d6c39c]/45'
                    }`}
                    style={{
                      left: `${x}px`,
                      top: `${y}px`,
                      transform: align === 'right' ? 'translate(-100%, -50%)' : 'translate(0, -50%)',
                      animationDelay: delay,
                    }}
                  >
                    {isReturn ? <ReturnIcon /> : null}
                    <span className="truncate">{pole}</span>
                    {!isReturn && explored ? (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#d6c39c]/85"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              };

              return (
                <div key={`labels-${a.axisIndex}`}>
                  {renderPoleButton(
                    'left',
                    a.axis.left,
                    leftState,
                    a.leftX - 12,
                    a.leftY,
                    'right'
                  )}
                  {renderPoleButton(
                    'right',
                    a.axis.right,
                    rightState,
                    a.rightX + 12,
                    a.rightY,
                    'left'
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Compact mobile layout */
        <div className="w-full flex flex-col items-center gap-4">
          <div
            className="w-full max-w-[420px]"
            style={{
              transform: cubeTravelTransform,
              transition: 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {cubeSlot}
          </div>

          <svg
            key={`mfan-${generationKey}`}
            viewBox="0 0 280 28"
            className="w-56 h-7 -mt-2 opacity-65 pointer-events-none"
            aria-hidden="true"
          >
            {[-105, -52, 0, 52, 105].map((dx, i) => (
              <line
                key={i}
                x1={140}
                y1={0}
                x2={140 + dx}
                y2={28}
                pathLength={1}
                stroke={isLoading ? 'rgba(214, 195, 156, 0.35)' : 'rgba(236, 234, 228, 0.16)'}
                strokeWidth="1"
                className="ray-draw-out"
                style={{ animationDelay: `${i * 40}ms` }}
              />
            ))}
          </svg>

          <div
            key={`mpoles-${generationKey}`}
            className="w-full max-w-[460px] flex flex-col gap-2"
            aria-label={t.axesAria}
          >
            {axes.map((axis, idx) => {
              const leftState = renderRayState(idx, 'left');
              const rightState = renderRayState(idx, 'right');
              const leftReturn = isSideReturn(axis, 'left');
              const rightReturn = isSideReturn(axis, 'right');
              const leftExplored = isSideExplored(axis, 'left');
              const rightExplored = isSideExplored(axis, 'right');

              return (
                <div
                  key={`${axis.left}-${axis.right}-${idx}`}
                  className="pole-bloom grid grid-cols-[1fr_auto_1fr] items-center gap-2"
                  style={{ animationDelay: `${idx * 45}ms` }}
                >
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => onChoosePole(axis, 'left', axis.left, idx)}
                    className={`rounded-full border px-3 py-1.5 text-left text-xs transition-all cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5 ${
                      leftState.isActive
                        ? 'border-[#d6c39c]/65 bg-[#d6c39c]/[0.18] text-[#fbf0d5]'
                        : leftState.isDimmed
                          ? 'border-white/[0.05] bg-white/[0.01] text-[#6d6a62] opacity-40'
                          : leftReturn
                            ? 'border-dashed border-[#d6c39c]/45 bg-[#1b1812]/92 text-[#f0e0ba]'
                            : leftExplored
                              ? 'border-[#d6c39c]/30 bg-[#16171d]/90 text-[#e6dfd0]'
                              : 'border-white/[0.09] bg-[#14161c]/85 text-[#d4d1c8] hover:border-[#d6c39c]/45'
                    }`}
                  >
                    {leftReturn ? <ReturnIcon /> : null}
                    <span className="truncate">{axis.left}</span>
                    {!leftReturn && leftExplored ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#d6c39c]/85 shrink-0" />
                    ) : null}
                  </button>

                  <span className="h-[1px] w-4 bg-white/[0.14]" aria-hidden="true" />

                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => onChoosePole(axis, 'right', axis.right, idx)}
                    className={`rounded-full border px-3 py-1.5 text-right text-xs transition-all cursor-pointer disabled:cursor-not-allowed flex items-center justify-end gap-1.5 ${
                      rightState.isActive
                        ? 'border-[#d6c39c]/65 bg-[#d6c39c]/[0.18] text-[#fbf0d5]'
                        : rightState.isDimmed
                          ? 'border-white/[0.05] bg-white/[0.01] text-[#6d6a62] opacity-40'
                          : rightReturn
                            ? 'border-dashed border-[#d6c39c]/45 bg-[#1b1812]/92 text-[#f0e0ba]'
                            : rightExplored
                              ? 'border-[#d6c39c]/30 bg-[#16171d]/90 text-[#e6dfd0]'
                              : 'border-white/[0.09] bg-[#14161c]/85 text-[#d4d1c8] hover:border-[#d6c39c]/45'
                    }`}
                  >
                    {!rightReturn && rightExplored ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#d6c39c]/85 shrink-0" />
                    ) : null}
                    <span className="truncate">{axis.right}</span>
                    {rightReturn ? <ReturnIcon /> : null}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-2 h-8 flex items-center justify-center">
        {isLoading && onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-white/[0.16] bg-[#14161b]/90 px-4 py-1 text-[11px] text-[#c7c4bb] transition-colors hover:bg-white/[0.08] hover:text-[#efede7] cursor-pointer"
          >
            {t.cancel}
          </button>
        ) : null}
      </div>
    </div>
  );
}
