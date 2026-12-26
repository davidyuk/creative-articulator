import { type RefObject, useEffect, useRef, useState } from 'react';
import { MESSAGES } from '../core/i18n';
import type { Locale, ProviderKind } from '../core/types';

interface ManitouHeaderProps {
  locale: Locale;
  onChangeLocale: (next: Locale) => void;
  score: number;
  lastDurationMs: number;
  lastTokens: number;
  boostSignal: number;
  provider: ProviderKind;
  onOpenSettings: () => void;
  showResetBrand?: boolean;
  onBrandClick?: () => void;
  targetRef?: RefObject<HTMLDivElement | null>;
  receiving?: boolean;
  historyCount?: number;
  onOpenHistory?: () => void;
  isLoading?: boolean;
  estimatedMs?: number;
}

/**
 * Adaptive asymptotic progress hairline sitting on the bottom border of the header.
 * Estimates completion from previous response times of the active provider and never
 * shifts layout or reaches 100% before the response actually arrives.
 */
function HeaderProgressLine({
  active,
  estimatedMs,
}: {
  active: boolean;
  estimatedMs: number;
}) {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const rafRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);
  const wasActiveRef = useRef(false);

  useEffect(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    if (active) {
      wasActiveRef.current = true;
      setVisible(true);
      setProgress(0.03);
      const startTime = performance.now();
      const target = Math.max(250, estimatedMs);

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const ratio = elapsed / target;
        // Smooth rise to ~84% around expected time, then gentle asymptotic creep toward 96%
        const next =
          ratio <= 1
            ? 0.03 + 0.81 * (1 - Math.pow(1 - ratio, 2.2))
            : 0.84 + 0.12 * (1 - Math.exp(-(ratio - 1) * 0.75));
        setProgress(next);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      return () => {
        cancelAnimationFrame(rafRef.current);
      };
    }

    cancelAnimationFrame(rafRef.current);
    if (wasActiveRef.current) {
      wasActiveRef.current = false;
      setProgress(1);
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 260);
    }

    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [active, estimatedMs]);

  if (!visible) return null;

  return (
    <div
      className="pointer-events-none absolute inset-x-0 -bottom-[1px] h-[2px] overflow-hidden"
      aria-hidden="true"
    >
      <div
        className="h-full bg-gradient-to-r from-[#d6c39c]/35 via-[#f2e2bf] to-[#d6c39c] shadow-[0_0_12px_rgba(232,213,173,0.75)] transition-opacity duration-200"
        style={{
          width: `${Math.round(progress * 1000) / 10}%`,
          opacity: active ? 1 : 0.85,
        }}
      />
    </div>
  );
}

function useAnimatedValue(value: number, bumpTick: number): { display: number; bumping: boolean } {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  const [bumping, setBumping] = useState(false);

  useEffect(() => {
    const start = prevRef.current;
    const end = value;
    prevRef.current = end;

    if (start === end) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    setBumping(true);
    const bumpTimer = window.setTimeout(() => setBumping(false), 640);

    if (prefersReduced) {
      setDisplay(end);
      return () => window.clearTimeout(bumpTimer);
    }

    const duration = 440;
    const t0 = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + (end - start) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(bumpTimer);
    };
  }, [value, bumpTick]);

  return { display, bumping };
}

function normalizedFill(value: number): number {
  return Math.max(0.14, Math.min(1, (Math.log10(Math.max(10, value)) - 0.85) / 2.25));
}

/**
 * Column I — Generation time readout (ms):
 * alabaster sans figures flanked by a tiny 5-tick vertical ruler scale.
 */
function LatencyColumn({
  valueMs,
  bumpTick,
  tooltip,
}: {
  valueMs: number;
  bumpTick: number;
  tooltip: string;
}) {
  const { display, bumping } = useAnimatedValue(valueMs, bumpTick);
  const fill = valueMs <= 0 ? 0 : Math.max(0.16, Math.min(1, valueMs / 6000));
  const activeTicks = Math.round(fill * 5);

  return (
    <div
      title={tooltip}
      className="relative flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 sm:px-3 py-1.5 min-w-[72px] sm:min-w-[88px]"
    >
      {/* Tiny vertical ruler ticks (bottom to top) */}
      <div className="flex flex-col-reverse gap-[2.5px] py-0.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((tick) => {
          const lit = tick <= activeTicks;
          const wide = tick === 1 || tick === 3 || tick === 5;
          return (
            <span
              key={tick}
              className={`block h-[1.5px] rounded-full transition-all duration-500 ${
                wide ? 'w-2' : 'w-1.5'
              } ${lit ? 'bg-[#efede7]/85' : 'bg-white/[0.12]'}`}
            />
          );
        })}
      </div>

      <div className="flex flex-col items-end justify-center flex-1">
        <span
          className="text-[7px] leading-none text-[#efede7]/35 mb-0.5 select-none"
          aria-hidden="true"
        >
          ◇
        </span>
        <div className="flex items-baseline gap-0.5">
          <span
            key={bumping ? `l-${valueMs}-${bumpTick}` : `ls-${valueMs}`}
            className={`font-numeric text-sm sm:text-[15px] font-medium tracking-[0.06em] leading-none text-[#efede7] ${
              bumping ? 'manitou-bump-left' : ''
            }`}
          >
            {display}
          </span>
          <span className="text-[9px] text-[#9c9990] leading-none">ms</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Column II — Sacred warm-gold literary drum (elevated centerpiece):
 * serif tabular figures framed by hairline brass rules over a 7-segment meter.
 */
function GoldDrumColumn({ value, bumpTick }: { value: number; bumpTick: number }) {
  const { display, bumping } = useAnimatedValue(value, bumpTick);
  const fill = value <= 0 ? 0 : normalizedFill(value);
  const activeSegments = value <= 0 ? 0 : Math.max(1, Math.round(fill * 7));

  return (
    <div
      className={`relative flex flex-col items-center justify-center rounded-xl border px-3.5 sm:px-5 py-1.5 min-w-[78px] sm:min-w-[96px] transition-all duration-500 ${
        bumping
          ? 'border-[#e8d5ad]/60 bg-gradient-to-b from-[#d6c39c]/[0.16] to-[#d6c39c]/[0.04] shadow-[0_0_24px_rgba(214,195,156,0.22)]'
          : 'border-[#d6c39c]/28 bg-gradient-to-b from-[#d6c39c]/[0.07] to-transparent'
      }`}
    >
      {/* Top hairline ornament */}
      <div className="flex items-center gap-1.5 w-full mb-1" aria-hidden="true">
        <span className="h-[1px] flex-1 bg-[#d6c39c]/28" />
        <span className="h-1 w-1 rotate-45 bg-[#e8d5ad]/75" />
        <span className="h-[1px] flex-1 bg-[#d6c39c]/28" />
      </div>

      <span
        key={bumping ? `c-${value}-${bumpTick}` : `cs-${value}`}
        className={`font-literary font-numeric text-lg sm:text-[1.32rem] font-medium tracking-[0.08em] leading-none text-[#f2e2bf] ${
          bumping ? 'manitou-bump-center' : ''
        }`}
      >
        {String(display).padStart(3, '0')}
      </span>

      {/* 7-segment horizontal golden meter */}
      <div className="flex items-center gap-[3px] mt-1.5" aria-hidden="true">
        {[1, 2, 3, 4, 5, 6, 7].map((seg) => {
          const lit = seg <= activeSegments;
          return (
            <span
              key={seg}
              className={`block h-[2.5px] w-2 rounded-[1px] transition-all duration-500 ${
                lit
                  ? 'bg-[#e8d5ad]/90 shadow-[0_0_6px_rgba(232,213,173,0.45)]'
                  : 'bg-[#d6c39c]/15'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Column III — Token usage readout (silver-slate mono):
 * monospace tabular figures framed by micro corner brackets over stepped pulse bars.
 */
function TokensColumn({
  tokens,
  bumpTick,
  tooltip,
}: {
  tokens: number;
  bumpTick: number;
  tooltip: string;
}) {
  const { display, bumping } = useAnimatedValue(tokens, bumpTick);
  const fill =
    tokens <= 0 ? 0 : Math.max(0.18, Math.min(1, Math.log10(Math.max(10, tokens)) / 4.4));
  const activeBars = Math.round(fill * 5);
  const barHeights = ['h-1', 'h-1.5', 'h-2.5', 'h-1.5', 'h-1'];

  return (
    <div
      title={tooltip}
      className="relative flex flex-col items-center justify-center px-3 sm:px-3.5 py-1.5 min-w-[74px] sm:min-w-[90px] bg-[#131720]/55 rounded-md"
    >
      {/* Corner reticle ticks */}
      <span
        className="pointer-events-none absolute top-0 left-0 h-2 w-2 border-t border-l border-[#a9bfd4]/40"
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute top-0 right-0 h-2 w-2 border-t border-r border-[#a9bfd4]/40"
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute bottom-0 left-0 h-2 w-2 border-b border-l border-[#a9bfd4]/40"
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b border-r border-[#a9bfd4]/40"
        aria-hidden="true"
      />

      <div className="flex items-baseline gap-1">
        <span
          className={`h-1 w-1 self-center rounded-full transition-colors duration-300 ${
            bumping ? 'bg-[#d8ebff] shadow-[0_0_8px_rgba(180,210,245,0.9)]' : 'bg-[#9db7d1]/55'
          }`}
          aria-hidden="true"
        />
        <span
          key={bumping ? `r-${tokens}-${bumpTick}` : `rs-${tokens}`}
          className={`font-mono font-numeric text-xs sm:text-[13.5px] tracking-[0.06em] leading-none text-[#cbd8e6] ${
            bumping ? 'manitou-bump-right' : ''
          }`}
        >
          {display}
        </span>
        <span className="font-mono text-[8.5px] text-[#7f93a8] leading-none">tok</span>
      </div>

      {/* Stepped signal bars */}
      <div className="flex items-end gap-[3px] mt-1.5 h-2.5" aria-hidden="true">
        {barHeights.map((h, i) => {
          const lit = i + 1 <= activeBars;
          return (
            <span
              key={i}
              className={`block w-[2.5px] rounded-full transition-all duration-500 ${h} ${
                lit ? 'bg-[#b5cbe0]/85' : 'bg-[#8da4ba]/18'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

export function ManitouHeader({
  locale,
  onChangeLocale,
  score,
  lastDurationMs,
  lastTokens,
  boostSignal,
  provider,
  onOpenSettings,
  showResetBrand,
  onBrandClick,
  targetRef,
  receiving,
  historyCount = 0,
  onOpenHistory,
  isLoading = false,
  estimatedMs = 3500,
}: ManitouHeaderProps) {
  const t = MESSAGES[locale];
  const nextLocale: Locale = locale === 'ru' ? 'en' : 'ru';

  return (
    <header className="relative w-full px-4 sm:px-8 pt-3.5 pb-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-y-2.5 gap-x-3 border-b border-white/[0.06]">
      <a
        href="#/"
        onClick={(e) => {
          e.preventDefault();
          onBrandClick?.();
        }}
        title={t.homeTooltip}
        className={`font-literary text-base sm:text-lg tracking-[0.04em] transition-colors shrink-0 ${
          showResetBrand
            ? 'text-[#dcd8ce] hover:text-[#f6e8c8]'
            : 'text-[#e5e1d7] hover:text-[#f6e8c8]'
        }`}
      >
        {t.appTitle}
      </a>

      {/* Three distinct minimalist instruments: latency (ms), Manitou score, tokens */}
      <div
        ref={targetRef}
        className={`order-3 w-full sm:order-none sm:w-auto flex items-center justify-center gap-2 sm:gap-4 rounded-2xl px-2 py-0.5 transition-shadow ${
          receiving ? 'manitou-receive-glow' : ''
        }`}
        aria-label={`${lastDurationMs} ms, ${score}, ${lastTokens} tok`}
      >
        <LatencyColumn valueMs={lastDurationMs} bumpTick={boostSignal} tooltip={t.latencyTooltip} />
        <GoldDrumColumn value={score} bumpTick={boostSignal} />
        <TokensColumn tokens={lastTokens} bumpTick={boostSignal} tooltip={t.tokensTooltip} />
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {historyCount > 0 && onOpenHistory ? (
          <button
            type="button"
            onClick={onOpenHistory}
            className="flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-[11px] text-[#b9b6ad] transition-colors hover:border-white/[0.2] hover:bg-white/[0.06] hover:text-[#efede7] cursor-pointer"
            title={t.historyTitle}
          >
            <svg
              className="h-3.5 w-3.5 opacity-80"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span className="hidden sm:inline">{t.history}</span>
            <span className="font-numeric text-[#d6c39c]">{historyCount}</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => onChangeLocale(nextLocale)}
          className="rounded-full border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium tracking-wider text-[#b9b6ad] transition-colors hover:border-white/[0.2] hover:bg-white/[0.06] hover:text-[#efede7] cursor-pointer"
          title={t.languageLabel}
        >
          {locale.toUpperCase()}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-[11px] text-[#b9b6ad] transition-colors hover:border-white/[0.2] hover:bg-white/[0.06] hover:text-[#efede7] cursor-pointer"
          title={t.settingsTitle}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#d6c39c]/80" />
          <span className="hidden sm:inline">{t.providerBadges[provider]}</span>
          <svg
            className="h-3.5 w-3.5 opacity-80"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
          </svg>
        </button>
      </div>

      <HeaderProgressLine active={isLoading} estimatedMs={estimatedMs} />
    </header>
  );
}
