import { INITIAL_AXES } from '../core/constants';
import { simplifyPolePath } from '../core/poles';
import { computeLocalScore } from '../core/scoring';
import type {
  Axis,
  GenerateInitialResult,
  GenerateNextFaceParams,
  GenerateNextFaceResult,
  InitProgress,
  LLMProvider,
  ProviderAvailability,
  ShiftAxisParams,
  ShiftAxisResult,
} from '../core/types';

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Операция отменена', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Операция отменена', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function normalizeSeed(seed: string): { raw: string; lower: string } {
  const cleaned = seed.trim().replace(/\s+/g, ' ').replace(/[.!?…]+$/, '');
  if (!cleaned) {
    return { raw: 'Мысль требует тишины', lower: 'мысль требует тишины' };
  }
  const lower = cleaned.charAt(0).toLowerCase() + cleaned.slice(1);
  return { raw: cleaned.charAt(0).toUpperCase() + cleaned.slice(1), lower };
}

function extractCoreNounPhrase(seed: string): string {
  const cleaned = seed.trim().replace(/[.!?…,;:]+/g, ' ').replace(/\s+/g, ' ');
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length <= 4) return cleaned.toLowerCase();
  return words.slice(0, 4).join(' ').toLowerCase();
}

function classifyPole(pole: string):
  | 'simple'
  | 'complex'
  | 'naive'
  | 'smart'
  | 'kind'
  | 'sharp'
  | 'warm'
  | 'ruthless'
  | 'ironic'
  | 'poetic'
  | 'generic' {
  const p = pole.toLowerCase();
  if (/прощ|корот|ясн|простодуш|по-домаш|детск|открыт|чищ/.test(p)) return 'simple';
  if (/сложн|обстоятель|философ|загадоч|возвыш|многослойн|дальш|взросл/.test(p)) return 'complex';
  if (/наив|трогатель|доверчив|нежн|ласков|хрупк|робк|бережн/.test(p)) return 'naive';
  if (/умн|трезв|рациональ|холодн|точн|строг|спокойн|логич/.test(p)) return 'smart';
  if (/добр|тепл|светл|сердеч|честн|искрен|жив/.test(p)) return 'kind';
  if (/зл|остр|колч|язвитель|резк|едк|хлёст|колюч|дерзк/.test(p)) return 'sharp';
  if (/задушев|близ|интим|тиш|тихо|мягк|уют|шёпот/.test(p)) return 'warm';
  if (/безжалост|жёстк|суров|мрач|цинич|беспощад|сух/.test(p)) return 'ruthless';
  if (/иронич|лукав|хитр|смешн|насмеш|игрив/.test(p)) return 'ironic';
  if (/поэтич|печаль|лирич|груст|торжествен/.test(p)) return 'poetic';
  return 'generic';
}

const AXIS_DECKS: Axis[][] = [
  [
    { left: 'простодушнее', right: 'лукавее' },
    { left: 'трогательнее', right: 'суше' },
    { left: 'теплее', right: 'холоднее' },
    { left: 'искреннее', right: 'ироничнее' },
  ],
  [
    { left: 'доверчивей', right: 'трезвее' },
    { left: 'нежнее', right: 'резче' },
    { left: 'светлее', right: 'мрачнее' },
    { left: 'короче', right: 'обстоятельней' },
  ],
  [
    { left: 'по-детски честнее', right: 'циничнее' },
    { left: 'ласковей', right: 'колче' },
    { left: 'тише', right: 'громче' },
    { left: 'яснее', right: 'загадочней' },
  ],
  [
    { left: 'робее', right: 'дерзче' },
    { left: 'хрупче', right: 'упрямей' },
    { left: 'по-домашнему', right: 'с трибуны' },
    { left: 'с улыбкой', right: 'печальней' },
  ],
  [
    { left: 'сердечнее', right: 'едче' },
    { left: 'незащищённей', right: 'бронированней' },
    { left: 'прозрачней', right: 'гуще' },
    { left: 'честнее', right: 'хитрее' },
  ],
];

function axisKey(a: Axis): string {
  return [a.left.toLowerCase(), a.right.toLowerCase()].sort().join('::');
}

function pickNextAxes(stepIndex: number, chosenAxis: Axis): Axis[] {
  const excluded = axisKey(chosenAxis);
  const deck = AXIS_DECKS[(stepIndex + 1) % AXIS_DECKS.length];
  const filtered = deck.filter((a) => axisKey(a) !== excluded);
  if (filtered.length >= 6) return filtered.slice(0, 7);
  const extra = AXIS_DECKS[(stepIndex + 2) % AXIS_DECKS.length].filter(
    (a) => axisKey(a) !== excluded && !filtered.some((f) => axisKey(f) === axisKey(a))
  );
  const combined = [...filtered, ...extra];
  if (combined.length >= 6) return combined.slice(0, 7);
  const extra2 = AXIS_DECKS[(stepIndex + 3) % AXIS_DECKS.length].filter(
    (a) => axisKey(a) !== excluded && !combined.some((f) => axisKey(f) === axisKey(a))
  );
  return [...combined, ...extra2].slice(0, 6);
}

function buildVariantPool(
  tone: ReturnType<typeof classifyPole> | 'init',
  seedText: string,
  poleLabel: string | null
): string[] {
  const { raw, lower } = normalizeSeed(seedText);
  const core = extractCoreNounPhrase(seedText);

  switch (tone) {
    case 'init':
      return [
        `${raw} — и, кажется, именно с этого начинаются все важные разговоры.`,
        `Если сказать без лишних украшений, всё сводится к одному: ${lower}.`,
        `Мы привыкли обходить эту мысль стороной, но суть простая: ${lower}.`,
        `Иногда одна короткая фраза точнее целой главы: ${lower}.`,
        `${raw}. Произнести это вслух оказывается труднее, чем понять.`,
        `В тишине, когда не надо никому нравиться, остаётся одно: ${lower}.`,
        `О «${core}» обычно молчат — не от неведения, а от усталости.`,
        `Вся хитрость в том, чтобы не прятать простое: ${lower}.`,
        `Сколько ни ходи вокруг да около, возвращаешься к одному: ${lower}.`,
        `${raw} — вот и весь честный остаток.`,
      ];
    case 'simple':
      return [
        `Всё проще, чем кажется: ${lower}.`,
        `${raw}. Вот и вся правда, без лишних слов.`,
        `Не надо мудрить — ${lower}.`,
        `Если убрать всю шелуху, остаётся одно: ${lower}.`,
        `Скажем прямо и без затей: ${lower}.`,
        `${raw} — и тут нечего объяснять.`,
        `Иногда достаточно короткой фразы: ${lower}.`,
        `Без предисловий: ${lower}.`,
        `Всё давно ясно. ${raw}.`,
        `Коротко говоря, ${lower}.`,
      ];
    case 'complex':
      return [
        `В той тихой точке, где привычные формулы теряют вес, неожиданно проступает главное: ${lower}.`,
        `За внешней простотой скрывается нелёгкое равновесие, удерживающее мысль о том, что ${lower}.`,
        `Парадокс состоит не в самом факте, а в нашем долгом нежелании признать: ${lower}.`,
        `Когда отпадают декорации оправданий, остаётся конструкция куда строже — ${lower}.`,
        `Любая зрелая мысль проходит круг сомнений, прежде чем вернуться к исходному узлу: ${lower}.`,
        `Именно в зазоре между сказанным и подразумеваемым рождается ощущение, будто ${lower}.`,
        `Мы называем это случайностью, хотя за ней стоит упрямая логика: ${lower}.`,
        `Если проследить нить до самого основания, вся сложная речь сведётся к одному: ${lower}.`,
        `В оптике чужих ожиданий теряется очевидное — ${lower}.`,
        `О «${core}» невозможен прямой ответ: любая точность здесь звучит как парадокс.`,
      ];
    case 'naive':
      return [
        `А ведь если честно, по-настоящему — ${lower}. И так хочется, чтобы это было доброй правдой.`,
        `Наверное, я говорю смешно и неловко, но мне правда кажется: ${lower}.`,
        `В этом нет никакой хитрости — просто тихое, почти детское открытие: ${lower}.`,
        `Может, все давно это знают, а я только заметил: ${lower}. И от этого становится светлее.`,
        `Я всё ещё верю, почти вопреки привычке, что ${lower}.`,
        `Без всякой защиты, глядя прямо в глаза: ${lower}.`,
        `Странно, насколько живым оказывается простое чувство — ${lower}.`,
        `Иногда сердце понимает раньше головы: ${lower}.`,
        `Хочется верить, что даже это можно сказать открыто: ${lower}.`,
        `${raw} — просто, как рисунок на полях тетради.`,
      ];
    case 'smart':
      return [
        `Наблюдение простое, но точное: ${lower} — стоит лишь перестать путать желание с фактом.`,
        `В системе наших привычек это срабатывает безотказно: ${lower}.`,
        `Не нужно лишней драмы — достаточно спокойного взгляда, чтобы увидеть: ${lower}.`,
        `За большинством красивых отговорок прячется один рабочий механизм: ${lower}.`,
        `Если смотреть без сентиментальности, правило очевидно: ${lower}.`,
        `Опыт быстро учит не спорить с реальностью — ${lower}.`,
        `Всякий раз, когда отбрасываешь шум, формула остаётся прежней: ${lower}.`,
        `Самое неудобное свойство истины в том, что она проверяема: ${lower}.`,
        `Мы путаем сложность задачи с нежеланием её признать — ${lower}.`,
        `${raw}: гипотеза, которую жизнь подтверждает без поправок.`,
      ];
    case 'kind':
      return [
        `Во всём этом есть тихое утешение: ${lower}, и, значит, ещё не всё потеряно.`,
        `Порой нам не хватает бережного слова — например, признать, что ${lower}.`,
        `Не стоит корить себя за то, что ${lower}; именно с этого начинается тепло.`,
        `${raw} — и в этой человеческой слабости больше живого света, чем кажется со стороны.`,
        `Кажется, мы слишком строги к себе, хотя всё объяснимо: ${lower}.`,
        `Если выдохнуть и перестать воевать с собой, остаётся простое: ${lower}.`,
        `Пусть это звучит по-человечески: ${lower}, и с этим можно жить дальше.`,
        `В каждом таком признании есть место для спокойной доброты: ${lower}.`,
        `Иногда забота начинается с малого — услышать, что ${lower}.`,
        `О «${core}» хочется говорить тише и бережнее.`,
      ];
    case 'sharp':
      return [
        `Хватит делать вид, будто это новость: ${lower}.`,
        `Мы красиво называем это характером, хотя суть грубее: ${lower}.`,
        `Если не прятать голову в вату, диагноз звучит коротко: ${lower}.`,
        `${raw} — а все остальные слова придуманы, чтобы потянуть время.`,
        `Удобная сказка кончилась: ${lower}.`,
        `Называть вещи чужими именами больше не работает — ${lower}.`,
        `Вежливость здесь лишняя. ${raw}.`,
        `Правда редко просит разрешения: ${lower}.`,
        `О «${core}» врут особенно вдохновенно.`,
        `Сказки хороши до первого счёта: ${lower}.`,
      ];
    case 'warm':
      return [
        `Вечером, когда стихают разговоры, особенно ясно слышится: ${lower}.`,
        `Скажу тебе по секрету, без всякой позы — ${lower}.`,
        `Бывают мысли, которые не кричат, а просто садятся рядом: ${lower}.`,
        `О «${core}» не хочется спорить. С этим хочется тихо побыть рядом.`,
        `На кухне при тусклом свете это звучит совсем иначе: ${lower}.`,
        `Если говорить как близкому человеку, то правда такая: ${lower}.`,
        `Между нами говоря, всё куда нежнее: ${lower}.`,
        `Эта мысль не для трибуны, а для долгой прогулки вдвоём: ${lower}.`,
        `Иногда достаточно просто положить руку на стол и сказать: ${lower}.`,
        `${raw} — и от этого тихо отпускает.`,
      ];
    case 'ruthless':
      return [
        `Без жалости и анестезии: ${lower}.`,
        `Мир не станет мягче от наших оправданий. ${raw}.`,
        `Когда спадает позолота самообмана, остаётся сухой остаток: ${lower}.`,
        `Никакого чуда не будет — ${lower}.`,
        `Вычтем иллюзии, вычтем надежду на скидку: ${lower}.`,
        `Природа не читает наших извинений. ${raw}.`,
        `Любая слабость оплачивается по полному тарифу: ${lower}.`,
        `Факты равнодушны к тому, как красиво мы страдаем: ${lower}.`,
        `Не жди пощады от времени — ${lower}.`,
        `Точка. ${raw}.`,
      ];
    case 'ironic':
      return [
        `Замечательно устроены люди: сначала всё усложняют, потом удивляются, что ${lower}.`,
        `Разумеется, это чистое совпадение — как и всякий раз, когда ${lower}.`,
        `Самое забавное в том, что ${lower}, — как серьёзно мы делаем вид, будто всё под контролем.`,
        `${raw}. Во всяком случае, звучит удобнее правды.`,
        `Любопытная привычка века: называть очевидное «открытием» — ${lower}.`,
        `План был блестящий, жаль только, что ${lower}.`,
        `Если долго аплодировать декорациям, можно забыть, что ${lower}.`,
        `Все эксперты сошлись во мнении, но реальность упряма: ${lower}.`,
        `Смешнее всего то, что мы уже это проходили — ${lower}.`,
        `С лёгкой усмешкой признаем: ${lower}.`,
      ];
    case 'poetic':
      return [
        `Словно поздний свет на подоконнике, остаётся одно: ${lower}.`,
        `Мы проходим сквозь шум и время, чтобы однажды тихо узнать: ${lower}.`,
        `В долгой памяти остаётся не громкое, а хрупкое — ${lower}.`,
        `${raw}, и в этом есть печальная, но чистая мелодия.`,
        `Как след на мокром песке, эта правда держится до первого прилива: ${lower}.`,
        `Между закатом и разговором вдруг становится слышно: ${lower}.`,
        `Есть мысли, похожие на осеннее стекло — прозрачные и чуть прохладные: ${lower}.`,
        `Тень от слов длиннее самих слов, но суть проста: ${lower}.`,
        `Сквозь суету пробивается тихая строка: ${lower}.`,
        `О «${core}» лучше помнить, чем доказывать.`,
      ];
    default: {
      const p = poleLabel ?? 'сдвиг';
      return [
        `Поворот «${p}» меняет интонацию, не стирая зерна: ${lower}.`,
        `${raw} — теперь эта мысль звучит иначе, с новым дыханием и паузой.`,
        `Если прислушаться к оттенку «${p}», суть проступает отчётливей: ${lower}.`,
        `Не меняя сути, смещаем свет: ${lower}.`,
        `В тональности «${p}» слышнее главное: ${lower}.`,
        `О «${core}» в этом ключе хочется сказать проще и точнее.`,
        `Когда добавляешь «${p}», привычная фраза оживает: ${lower}.`,
        `Тот же нерв, другой ритм: ${lower}.`,
        `Свет падает под новым углом («${p}»), и остаётся одно: ${lower}.`,
        `${raw} — без фальши и лишнего шума.`,
      ];
    }
  }
}

function pickUnused(pool: string[], existing: string[]): string {
  const taken = new Set(existing.map((f) => f.trim().toLowerCase()));
  const next = pool.find((item) => !taken.has(item.trim().toLowerCase()));
  if (next) return next;
  return `${pool[existing.length % pool.length]} (${existing.length + 1})`;
}

export class MockProvider implements LLMProvider {
  readonly kind = 'mock' as const;

  async checkAvailability(): Promise<ProviderAvailability> {
    return { available: true };
  }

  async init(onProgress?: (progress: InitProgress) => void, signal?: AbortSignal): Promise<void> {
    onProgress?.({ progress: 1, text: 'Движок «Муляж» готов (локально, без сети)' });
    await sleepWithAbort(40, signal);
  }

  async generateInitial(seedText: string, signal?: AbortSignal): Promise<GenerateInitialResult> {
    await sleepWithAbort(260, signal);
    const face = buildVariantPool('init', seedText, null)[0];
    const score = computeLocalScore(seedText, [face], 0);
    const tokens = Math.max(1, Math.round((seedText.length + face.length) / 3.6));
    return {
      face,
      axes: INITIAL_AXES.map((a) => ({ ...a })),
      score,
      tokens,
    };
  }

  async generateNextFace(
    params: GenerateNextFaceParams,
    signal?: AbortSignal
  ): Promise<GenerateNextFaceResult> {
    await sleepWithAbort(240, signal);
    const activePoles = simplifyPolePath(params.poleHistory);
    const latestPole = activePoles[activePoles.length - 1] ?? null;
    const tone = latestPole ? classifyPole(latestPole) : 'init';
    const pool = buildVariantPool(tone, params.seedText, latestPole);
    const face = pickUnused(pool, params.existingFaces);
    const score = computeLocalScore(
      params.seedText,
      [...params.existingFaces, face],
      params.stepIndex,
      params.currentScore
    );
    const tokens = Math.max(
      1,
      Math.round((params.seedText.length + params.existingFaces.join(' ').length + face.length) / 3.6)
    );
    return { face, score, tokens };
  }

  async shiftAxis(params: ShiftAxisParams, signal?: AbortSignal): Promise<ShiftAxisResult> {
    await sleepWithAbort(320, signal);
    const tone = classifyPole(params.chosenPole);
    const face = buildVariantPool(tone, params.seedText, params.chosenPole)[0];
    const nextAxes = pickNextAxes(params.stepIndex, params.chosenAxis);
    const score = computeLocalScore(
      params.seedText,
      [face],
      params.stepIndex + 1,
      params.currentScore
    );
    const tokens = Math.max(
      1,
      Math.round((params.seedText.length + params.currentText.length + face.length) / 3.6)
    );
    return { face, nextAxes, score, tokens };
  }

  dispose(): void {
    // Nothing to release for mock provider
  }
}
