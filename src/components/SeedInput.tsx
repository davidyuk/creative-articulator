import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef } from 'react';
import { MAX_SEED_LENGTH } from '../core/constants';

interface SeedInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  isLoading: boolean;
  disabled?: boolean;
  statusNote?: string | null;
}

const EXAMPLE_SEEDS = [
  'устал притворяться что всё под контролем',
  'деньги не делают свободным просто тише',
  'мы любим не людей а то какими мы с ними кажемся',
  'всё важное всегда происходит когда его не ждёшь',
  'не хочу быть правым хочу чтобы отпустило',
  'иногда проще уйти чем объяснять зачем остался',
  'люди скучают не по прошлому а по себе молодым',
  'чем громче кто-то говорит о свободе тем теснее рядом',
  'мы боимся не одиночества а что в тишине станет всё понятно',
  'самая дорогая привычка делать вид что не больно',
  'нельзя спасти того кому удобно тонуть',
  'обещания легче всего даются когда не собираешься оставаться',
  'взросление это когда перестаёшь ждать что кто-то извинится',
  'мы тратим полжизни доказывая что нам всё равно',
  'искренность это роскошь которую все хвалят но редко терпят',
  'хорошие воспоминания часто просто плохо запомненные плохие',
  'если приходится постоянно напоминать о себе значит тебя уже забыли',
  'любая правда сначала звучит как обида',
  'не хватает не времени а смелости перестать тянуть лишнее',
  'тишина после ссоры говорит больше чем сама ссора',
  'мы прощаем не потому что стало легче а потому что устали помнить',
  'страшно не ошибиться а привыкнуть к ошибке и назвать её судьбой',
  'иногда лучшая поддержка просто не давать советов',
  'чем сильнее хочется понравиться тем меньше от тебя остаётся',
  'свобода начинается там где перестаёшь ждать разрешения',
  'не все кто рядом действительно на твоей стороне',
  'самый честный разговор всегда случается с самим собой перед сном',
  'люди редко меняются они просто учатся прятать это лучше',
  'мы часто путаем привычку с привязанностью',
  'чем меньше объясняешь тем меньше тебя можно переспорить',
  'доброта без границ быстро превращается в удобство для других',
  'почти всё что мы называем ленью на самом деле усталость от чужих целей',
  'правда в глазах другого всегда кажется слишком резкой',
  'тяжелее всего отпускать не человека а версию себя рядом с ним',
  'если тебе приходится заслуживать любовь это уже не любовь',
  'настоящий покой это когда больше не нужно никому ничего доказывать',
  'мы запоминаем не слова а то как после них стало тихо',
  'у каждого есть мысль которую он боится даже сам себе сформулировать',
  'слишком много сил уходит на то чтобы казаться нормальным',
  'счастливые люди редко учат других как жить',
  'проще всего потерять себя пытаясь всем угодить',
  'иногда шаг назад единственное движение вперёд',
  'любое ожидание тихо съедает сегодняшний день',
  'мы не против перемен мы против того чтобы меняться пришлось первым',
  'самые сильные привязанности растут из незавершённых разговоров',
  'не нужно быть сильнее всех достаточно не ломаться о мелочи',
  'иногда молчание единственный способ не соврать',
  'проблема не в том что никто не понимает а в том что мы сами молчим',
  'честность пугает тех кто привык договариваться через недомолвки',
  'больше всего устаёшь не от работы а от необходимости улыбаться',
  'мы часто ищем спасение в тех кто сам едва держится',
  'если решение даётся слишком легко значит ты чего-то не учёл',
  'взрослые разговоры почти всегда про то о чём не хочется говорить',
  'даже самая красивая ложь со временем начинает пахнуть страхом',
  'всё что ты откладываешь на потом продолжает тихо забирать силы',
  'люди прощают резкость но редко прощают равнодушие',
  'мы боимся не конца а пустоты сразу после него',
  'самое трудное в переменах пережить момент когда старое уже умерло а новое не началось',
];

function pickRandomSeeds(pool: string[], count: number): string[] {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

export function SeedInput({
  value,
  onChange,
  onSubmit,
  onCancel,
  isLoading,
  disabled,
  statusNote,
}: SeedInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const shownExamples = useMemo(() => pickRandomSeeds(EXAMPLE_SEEDS, 3), []);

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
        <label htmlFor="seed-input" className="block text-[11px] uppercase tracking-[0.22em] text-[#7c7970] mb-3">
          Зародыш мысли
        </label>
        <textarea
          ref={textareaRef}
          id="seed-input"
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, MAX_SEED_LENGTH))}
          onKeyDown={handleKeyDown}
          rows={3}
          disabled={isLoading || disabled}
          placeholder="короткий набросок — от пары слов до двух предложений..."
          className="w-full resize-none bg-transparent font-literary text-lg sm:text-xl leading-relaxed text-[#efede7] placeholder:text-[#57554f] focus:outline-none disabled:opacity-60"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
          <span className="text-[11px] text-[#68665f]">
            {value.length}/{MAX_SEED_LENGTH} · Enter или Ctrl/⌘+Enter
          </span>

          <div className="flex items-center gap-2">
            {isLoading && onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-full border border-white/[0.16] bg-white/[0.04] px-4 py-2 text-xs font-medium text-[#d8d5cc] transition-colors hover:bg-white/[0.08] cursor-pointer"
              >
                Отменить
              </button>
            ) : null}
            <button
              type="submit"
              disabled={!value.trim() || isLoading || disabled}
              className="rounded-full bg-[#efede7] px-5 py-2 text-xs font-medium tracking-wide text-[#0c0d10] transition-all hover:bg-[#f8f5ef] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? 'Огранка…' : 'Начать'}
            </button>
          </div>
        </div>
      </div>

      {statusNote ? (
        <p className="text-center text-xs text-[#9c9990]">{statusNote}</p>
      ) : null}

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
