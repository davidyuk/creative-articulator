import { useEffect, useState } from 'react';
import { MESSAGES } from '../core/i18n';
import type {
  AppSettings,
  InitProgress,
  Locale,
  ProviderAvailability,
  ProviderKind,
  WebLLMModelOption,
} from '../core/types';
import {
  checkChromeAIAvailability,
  type ChromeAIRawStatus,
  getChromeAIStatus,
} from '../providers/chrome-ai';
import { OpenAICompatibleProvider } from '../providers/openai';
import { checkWebGPUAvailability } from '../providers/webgpu';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  localReady: boolean;
  localLoading: boolean;
  localProgress: InitProgress | null;
  localError: string | null;
  onClose: () => void;
  onChangeSettings: (next: AppSettings) => void;
  onRequestLocaleChange: (nextLocale: Locale) => void;
  onLoadLocal: () => void;
  onCancelLocal: () => void;
}

const PROVIDER_ORDER: ProviderKind[] = ['webllm', 'chrome-ai', 'openai', 'mock'];

export function SettingsModal({
  open,
  settings,
  localReady,
  localLoading,
  localProgress,
  localError,
  onClose,
  onChangeSettings,
  onRequestLocaleChange,
  onLoadLocal,
  onCancelLocal,
}: SettingsModalProps) {
  const t = MESSAGES[settings.locale];
  const [models, setModels] = useState<WebLLMModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [gpuStatus, setGpuStatus] = useState<ProviderAvailability | null>(null);
  const [chromeStatus, setChromeStatus] = useState<ProviderAvailability | null>(null);
  const [chromeRawStatus, setChromeRawStatus] = useState<ChromeAIRawStatus | null>(null);
  const [checkingApi, setCheckingApi] = useState(false);
  const [apiStatus, setApiStatus] = useState<ProviderAvailability | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void checkWebGPUAvailability(settings.locale).then((res) => {
      if (!cancelled) setGpuStatus(res);
    });
    void Promise.all([
      checkChromeAIAvailability(settings.locale),
      getChromeAIStatus(),
    ]).then(([avail, raw]) => {
      if (!cancelled) {
        setChromeStatus(avail);
        setChromeRawStatus(raw);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, settings.locale]);

  useEffect(() => {
    if (!open || settings.provider !== 'webllm' || models.length > 0) return;
    let cancelled = false;
    setModelsLoading(true);
    void import('../providers/webllm')
      .then((mod) => {
        if (!cancelled) setModels(mod.listWebLLMModels());
      })
      .finally(() => {
        if (!cancelled) setModelsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, settings.provider, models.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeModelId = settings.webllm.modelId || models[0]?.id || '';

  const setProvider = (provider: ProviderKind) => {
    setApiStatus(null);
    onChangeSettings({ ...settings, provider });
  };

  const handleCheckOpenAI = async () => {
    setCheckingApi(true);
    setApiStatus(null);
    const probe = new OpenAICompatibleProvider(settings.openai, settings.locale);
    try {
      const result = await probe.checkAvailability();
      setApiStatus(result);
    } finally {
      setCheckingApi(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.settingsHeading}
    >
      <div
        className="w-full max-w-[520px] rounded-2xl border border-white/[0.12] bg-[#14161b] shadow-[0_32px_90px_rgba(0,0,0,0.7)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="text-sm font-medium tracking-wide text-[#efede7]">{t.settingsHeading}</h2>
            <p className="text-[11px] text-[#7c7970] mt-0.5">{t.settingsSubline}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeSettings}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] text-[#9c9990] transition-colors hover:bg-white/[0.06] hover:text-[#efede7] cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-6 flex flex-col gap-5 max-h-[80vh] overflow-y-auto">
          {/* Language selector */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] uppercase tracking-[0.14em] text-[#8c8980]">
              {t.languageLabel}
            </span>
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0e1014] p-0.5">
              {(['ru', 'en'] as const).map((lang) => {
                const selected = settings.locale === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => onRequestLocaleChange(lang)}
                    className={`rounded-md px-3 py-1 text-[11px] font-medium uppercase tracking-wider transition-colors cursor-pointer ${
                      selected
                        ? 'bg-white/[0.12] text-[#efede7]'
                        : 'text-[#8c8980] hover:text-[#dcd9d0]'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Provider selector */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-[#0e1014] p-1 border border-white/[0.06]">
            {PROVIDER_ORDER.map((id) => {
              const selected = settings.provider === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProvider(id)}
                  className={`rounded-lg px-2 py-2 text-center transition-all cursor-pointer ${
                    selected
                      ? 'bg-white/[0.1] text-[#efede7] shadow-sm'
                      : 'text-[#8c8980] hover:text-[#d6d3ca]'
                  }`}
                >
                  <div className="text-[11px] sm:text-xs font-medium whitespace-nowrap">
                    {t.providerTabs[id].label}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Chrome Built-in AI (Gemini Nano) Panel */}
          {settings.provider === 'chrome-ai' && (
            <div className="flex flex-col gap-4">
              {chromeStatus && !chromeStatus.available ? (
                <div className="rounded-xl border border-[#d6c39c]/25 bg-[#d6c39c]/[0.06] p-4 flex flex-col gap-2.5">
                  <div className="text-xs font-medium text-[#edd9b0]">{chromeStatus.reason}</div>
                  {chromeStatus.hint ? (
                    <p className="text-[11px] leading-relaxed text-[#b9b2a1]">{chromeStatus.hint}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setProvider('webllm')}
                      className="rounded-full border border-white/[0.18] px-3.5 py-1.5 text-[11px] text-[#e5e2d9] cursor-pointer hover:bg-white/[0.06]"
                    >
                      WebLLM
                    </button>
                    <button
                      type="button"
                      onClick={() => setProvider('openai')}
                      className="rounded-full border border-white/[0.18] px-3.5 py-1.5 text-[11px] text-[#e5e2d9] cursor-pointer hover:bg-white/[0.06]"
                    >
                      OpenAI API
                    </button>
                    <button
                      type="button"
                      onClick={() => setProvider('mock')}
                      className="rounded-full bg-[#efede7] px-3.5 py-1.5 text-[11px] font-medium text-[#0c0d10] cursor-pointer hover:bg-white"
                    >
                      {t.providerTabs.mock.label}
                    </button>
                  </div>
                </div>
              ) : null}

              <p className="text-[11px] leading-relaxed text-[#7c7970]">{t.nanoHint}</p>

              {chromeStatus?.available && chromeStatus.reason ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#0e1014] px-3 py-2 text-[11px] text-[#b9b6ad]">
                  {chromeStatus.reason}
                </div>
              ) : null}

              {localProgress && localLoading ? (
                <div className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[#0e1014] p-3">
                  <div className="flex items-center justify-between text-[11px] text-[#b9b6ad]">
                    <span className="truncate pr-2">{localProgress.text || t.checking}</span>
                    <span className="font-numeric text-[#d6c39c]">
                      {Math.round(localProgress.progress * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#d6c39c] transition-all duration-200"
                      style={{ width: `${Math.round(localProgress.progress * 100)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {localError ? (
                <div className="rounded-lg border border-red-400/25 bg-red-500/[0.08] px-3 py-2 text-[11px] text-red-200">
                  {localError}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-[#8c8980]">
                  {localReady
                    ? t.nanoReady
                    : chromeRawStatus === 'available'
                      ? t.nanoInstalled
                      : chromeRawStatus === 'downloadable'
                        ? t.nanoDownloadable
                        : chromeRawStatus === 'downloading'
                          ? t.nanoDownloading
                          : t.nanoStatusPrefix + (chromeRawStatus ?? t.nanoChecking)}
                </span>
                <div className="flex items-center gap-2">
                  {localLoading ? (
                    <button
                      type="button"
                      onClick={onCancelLocal}
                      className="rounded-full border border-white/[0.18] px-4 py-1.5 text-xs text-[#e5e2d9] hover:bg-white/[0.07] cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={chromeStatus !== null && !chromeStatus.available}
                      onClick={onLoadLocal}
                      className="rounded-full bg-[#efede7] px-4 py-1.5 text-xs font-medium text-[#0c0d10] hover:bg-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {localReady
                        ? t.nanoReloadBtn
                        : chromeRawStatus === 'downloadable'
                          ? t.nanoDownloadBtn
                          : t.nanoPrepareBtn}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* WebLLM Panel */}
          {settings.provider === 'webllm' && (
            <div className="flex flex-col gap-4">
              {gpuStatus && !gpuStatus.available ? (
                <div className="rounded-xl border border-[#d6c39c]/25 bg-[#d6c39c]/[0.06] p-4 flex flex-col gap-2.5">
                  <div className="text-xs font-medium text-[#edd9b0]">{gpuStatus.reason}</div>
                  {gpuStatus.hint ? (
                    <p className="text-[11px] leading-relaxed text-[#b9b2a1]">{gpuStatus.hint}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setProvider('mock')}
                      className="rounded-full bg-[#efede7] px-3.5 py-1.5 text-[11px] font-medium text-[#0c0d10] cursor-pointer hover:bg-white"
                    >
                      {t.enableMock}
                    </button>
                    <button
                      type="button"
                      onClick={() => setProvider('openai')}
                      className="rounded-full border border-white/[0.18] px-3.5 py-1.5 text-[11px] text-[#e5e2d9] cursor-pointer hover:bg-white/[0.06]"
                    >
                      OpenAI API
                    </button>
                  </div>
                </div>
              ) : null}

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] uppercase tracking-[0.16em] text-[#8c8980]">
                  {t.webllmModelLabel}
                </span>
                <select
                  value={activeModelId}
                  disabled={localLoading || modelsLoading}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      webllm: { modelId: e.target.value },
                    })
                  }
                  className="rounded-lg border border-white/[0.12] bg-[#0e1014] px-3 py-2 text-xs text-[#efede7] focus:border-[#d6c39c]/50 focus:outline-none disabled:opacity-50"
                >
                  {modelsLoading && models.length === 0 ? (
                    <option value="">{t.webllmLoadingList}</option>
                  ) : null}
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.sizeTag}
                      {m.vramMB ? `, ~${Math.round(m.vramMB)} MB VRAM` : ''})
                    </option>
                  ))}
                </select>
              </label>

              <p className="text-[11px] leading-relaxed text-[#7c7970]">{t.webllmHint}</p>

              {localProgress && localLoading ? (
                <div className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-[#0e1014] p-3">
                  <div className="flex items-center justify-between text-[11px] text-[#b9b6ad]">
                    <span className="truncate pr-2">{localProgress.text || t.checking}</span>
                    <span className="font-numeric text-[#d6c39c]">
                      {Math.round(localProgress.progress * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#d6c39c] transition-all duration-200"
                      style={{ width: `${Math.round(localProgress.progress * 100)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {localError ? (
                <div className="rounded-lg border border-red-400/25 bg-red-500/[0.08] px-3 py-2 text-[11px] text-red-200">
                  {localError}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-[#8c8980]">
                  {localReady ? t.webllmLoaded : t.webllmNotLoaded}
                </span>
                <div className="flex items-center gap-2">
                  {localLoading ? (
                    <button
                      type="button"
                      onClick={onCancelLocal}
                      className="rounded-full border border-white/[0.18] px-4 py-1.5 text-xs text-[#e5e2d9] hover:bg-white/[0.07] cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={gpuStatus !== null && !gpuStatus.available}
                      onClick={onLoadLocal}
                      className="rounded-full bg-[#efede7] px-4 py-1.5 text-xs font-medium text-[#0c0d10] hover:bg-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {localReady ? t.webllmReload : t.webllmLoad}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* OpenAI-compatible Panel */}
          {settings.provider === 'openai' && (
            <div className="flex flex-col gap-3.5">
              {import.meta.env.DEV ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d6c39c]/25 bg-[#d6c39c]/[0.06] px-3.5 py-2.5">
                  <span className="text-[11px] text-[#e6d5b2]">{t.openaiDevProxyHint}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setApiStatus(null);
                      onChangeSettings({
                        ...settings,
                        openai: {
                          baseUrl: `${window.location.origin}/__dev/agy/v1`,
                          apiKey: '',
                          model: 'gemini-helium-low',
                        },
                      });
                    }}
                    className="rounded-full border border-[#d6c39c]/40 bg-[#d6c39c]/[0.14] px-3 py-1 text-[11px] font-medium text-[#f7e9c7] hover:bg-[#d6c39c]/[0.24] cursor-pointer"
                  >
                    {t.openaiDevProxyButton}
                  </button>
                </div>
              ) : null}

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] uppercase tracking-[0.16em] text-[#8c8980]">
                  {t.openaiBaseUrl}
                </span>
                <input
                  type="url"
                  value={settings.openai.baseUrl}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      openai: { ...settings.openai, baseUrl: e.target.value },
                    })
                  }
                  placeholder="http://localhost:11434/v1"
                  className="rounded-lg border border-white/[0.12] bg-[#0e1014] px-3 py-2 text-xs text-[#efede7] placeholder:text-[#57554f] focus:border-[#d6c39c]/50 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] uppercase tracking-[0.16em] text-[#8c8980]">
                  {t.openaiModel}
                </span>
                <input
                  type="text"
                  value={settings.openai.model}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      openai: { ...settings.openai, model: e.target.value },
                    })
                  }
                  placeholder="qwen2.5:3b"
                  className="rounded-lg border border-white/[0.12] bg-[#0e1014] px-3 py-2 text-xs text-[#efede7] placeholder:text-[#57554f] focus:border-[#d6c39c]/50 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] uppercase tracking-[0.16em] text-[#8c8980]">
                  {t.openaiApiKey}
                </span>
                <input
                  type="password"
                  value={settings.openai.apiKey}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      openai: { ...settings.openai, apiKey: e.target.value },
                    })
                  }
                  placeholder="sk-..."
                  autoComplete="off"
                  className="rounded-lg border border-white/[0.12] bg-[#0e1014] px-3 py-2 text-xs text-[#efede7] placeholder:text-[#57554f] focus:border-[#d6c39c]/50 focus:outline-none"
                />
                <span className="text-[10px] text-[#7c7970]">{t.openaiKeyWarning}</span>
              </label>

              {apiStatus ? (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                    apiStatus.available
                      ? 'border-emerald-400/25 bg-emerald-500/[0.08] text-emerald-200'
                      : 'border-amber-400/25 bg-amber-500/[0.08] text-amber-100'
                  }`}
                >
                  {apiStatus.available ? (
                    t.openaiOk
                  ) : (
                    <>
                      <div>{apiStatus.reason}</div>
                      {apiStatus.hint ? <div className="mt-1 opacity-80">{apiStatus.hint}</div> : null}
                    </>
                  )}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-[#68665f]">
                  Fallback: <code>json_schema</code> → <code>json_object</code> → plain
                </span>
                <button
                  type="button"
                  disabled={checkingApi}
                  onClick={handleCheckOpenAI}
                  className="rounded-full border border-white/[0.18] bg-white/[0.04] px-4 py-1.5 text-xs text-[#efede7] transition-colors hover:bg-white/[0.08] disabled:opacity-45 cursor-pointer"
                >
                  {checkingApi ? t.openaiChecking : t.openaiCheck}
                </button>
              </div>
            </div>
          )}

          {/* Mock / Dummy Panel */}
          {settings.provider === 'mock' && (
            <div className="rounded-xl border border-white/[0.08] bg-[#0e1014] p-4 flex flex-col gap-2">
              <div className="text-xs font-medium text-[#efede7]">{t.mockActiveTitle}</div>
              <p className="text-[11px] leading-relaxed text-[#8c8980]">{t.mockActiveBody}</p>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-white/[0.08] px-6 py-3.5 bg-[#101216]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#efede7] px-5 py-1.5 text-xs font-medium text-[#0c0d10] hover:bg-white cursor-pointer"
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
}
