import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef } from 'react';
import { MAX_SEED_LENGTH } from '../core/constants';
import { EXAMPLE_SEEDS_BY_LOCALE, MESSAGES } from '../core/i18n';
import type { Locale } from '../core/types';

interface SeedInputProps {
  locale: Locale;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  isLoading: boolean;
  disabled?: boolean;
  statusNote?: string | null;
}

function pickRandomSeeds(pool: string[], count: number): string[] {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

export function SeedInput({
  locale,
  value,
  onChange,
  onSubmit,
  onCancel,
  isLoading,
  disabled,
  statusNote,
}: SeedInputProps) {
  const t = MESSAGES[locale];
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const shownExamples = useMemo(
    () => pickRandomSeeds(EXAMPLE_SEEDS_BY_LOCALE[locale], 3),
    [locale]
  );

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim() || isLoading || disabled) return;
    onSubmit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (value.trim() && !isLoading && !disabled) {
        onSubmit();
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !value.includes('\n')) {
      e.preventDefault();
      if (value.trim() && !isLoading && !disabled) {
        onSubmit();
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-[640px] mx-auto flex flex-col items-center gap-6"
    >
      <div className="w-full rounded-2xl border border-white/[0.11] bg-[#14161b]/90 p-5 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45)] transition-colors focus-within:border-[#d6c39c]/45">
        <label
          htmlFor="seed-input"
          className="block text-[11px] uppercase tracking-[0.22em] text-[#7c7970] mb-3"
        >
          {t.seedLabel}
        </label>
        <textarea
          ref={textareaRef}
          id="seed-input"
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, MAX_SEED_LENGTH))}
          onKeyDown={handleKeyDown}
          rows={3}
          disabled={isLoading || disabled}
          placeholder={t.seedPlaceholder}
          className="w-full resize-none bg-transparent font-literary text-lg sm:text-xl leading-relaxed text-[#efede7] placeholder:text-[#57554f] focus:outline-none disabled:opacity-60"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
          <span className="text-[11px] text-[#68665f]">
            {value.length}/{MAX_SEED_LENGTH} · {t.seedHint}
          </span>

          <div className="flex items-center gap-2">
            {isLoading && onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-full border border-white/[0.16] bg-white/[0.04] px-4 py-2 text-xs font-medium text-[#d8d5cc] transition-colors hover:bg-white/[0.08] cursor-pointer"
              >
                {t.cancel}
              </button>
            ) : null}
            <button
              type="submit"
              disabled={!value.trim() || isLoading || disabled}
              className="rounded-full bg-[#efede7] px-5 py-2 text-xs font-medium tracking-wide text-[#0c0d10] transition-all hover:bg-[#f8f5ef] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? t.polishingButton : t.startButton}
            </button>
          </div>
        </div>
      </div>

      {statusNote ? <p className="text-center text-xs text-[#9c9990]">{statusNote}</p> : null}

      <div className="flex flex-wrap justify-center gap-2">
        {shownExamples.map((example) => (
          <button
            key={example}
            type="button"
            disabled={isLoading || disabled}
            onClick={() => onChange(example)}
            className="rounded-full border border-white/[0.08] bg-white/[0.02] px-3 py-1.5 text-[11px] text-[#8f8c83] transition-colors hover:border-white/[0.18] hover:text-[#dcd9d0] disabled:opacity-40 cursor-pointer"
          >
            {example}
          </button>
        ))}
      </div>
    </form>
  );
}
