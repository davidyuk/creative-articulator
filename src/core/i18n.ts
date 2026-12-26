import type { Locale, ProviderKind } from './types';

/**
 * Detects initial interface & prompt language from the browser locale.
 * Russian browser locales default to `'ru'`; all others default to `'en'`.
 */
export function detectBrowserLocale(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
    ? navigator.languages
    : [navigator.language];

  for (const tag of candidates) {
    if (typeof tag === 'string' && tag.trim().toLowerCase().startsWith('ru')) {
      return 'ru';
    }
    if (typeof tag === 'string' && tag.trim().length > 0) {
      return 'en';
    }
  }
  return 'en';
}

export interface Messages {
  appTitle: string;
  pageTitle: string;
  homeTooltip: string;
  history: string;
  historyTitle: string;
  settingsTitle: string;
  latencyTooltip: string;
  tokensTooltip: string;
  providerBadges: Record<ProviderKind, string>;

  // Seed input
  seedLabel: string;
  seedPlaceholder: string;
  seedHint: string;
  startButton: string;
  polishingButton: string;
  cancel: string;
  statusMockActive: string;
  statusNanoActive: string;

  // Local engine notices
  localUnavailableFallbackTitle: string;
  localUnavailableFallbackHint: string;
  enableMock: string;
  tryMock: string;
  configureApi: string;
  localLoadingDefault: string;
  webllmReadyHint: string;
  nanoReadyHint: string;
  loadButton: string;
  prepareButton: string;

  // Cube & stage
  prevFace: string;
  nextFace: string;
  generateNextFace: string;
  faceLabel: (n: number) => string;
  cubeFacesAria: string;
  newFacePreview: string;
  raysAria: string;
  axesAria: string;
  returnTooltip: (hint?: string) => string;
  exploredTooltip: string;

  // Controls
  back: string;
  toManitou: string;
  toManitouDone: string;
  reset: string;

  // Notices & errors
  copiedAndManitou: string;
  manitouNoClipboard: string;
  alreadyInManitou: string;
  alreadyInManitouNoClipboard: string;
  rawCopied: string;
  copyFailed: string;
  showRawResponse: string;
  hideRawResponse: string;
  copyRawResponse: string;
  emptyResponse: string;
  dismissError: string;
  loadedWebllmNotice: string;
  loadedNanoNotice: string;

  // History drawer
  historyHeading: string;
  historyAria: string;
  closeHistory: string;
  historySubline: (count: number) => string;
  historyEmpty: string;
  startBadge: string;

  // Settings modal
  settingsHeading: string;
  settingsSubline: string;
  closeSettings: string;
  done: string;
  languageLabel: string;
  confirmLocaleReset: (nextLocale: Locale) => string;
  providerTabs: Record<ProviderKind, { label: string; subtitle: string }>;
  mockActiveTitle: string;
  mockActiveBody: string;
  openaiBaseUrl: string;
  openaiModel: string;
  openaiApiKey: string;
  openaiKeyWarning: string;
  openaiCheck: string;
  openaiChecking: string;
  openaiOk: string;
  openaiDevProxyHint: string;
  openaiDevProxyButton: string;
  webllmModelLabel: string;
  webllmLoadingList: string;
  webllmHint: string;
  webllmLoaded: string;
  webllmNotLoaded: string;
  webllmReload: string;
  webllmLoad: string;
  nanoHint: string;
  nanoReady: string;
  nanoInstalled: string;
  nanoDownloadable: string;
  nanoDownloading: string;
  nanoStatusPrefix: string;
  nanoChecking: string;
  nanoDownloadBtn: string;
  nanoPrepareBtn: string;
  nanoReloadBtn: string;
  checking: string;

  // Provider messages
  mockReadyProgress: string;
  nanoReadyProgress: string;
  nanoInitProgress: string;
  webllmInitProgress: string;
  nanoUnavailableMsg: string;
  nanoUnavailableHint: string;
  nanoUnsupportedMsg: string;
  nanoUnsupportedHint: string;
  nanoDownloadableHint: string;
  nanoDownloadingHint: string;
  webgpuUnavailableMsg: string;
  webgpuUnavailableHint: string;
  webgpuNoAdapterMsg: string;
  webgpuNoAdapterHint: string;
  webgpuErrorMsg: string;
  webgpuErrorHint: string;
  corsLocalHint: string;
  errNoBaseUrl: string;
  errNoModel: string;
  errShift: string;
  errVariant: string;
  errLoadModel: string;

  // Provider runtime & progress messages
  operationCancelled: string;
  downloadCancelled: string;
  nanoApiMissing: string;
  nanoUnavailableRuntime: string;
  nanoDownloadingChrome: string;
  nanoInitSession: string;
  nanoDownloadProgress: (pct: number) => string;
  nanoSessionCreateFailed: string;
  nanoEmptyResponse: string;
  nanoParseFailed: string;
  webllmNoModels: string;
  webllmUnavailableFallback: string;
  webllmReadyModel: (modelId: string) => string;
  webllmLoadedModel: (modelId: string) => string;
  webllmReadyProgress: string;
  webllmNotLoadedErr: string;
  webllmEmptyResponse: string;
  webllmParseFailed: string;
  webllmDeviceLostErr: string;
  openaiConnected: (model: string) => string;
  openaiServerHttp: (status: number, snippet: string) => string;
  openaiCorsHintShort: string;
  openaiNetworkError: (baseUrl: string) => string;
  openaiUnknownNetworkError: string;
  openaiEmptyResponse: string;
  openaiNoResponse: string;
  openaiParseFailed: string;

  // Parser messages
  parseNoJson: string;
  parseInvalidJson: string;
  parseNoFace: string;
  parseFacesArrayFallback: string;
  parseRepeatedFace: string;
  parseAxesToppedUp: (count: number) => string;
  parseInvalidInitStruct: string;
  parseInvalidVariantStruct: string;
  parseInvalidShiftStruct: string;
}

export const MESSAGES: Record<Locale, Messages> = {
  ru: {
    appTitle: 'Креативный доводчик',
    pageTitle: 'Креативный доводчик',
    homeTooltip: 'На начало',
    history: 'История',
    historyTitle: 'История состояний',
    settingsTitle: 'Настройки движка',
    latencyTooltip: 'Время последней генерации (мс)',
    tokensTooltip: 'Токенов в последнем запросе',
    providerBadges: {
      webllm: 'WebLLM',
      'chrome-ai': 'Nano',
      openai: 'API',
      mock: 'Муляж',
    },
    seedLabel: 'Зародыш мысли',
    seedPlaceholder: 'короткий набросок — от пары слов до двух предложений...',
    seedHint: 'Enter или Ctrl/⌘+Enter',
    startButton: 'Начать',
    polishingButton: 'Огранка…',
    cancel: 'Отменить',
    statusMockActive: 'Активен режим «Муляж» — мгновенные трансформации без сети и GPU.',
    statusNanoActive: 'Активен Gemini Nano (встроенный Chrome AI).',
    localUnavailableFallbackTitle: 'Локальный движок недоступен',
    localUnavailableFallbackHint: 'Вы можете сразу включить «Муляж» или подключить другой движок в настройках.',
    enableMock: 'Включить Муляж',
    tryMock: 'Попробовать Муляж',
    configureApi: 'Настроить API',
    localLoadingDefault: 'Загрузка локальной модели…',
    webllmReadyHint: 'Режим WebLLM: модель загрузится в кэш браузера при старте или заранее.',
    nanoReadyHint: 'Режим Gemini Nano: встроенная модель Chrome подготовится при старте или заранее.',
    loadButton: 'Загрузить',
    prepareButton: 'Подготовить',
    prevFace: 'Предыдущая грань',
    nextFace: 'Следующая грань',
    generateNextFace: 'Сгенерировать следующую грань',
    faceLabel: (n) => `Грань ${n}`,
    cubeFacesAria: 'Грани абзац-кубика',
    newFacePreview: 'Новая грань…',
    raysAria: 'Лучи смысловых осей',
    axesAria: 'Смысловые оси',
    returnTooltip: (hint) => `Вернуться ${hint ?? 'в предыдущее состояние'}`,
    exploredTooltip: 'Открыть уже сгенерированное состояние',
    back: 'Назад',
    toManitou: 'В маниту',
    toManitouDone: 'В маниту ✓',
    reset: 'Сброс',
    copiedAndManitou: 'Скопировано в буфер и отправлено в маниту.',
    manitouNoClipboard: 'Начислено в маниту (буфер недоступен).',
    alreadyInManitou: 'Скопировано в буфер (уже в маниту).',
    alreadyInManitouNoClipboard: 'Эта фраза уже в маниту.',
    rawCopied: 'Сырой ответ скопирован.',
    copyFailed: 'Не удалось скопировать.',
    showRawResponse: 'Показать ответ',
    hideRawResponse: 'Скрыть ответ',
    copyRawResponse: 'Копировать ответ',
    emptyResponse: '(пустой ответ)',
    dismissError: 'Скрыть ошибку',
    loadedWebllmNotice: 'Локальная модель загружена.',
    loadedNanoNotice: 'Gemini Nano готов к работе.',
    historyHeading: 'История состояний',
    historyAria: 'История переходов',
    closeHistory: 'Закрыть историю',
    historySubline: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      const word =
        mod10 === 1 && mod100 !== 11
          ? 'точка'
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? 'точки'
            : 'точек';
      return `${count} ${word} · клик возвращает без повторной генерации`;
    },
    historyEmpty: 'История появится после запуска зародыша.',
    startBadge: 'Старт',
    settingsHeading: 'Настройки движка',
    settingsSubline: 'Переключение работает мгновенно без перезагрузки',
    closeSettings: 'Закрыть настройки',
    done: 'Готово',
    languageLabel: 'Язык интерфейса и генерации',
    confirmLocaleReset: () =>
      'Переключение языка сбросит текущую историю и вернёт к началу. Продолжить?',
    providerTabs: {
      webllm: { label: 'WebLLM', subtitle: 'Локально в WebGPU' },
      'chrome-ai': { label: 'Gemini Nano', subtitle: 'Встроенный Chrome AI' },
      openai: { label: 'OpenAI API', subtitle: 'Ollama / llama-server / облако' },
      mock: { label: 'Муляж', subtitle: 'Мгновенная отладка UX' },
    },
    mockActiveTitle: 'Режим «Муляж» активен',
    mockActiveBody:
      'Мгновенные локальные трансформации на русском языке с несколькими шагами глубины, разными синтаксическими углами и сменой смысловых осей — без GPU, сети и API-ключей.',
    openaiBaseUrl: 'Base URL',
    openaiModel: 'Модель',
    openaiApiKey: 'API Key (опционально для локальных серверов)',
    openaiKeyWarning:
      'Ключ хранится только локально в localStorage вашего браузера и никуда кроме указанного Base URL не отправляется.',
    openaiCheck: 'Проверить',
    openaiChecking: 'Проверка…',
    openaiOk: 'Соединение установлено — эндпоинт доступен.',
    openaiDevProxyHint: 'Dev-режим: доступен локальный прокси к agy',
    openaiDevProxyButton: 'Подставить agy',
    webllmModelLabel: 'Модель (prebuiltAppConfig, q4f16_1)',
    webllmLoadingList: 'Загрузка списка моделей…',
    webllmHint:
      'Инференс идёт строго в Web Worker (context_window_size: 2048, max_tokens: 900, temperature: 0.8). Веса скачиваются один раз в кэш браузера.',
    webllmLoaded: 'Модель загружена в память',
    webllmNotLoaded: 'Модель ещё не загружена',
    webllmReload: 'Перезагрузить',
    webllmLoad: 'Загрузить модель',
    nanoHint:
      'Встроенный Prompt API (LanguageModel) с локальной моделью Gemini Nano внутри Chrome. Использует responseConstraint для JSON Schema и клонирование системной сессии между шагами.',
    nanoReady: 'Сессия Gemini Nano готова',
    nanoInstalled: 'Модель установлена в Chrome',
    nanoDownloadable: 'Требуется загрузка в Chrome',
    nanoDownloading: 'Идёт загрузка в Chrome…',
    nanoStatusPrefix: 'Статус: ',
    nanoChecking: 'проверка…',
    nanoDownloadBtn: 'Скачать в Chrome',
    nanoPrepareBtn: 'Подготовить',
    nanoReloadBtn: 'Перезагрузить',
    checking: 'Загрузка…',
    mockReadyProgress: 'Движок «Муляж» готов (локально, без сети)',
    nanoReadyProgress: 'Gemini Nano готов',
    nanoInitProgress: 'Инициализация Gemini Nano…',
    webllmInitProgress: 'Инициализация Web Worker…',
    nanoUnavailableMsg: 'Gemini Nano недоступен на этом устройстве или не хватает свободного места (~22 ГБ).',
    nanoUnavailableHint: 'Проверьте chrome://on-device-internals либо переключитесь на WebLLM, OpenAI API или Муляж.',
    nanoUnsupportedMsg: 'Встроенный Chrome Prompt API (LanguageModel) не обнаружен в этом браузере.',
    nanoUnsupportedHint: 'Нужен десктопный Chrome 148+ с включённым on-device AI. Можно использовать WebLLM, OpenAI API или Муляж.',
    nanoDownloadableHint: 'Модель Gemini Nano готова к загрузке (~4 ГБ весов, Chrome требует ~22 ГБ свободно на диске).',
    nanoDownloadingHint: 'Chrome уже скачивает Gemini Nano…',
    webgpuUnavailableMsg: 'В этом браузере недоступен WebGPU.',
    webgpuUnavailableHint: 'Включите «Муляж» для быстрой проверки UX или подключите OpenAI-compatible (Ollama / llama-server / облако).',
    webgpuNoAdapterMsg: 'Не найден совместимый WebGPU-адаптер.',
    webgpuNoAdapterHint: 'Попробуйте современный Chrome/Edge с аппаратным ускорением, либо переключитесь на Муляж / OpenAI-compatible.',
    webgpuErrorMsg: 'Ошибка инициализации WebGPU.',
    webgpuErrorHint: 'Переключитесь на Муляж или OpenAI-compatible.',
    corsLocalHint:
      'Не удалось подключиться к локальному серверу (возможна блокировка CORS). Для Ollama запустите с OLLAMA_ORIGINS=* ; для llama-server включите CORS.',
    errNoBaseUrl: 'Не указан baseUrl.',
    errNoModel: 'Не указано имя модели.',
    errShift: 'Ошибка сдвига по оси',
    errVariant: 'Ошибка генерации новой грани',
    errLoadModel: 'Не удалось загрузить модель',
    operationCancelled: 'Операция отменена',
    downloadCancelled: 'Загрузка отменена',
    nanoApiMissing: 'В этом браузере недоступен встроенный API LanguageModel (Gemini Nano).',
    nanoUnavailableRuntime:
      'Gemini Nano недоступен на этом устройстве (проверьте требования и chrome://on-device-internals).',
    nanoDownloadingChrome: 'Загрузка Gemini Nano в Chrome…',
    nanoInitSession: 'Инициализация сессии Gemini Nano…',
    nanoDownloadProgress: (pct) => `Загрузка Gemini Nano… ${pct}%`,
    nanoSessionCreateFailed: 'Не удалось создать сессию Gemini Nano.',
    nanoEmptyResponse: 'Пустой ответ от Gemini Nano',
    nanoParseFailed: 'Не удалось разобрать ответ Gemini Nano',
    webllmNoModels: 'В prebuiltAppConfig не найдено подходящих моделей WebLLM.',
    webllmUnavailableFallback: 'WebGPU недоступен',
    webllmReadyModel: (modelId) => `Модель готова: ${modelId}`,
    webllmLoadedModel: (modelId) => `Модель загружена: ${modelId}`,
    webllmReadyProgress: 'Модель WebLLM готова',
    webllmNotLoadedErr: 'Локальная модель WebLLM ещё не загружена.',
    webllmEmptyResponse: 'Пустой ответ от WebLLM',
    webllmParseFailed: 'Не удалось разобрать ответ WebLLM',
    webllmDeviceLostErr:
      'WebGPU-устройство было потеряно (ограничение памяти или GPU в этом браузере). Попробуйте модель поменьше (например, Qwen2.5-0.5B), откройте в Chrome/Edge либо переключитесь на Муляж / API.',
    openaiConnected: (model) => `Подключено к ${model}`,
    openaiServerHttp: (status, snippet) => `Сервер ответил HTTP ${status}${snippet ? `: ${snippet}` : ''}`,
    openaiCorsHintShort: 'Ollama: OLLAMA_ORIGINS=* ollama serve · llama-server: проверьте CORS',
    openaiNetworkError: (baseUrl) =>
      `Сетевая ошибка при обращении к ${baseUrl}. Проверьте URL и настройки CORS на сервере.`,
    openaiUnknownNetworkError: 'Неизвестная ошибка сети',
    openaiEmptyResponse: 'Пустой ответ модели',
    openaiNoResponse: 'Не удалось получить ответ от OpenAI-compatible сервера',
    openaiParseFailed: 'Не удалось распарсить ответ модели',
    parseNoJson: 'В ответе модели не найден JSON-объект',
    parseInvalidJson: 'Не удалось разобрать JSON из ответа модели',
    parseNoFace: 'Модель не вернула непустую грань в поле face/faces',
    parseFacesArrayFallback: 'Модель прислала массив faces — взята новая грань.',
    parseRepeatedFace: 'Модель повторила существующую формулировку.',
    parseAxesToppedUp: (count) => `Модель вернула ${count} осей — добрано из базового пула.`,
    parseInvalidInitStruct: 'Неверная структура JSON в ответе init',
    parseInvalidVariantStruct: 'Неверная структура JSON в ответе variant',
    parseInvalidShiftStruct: 'Неверная структура JSON в ответе shift',
  },
  en: {
    appTitle: 'Creative Articulator',
    pageTitle: 'Creative Articulator',
    homeTooltip: 'Back to start',
    history: 'History',
    historyTitle: 'State history',
    settingsTitle: 'Engine settings',
    latencyTooltip: 'Last generation time (ms)',
    tokensTooltip: 'Tokens in last request',
    providerBadges: {
      webllm: 'WebLLM',
      'chrome-ai': 'Nano',
      openai: 'API',
      mock: 'Dummy',
    },
    seedLabel: 'Seed thought',
    seedPlaceholder: 'a rough draft — from a couple of words to two sentences...',
    seedHint: 'Enter or Ctrl/⌘+Enter',
    startButton: 'Start',
    polishingButton: 'Polishing…',
    cancel: 'Cancel',
    statusMockActive: 'Dummy mode active — instant local transformations, no network or GPU.',
    statusNanoActive: 'Gemini Nano (built-in Chrome AI) active.',
    localUnavailableFallbackTitle: 'Local engine unavailable',
    localUnavailableFallbackHint: 'Switch to Dummy mode right away or configure another engine in settings.',
    enableMock: 'Enable Dummy',
    tryMock: 'Try Dummy',
    configureApi: 'Configure API',
    localLoadingDefault: 'Loading local model…',
    webllmReadyHint: 'WebLLM mode: model weights download to browser cache on start or ahead of time.',
    nanoReadyHint: 'Gemini Nano mode: Chrome built-in model prepares on start or ahead of time.',
    loadButton: 'Load',
    prepareButton: 'Prepare',
    prevFace: 'Previous face',
    nextFace: 'Next face',
    generateNextFace: 'Generate next face',
    faceLabel: (n) => `Face ${n}`,
    cubeFacesAria: 'Cube faces',
    newFacePreview: 'New face…',
    raysAria: 'Semantic axis rays',
    axesAria: 'Semantic axes',
    returnTooltip: (hint) => `Return ${hint ?? 'to previous state'}`,
    exploredTooltip: 'Open already generated state',
    back: 'Back',
    toManitou: 'To Manitou',
    toManitouDone: 'To Manitou ✓',
    reset: 'Reset',
    copiedAndManitou: 'Copied to clipboard and sent to Manitou.',
    manitouNoClipboard: 'Credited to Manitou (clipboard unavailable).',
    alreadyInManitou: 'Copied to clipboard (already in Manitou).',
    alreadyInManitouNoClipboard: 'This phrase is already in Manitou.',
    rawCopied: 'Raw response copied.',
    copyFailed: 'Copy failed.',
    showRawResponse: 'Show response',
    hideRawResponse: 'Hide response',
    copyRawResponse: 'Copy response',
    emptyResponse: '(empty response)',
    dismissError: 'Dismiss error',
    loadedWebllmNotice: 'Local model loaded.',
    loadedNanoNotice: 'Gemini Nano is ready.',
    historyHeading: 'State history',
    historyAria: 'Transition history',
    closeHistory: 'Close history',
    historySubline: (count) =>
      `${count} ${count === 1 ? 'state' : 'states'} · click jumps back without regenerating`,
    historyEmpty: 'History will appear after you start with a seed thought.',
    startBadge: 'Start',
    settingsHeading: 'Engine settings',
    settingsSubline: 'Switch providers live without reloading',
    closeSettings: 'Close settings',
    done: 'Done',
    languageLabel: 'Interface & generation language',
    confirmLocaleReset: () =>
      'Switching the language will reset the current history and return to the start. Continue?',
    providerTabs: {
      webllm: { label: 'WebLLM', subtitle: 'Local via WebGPU' },
      'chrome-ai': { label: 'Gemini Nano', subtitle: 'Built-in Chrome AI' },
      openai: { label: 'OpenAI API', subtitle: 'Ollama / llama-server / cloud' },
      mock: { label: 'Dummy', subtitle: 'Instant UX debugging' },
    },
    mockActiveTitle: 'Dummy mode active',
    mockActiveBody:
      'Instant local English transformations across multiple depth steps, distinct syntactic angles, and shifting axes — no GPU, network, or API keys required.',
    openaiBaseUrl: 'Base URL',
    openaiModel: 'Model',
    openaiApiKey: 'API Key (optional for local servers)',
    openaiKeyWarning:
      'Stored only in your browser localStorage and sent solely to the configured Base URL.',
    openaiCheck: 'Test',
    openaiChecking: 'Testing…',
    openaiOk: 'Connected — endpoint is reachable.',
    openaiDevProxyHint: 'Dev mode: local agy proxy is available',
    openaiDevProxyButton: 'Use agy',
    webllmModelLabel: 'Model (prebuiltAppConfig, q4f16_1)',
    webllmLoadingList: 'Loading model list…',
    webllmHint:
      'Runs strictly in a Web Worker (context_window_size: 2048, max_tokens: 900, temperature: 0.8). Weights download once to browser cache.',
    webllmLoaded: 'Model loaded in memory',
    webllmNotLoaded: 'Model not loaded yet',
    webllmReload: 'Reload',
    webllmLoad: 'Load model',
    nanoHint:
      'Built-in Prompt API (LanguageModel) using on-device Gemini Nano inside Chrome. Uses responseConstraint for JSON Schema and clones the system session between steps.',
    nanoReady: 'Gemini Nano session ready',
    nanoInstalled: 'Model installed in Chrome',
    nanoDownloadable: 'Download required in Chrome',
    nanoDownloading: 'Downloading in Chrome…',
    nanoStatusPrefix: 'Status: ',
    nanoChecking: 'checking…',
    nanoDownloadBtn: 'Download in Chrome',
    nanoPrepareBtn: 'Prepare',
    nanoReloadBtn: 'Reload',
    checking: 'Loading…',
    mockReadyProgress: 'Dummy engine ready (local, offline)',
    nanoReadyProgress: 'Gemini Nano ready',
    nanoInitProgress: 'Initializing Gemini Nano…',
    webllmInitProgress: 'Initializing Web Worker…',
    nanoUnavailableMsg: 'Gemini Nano is unavailable on this device or lacks free disk space (~22 GB).',
    nanoUnavailableHint: 'Check chrome://on-device-internals or switch to WebLLM, OpenAI API, or Dummy.',
    nanoUnsupportedMsg: 'Chrome Prompt API (LanguageModel) was not found in this browser.',
    nanoUnsupportedHint: 'Requires desktop Chrome 148+ with on-device AI enabled. Try WebLLM, OpenAI API, or Dummy.',
    nanoDownloadableHint: 'Gemini Nano is ready to download (~4 GB weights; Chrome requires ~22 GB free disk space).',
    nanoDownloadingHint: 'Chrome is currently downloading Gemini Nano…',
    webgpuUnavailableMsg: 'WebGPU is not available in this browser.',
    webgpuUnavailableHint: 'Enable Dummy mode for a quick UX try or connect an OpenAI-compatible endpoint (Ollama / llama-server / cloud).',
    webgpuNoAdapterMsg: 'No compatible WebGPU adapter found.',
    webgpuNoAdapterHint: 'Try modern Chrome/Edge with hardware acceleration, or switch to Dummy / OpenAI-compatible.',
    webgpuErrorMsg: 'Failed to initialize WebGPU.',
    webgpuErrorHint: 'Switch to Dummy or OpenAI-compatible.',
    corsLocalHint:
      'Could not reach local server (likely blocked by CORS). For Ollama run with OLLAMA_ORIGINS=* ; for llama-server enable CORS.',
    errNoBaseUrl: 'Base URL is required.',
    errNoModel: 'Model name is required.',
    errShift: 'Axis shift failed',
    errVariant: 'Failed to generate next face',
    errLoadModel: 'Failed to load model',
    operationCancelled: 'Operation cancelled',
    downloadCancelled: 'Download cancelled',
    nanoApiMissing: 'Built-in LanguageModel API (Gemini Nano) is not available in this browser.',
    nanoUnavailableRuntime:
      'Gemini Nano is unavailable on this device (check requirements and chrome://on-device-internals).',
    nanoDownloadingChrome: 'Downloading Gemini Nano in Chrome…',
    nanoInitSession: 'Initializing Gemini Nano session…',
    nanoDownloadProgress: (pct) => `Downloading Gemini Nano… ${pct}%`,
    nanoSessionCreateFailed: 'Failed to create Gemini Nano session.',
    nanoEmptyResponse: 'Empty response from Gemini Nano',
    nanoParseFailed: 'Failed to parse Gemini Nano response',
    webllmNoModels: 'No suitable WebLLM models found in prebuiltAppConfig.',
    webllmUnavailableFallback: 'WebGPU is unavailable',
    webllmReadyModel: (modelId) => `Model ready: ${modelId}`,
    webllmLoadedModel: (modelId) => `Model loaded: ${modelId}`,
    webllmReadyProgress: 'WebLLM model ready',
    webllmNotLoadedErr: 'Local WebLLM model is not loaded yet.',
    webllmEmptyResponse: 'Empty response from WebLLM',
    webllmParseFailed: 'Failed to parse WebLLM response',
    webllmDeviceLostErr:
      'WebGPU device was lost (memory or GPU constraint in this browser). Try a smaller model (e.g. Qwen2.5-0.5B), switch to Chrome/Edge, or use Dummy / API mode.',
    openaiConnected: (model) => `Connected to ${model}`,
    openaiServerHttp: (status, snippet) => `Server responded HTTP ${status}${snippet ? `: ${snippet}` : ''}`,
    openaiCorsHintShort: 'Ollama: OLLAMA_ORIGINS=* ollama serve · llama-server: check CORS settings',
    openaiNetworkError: (baseUrl) =>
      `Network error reaching ${baseUrl}. Check the URL and server CORS settings.`,
    openaiUnknownNetworkError: 'Unknown network error',
    openaiEmptyResponse: 'Empty model response',
    openaiNoResponse: 'Failed to get a response from the OpenAI-compatible server',
    openaiParseFailed: 'Failed to parse model response',
    parseNoJson: 'No JSON object found in model response',
    parseInvalidJson: 'Failed to parse JSON from model response',
    parseNoFace: 'Model did not return a non-empty face in face/faces',
    parseFacesArrayFallback: 'Model returned a faces array — picked a new face.',
    parseRepeatedFace: 'Model repeated an existing phrasing.',
    parseAxesToppedUp: (count) => `Model returned ${count} axes — topped up from fallback pool.`,
    parseInvalidInitStruct: 'Invalid JSON structure in init response',
    parseInvalidVariantStruct: 'Invalid JSON structure in variant response',
    parseInvalidShiftStruct: 'Invalid JSON structure in shift response',
  },
};

export const EXAMPLE_SEEDS_BY_LOCALE: Record<Locale, string[]> = {
  ru: [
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
  ],
  en: [
    'tired of pretending everything is under control',
    'money does not make you free it just makes things quieter',
    'we do not love people we love who we seem to be around them',
    'everything that matters happens when you stop waiting for it',
    'i do not want to be right i just want it to let go',
    'sometimes leaving is easier than explaining why you stayed',
    'people do not miss the past they miss being young inside it',
    'the louder someone talks about freedom the tighter the room gets',
    'we are not afraid of being alone we fear what silence makes obvious',
    'the most expensive habit is acting like it does not hurt',
    'you cannot save someone who got comfortable drowning',
    'promises come easiest when you do not plan to stay',
    'growing up is stopping the wait for someone to apologize',
    'we spend half our lives proving we do not care',
    'honesty is a luxury everyone praises and rarely tolerates',
    'fond memories are often just bad ones badly remembered',
    'if you have to keep reminding someone you exist they already moved on',
    'every truth sounds like an insult the first time you hear it',
    'we rarely lack time we lack the nerve to drop dead weight',
    'the silence after an argument says more than the argument',
    'we forgive not because it stopped hurting but because remembering is exhausting',
    'getting it wrong is fine getting used to it and calling it fate is scary',
    'sometimes the best support is keeping your advice to yourself',
    'the harder you try to be liked the less of you remains',
    'freedom starts the moment you stop asking permission',
    'not everyone standing next to you is on your side',
    'the most honest conversation happens alone right before sleep',
    'people rarely change they just get better at hiding it',
    'we keep confusing habit with attachment',
    'the less you explain the harder you are to argue with',
    'kindness without boundaries quickly turns into convenience for others',
    'half of what we call laziness is exhaustion from someone else’s goals',
    'truth in someone else’s eyes always looks too sharp',
    'the hardest part is letting go of who you were beside them',
    'if you have to earn love it stopped being love',
    'real peace is needing to prove nothing to anyone',
    'we forget the exact words and remember how quiet the room turned',
    'everyone carries one thought they refuse to phrase even to themselves',
    'so much energy goes into looking normal',
    'happy people rarely lecture others on how to live',
    'the fastest way to lose yourself is trying to please everyone',
    'sometimes a step back is the only move forward',
    'waiting quietly eats today alive',
    'nobody hates change they just hate going first',
    'the strongest attachments grow from unfinished conversations',
    'you do not need to be unbreakable just stop cracking over small things',
    'sometimes silence is the only way not to lie',
    'the problem is not that nobody understands it is that we stay quiet',
    'candor scares people who negotiate through hints',
    'what drains you most is not the work it is keeping the smile on',
    'we keep trying to be rescued by people barely staying afloat',
    'if a decision feels effortless you missed something expensive',
    'adult conversations are mostly about things nobody wants to say',
    'even a graceful lie eventually smells like fear',
    'everything you postpone keeps stealing energy in the background',
    'people forgive bluntness far faster than indifference',
    'we do not fear the ending we fear the blank space right after',
    'the hardest stretch is after the old died and before the new begins',
  ],
};
