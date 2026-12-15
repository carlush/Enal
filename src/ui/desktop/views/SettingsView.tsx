import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  HardDrive,
  KeyRound,
  Loader2,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Volume2,
  Wifi
} from 'lucide-react';
import {
  getPlatformBridge,
  type AppSettings,
  type AudioQualityMode,
  type BrowserCookieSource,
  type DiagnosticsReport,
  type DspPresetId,
  type HiFiConnectionTestReport,
  type ProxyMode
} from '@core';
import { useSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { formatBytes } from '../../utils/format';

const PROXY_MODES: Array<{ mode: ProxyMode; label: string; hint: string }> = [
  { mode: 'system', label: 'Системный прокси Windows', hint: 'Автоматически (без TUN)' },
  { mode: 'direct', label: 'Без прокси', hint: 'Прямое подключение' },
  { mode: 'custom', label: 'Свой прокси', hint: 'http:// или socks5://' }
];

const COOKIE_OPTIONS: Array<{ id: BrowserCookieSource; label: string }> = [
  { id: 'off', label: 'Выкл (по умолчанию)' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'edge', label: 'Edge' }
];

const DSP_PRESETS: Array<{ id: DspPresetId; label: string; hint: string }> = [
  { id: 'direct', label: 'Прямой тракт / Выкл', hint: 'Без обработки' },
  { id: 'hifi', label: 'Чёткий Hi-Fi', hint: 'Воздух и детальность' },
  { id: 'bass', label: 'Бас', hint: 'Глубокий низ' },
  { id: 'vocal', label: 'Вокал', hint: 'Акцент на голос' }
];

export const SettingsView: React.FC = () => {
  const {
    settings,
    secretStatus,
    engineStatus,
    loading,
    saveSettings,
    saveSecret,
    clearSecret,
    testHiFiConnections,
    updateAudioEngine,
    clearAudioCache
  } = useSettings();
  const { pushToast } = useToast();

  const [draft, setDraft] = useState<AppSettings>(settings);
  const [arlInput, setArlInput] = useState('');
  const [hifiTokenInput, setHifiTokenInput] = useState('');
  const [savingSecretKey, setSavingSecretKey] = useState<string | null>(null);
  const [testingHifi, setTestingHifi] = useState(false);
  const [hifiTestReport, setHifiTestReport] = useState<HiFiConnectionTestReport | null>(null);
  const [saving, setSaving] = useState(false);
  const [updatingEngine, setUpdatingEngine] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSettings(draft);
      pushToast({
        type: 'success',
        title: 'Настройки сохранены',
        message: 'Параметры сети, движка и звука применены.'
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Ошибка сохранения настроек',
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateEngine = async () => {
    setUpdatingEngine(true);
    try {
      const next = await updateAudioEngine();
      pushToast({
        type: 'success',
        title: 'Аудиодвижок yt-dlp обновлён',
        message: next.version ? `Версия: ${next.version}` : undefined
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Не удалось обновить yt-dlp',
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setUpdatingEngine(false);
    }
  };

  const handleClearCache = async () => {
    await clearAudioCache();
    pushToast({
      type: 'success',
      title: 'Кэш аудио очищен',
      message: 'Освобождено место в userData/audio-cache.'
    });
  };

  const handleSaveArl = async () => {
    if (!arlInput.trim()) return;
    setSavingSecretKey('deezerArl');
    try {
      await saveSecret('deezerArl', arlInput);
      setArlInput('');
      pushToast({
        type: 'success',
        title: 'Deezer ARL сохранён',
        message: 'Токен зашифрован через Electron safeStorage (DPAPI).'
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Ошибка сохранения Deezer ARL',
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setSavingSecretKey(null);
    }
  };

  const handleClearArl = async () => {
    setSavingSecretKey('deezerArl');
    try {
      await clearSecret('deezerArl');
      setArlInput('');
      pushToast({ type: 'info', title: 'Deezer ARL удалён из хранилища' });
    } finally {
      setSavingSecretKey(null);
    }
  };

  const handleSaveHifiToken = async () => {
    if (!hifiTokenInput.trim()) return;
    setSavingSecretKey('hifiApiToken');
    try {
      await saveSecret('hifiApiToken', hifiTokenInput);
      setHifiTokenInput('');
      pushToast({
        type: 'success',
        title: 'Токен Hi-Fi API сохранён',
        message: 'Токен зашифрован в userData/secrets.enc.'
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Ошибка сохранения токена',
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setSavingSecretKey(null);
    }
  };

  const handleClearHifiToken = async () => {
    setSavingSecretKey('hifiApiToken');
    try {
      await clearSecret('hifiApiToken');
      setHifiTokenInput('');
      pushToast({ type: 'info', title: 'Токен Custom Hi-Fi API удалён' });
    } finally {
      setSavingSecretKey(null);
    }
  };

  const handleTestHiFi = async () => {
    setTestingHifi(true);
    try {
      const report = await testHiFiConnections({
        ...(arlInput.trim() ? { deezerArl: arlInput.trim() } : {}),
        hifiApiUrl: draft.hifiApiUrl,
        ...(hifiTokenInput.trim() ? { hifiApiToken: hifiTokenInput.trim() } : {})
      });
      if (report) setHifiTestReport(report);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Ошибка проверки Hi-Fi источников',
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setTestingHifi(false);
    }
  };

  const handleRunDiagnostics = async () => {
    const bridge = getPlatformBridge();
    if (!bridge.runDiagnostics) return;
    setDiagLoading(true);
    try {
      const report = await bridge.runDiagnostics();
      setDiagnostics(report);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Сбой диагностики',
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setDiagLoading(false);
    }
  };

  const handleCopyLog = async () => {
    const lines = diagnostics
      ? [
          `Enal v${diagnostics.appVersion} | yt-dlp: ${diagnostics.engineVersion ?? 'n/a'} | proxy: ${diagnostics.proxyMode}`,
          `Deezer: ${diagnostics.deezer.statusText} (${diagnostics.deezer.latencyMs}ms)`,
          `YouTube: ${diagnostics.youtube.statusText} (${diagnostics.youtube.latencyMs}ms) ${diagnostics.youtube.detail ?? ''}`,
          `SoundCloud: ${diagnostics.soundcloud.statusText} (${diagnostics.soundcloud.latencyMs}ms) ${diagnostics.soundcloud.detail ?? ''}`,
          '--- Logs ---',
          ...diagnostics.logs
        ]
      : [
          `Enal v0.1.3 | yt-dlp: ${engineStatus.version ?? 'n/a'} | proxy: ${settings.proxy.mode}`,
          `Audio Cache: ${formatBytes(engineStatus.cacheSizeBytes)} (${engineStatus.cacheFilesCount} files)`
        ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      pushToast({ type: 'success', title: 'Лог скопирован в буфер обмена' });
    } catch {
      pushToast({ type: 'info', title: 'Не удалось скопировать в буфер' });
    }
  };

  return (
    <div className="p-6 pb-10 space-y-6 max-w-4xl">
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10e8a0]/10 border border-[#10e8a0]/25 text-[#10e8a0] text-xs font-semibold">
          <Settings className="w-3.5 h-3.5" />
          Параметры Enal
        </div>
        <h1 className="mt-3 text-2xl font-bold text-white">Настройки</h1>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Блок 1: Сеть и аудиодвижок */}
        <section className="p-5 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-[#10e8a0]" />
              <h2 className="text-base font-bold text-white">Сеть и аудиодвижок (yt-dlp)</h2>
            </div>
            <span className="text-[11px] text-zinc-400 font-mono">
              {engineStatus.installed
                ? `yt-dlp ${engineStatus.version ?? 'готов'}`
                : 'yt-dlp будет загружен при первом запуске'}
            </span>
          </div>

          {loading ? (
            <div className="h-24 rounded-xl bg-white/[0.04] animate-pulse" />
          ) : (
            <>
              <div>
                <div className="text-xs font-medium text-zinc-300 mb-2">Режим прокси</div>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  {PROXY_MODES.map((item) => {
                    const selected = draft.proxy.mode === item.mode;
                    return (
                      <button
                        key={item.mode}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            proxy: { ...prev.proxy, mode: item.mode }
                          }))
                        }
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#10e8a0]/10 border-[#10e8a0]/50 text-white'
                            : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/[0.07] text-zinc-300'
                        }`}
                      >
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{item.hint}</div>
                      </button>
                    );
                  })}
                </div>

                {draft.proxy.mode === 'custom' && (
                  <input
                    type="text"
                    value={draft.proxy.customUrl}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        proxy: { ...prev.proxy, customUrl: e.target.value }
                      }))
                    }
                    placeholder="http://127.0.0.1:7890 или socks5://127.0.0.1:1080"
                    className="mt-3 w-full h-9 px-3.5 rounded-xl bg-[#0b0b12] border border-white/[0.12] focus:border-[#10e8a0]/50 text-xs text-white font-mono outline-none"
                  />
                )}
              </div>

              {/* Cookies из браузера для YouTube */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <div>
                  <div className="text-xs font-medium text-zinc-200">
                    Cookies браузера для YouTube (`--cookies-from-browser`)
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    Опционально: помогает при проверках YouTube на VPN-адресах
                  </div>
                </div>
                <select
                  value={draft.browserCookies}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      browserCookies: e.target.value as BrowserCookieSource
                    }))
                  }
                  className="h-9 px-3 rounded-xl bg-[#0b0b12] border border-white/[0.12] text-xs text-zinc-100 outline-none cursor-pointer"
                >
                  {COOKIE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Управление бинарником и дисковым кэшем */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <HardDrive className="w-4 h-4 text-zinc-500" />
                  <span>
                    Дисковый кэш: {formatBytes(engineStatus.cacheSizeBytes)} (
                    {engineStatus.cacheFilesCount} треков · лимит 500 МБ)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={updatingEngine}
                    onClick={() => void handleUpdateEngine()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
                  >
                    {updatingEngine ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10e8a0]" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-[#10e8a0]" />
                    )}
                    Обновить аудиодвижок (yt-dlp)
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleClearCache()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-rose-500/20 text-xs font-medium text-zinc-200 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Очистить кэш аудио
                  </button>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Блок 2: Качество звука и Hi-Fi источники */}
        <section className="p-5 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <Volume2 className="w-4 h-4 text-[#10e8a0]" />
              <h2 className="text-base font-bold text-white">Качество звука и Hi-Fi источники</h2>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
              <ShieldCheck className="w-3.5 h-3.5 text-[#10e8a0]" />
              {secretStatus.encryptionAvailable ? 'DPAPI шифрование активно' : 'safeStorage недоступен'}
            </span>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            {(
              [
                {
                  id: 'lossless',
                  title: 'Lossless (FLAC)',
                  desc: 'FLAC через Deezer ARL / Custom Hi-Fi → фолбэк в Opus'
                },
                {
                  id: 'high',
                  title: 'Высокое (320 kbps)',
                  desc: 'MP3 320 / AAC через Hi-Fi → фолбэк в Opus'
                },
                {
                  id: 'standard',
                  title: 'Стандарт (Opus)',
                  desc: 'Сразу быстрый прямой YouTube InnerTube'
                }
              ] as Array<{ id: AudioQualityMode; title: string; desc: string }>
            ).map((q) => {
              const selected = draft.audioQuality === q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, audioQuality: q.id }))}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#10e8a0]/10 border-[#10e8a0]/50 text-white'
                      : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/[0.07] text-zinc-300'
                  }`}
                >
                  <div className="text-xs font-semibold">{q.title}</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">{q.desc}</div>
                </button>
              );
            })}
          </div>

          {/* Deezer Hi-Fi (ARL в DPAPI) */}
          <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enableDeezerHifi}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, enableDeezerHifi: e.target.checked }))
                  }
                  className="accent-[#10e8a0] rounded cursor-pointer"
                />
                Deezer Hi-Fi (FLAC / MP3 320 по trackId)
              </label>
              <span
                data-testid="deezer-arl-status"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  secretStatus.hasDeezerArl
                    ? 'bg-[#10e8a0]/15 text-[#10e8a0]'
                    : 'bg-white/[0.06] text-zinc-400'
                }`}
              >
                <KeyRound className="w-3 h-3" />
                {secretStatus.hasDeezerArl ? 'Сохранено в DPAPI' : 'Не задано'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={arlInput}
                onChange={(e) => setArlInput(e.target.value)}
                placeholder={
                  secretStatus.hasDeezerArl
                    ? 'Новый Deezer ARL (текущий зашифрован в DPAPI)'
                    : 'Вставьте cookie arl из Deezer'
                }
                aria-label="Deezer ARL"
                className="flex-1 min-w-[220px] h-9 px-3.5 rounded-xl bg-[#0b0b12] border border-white/[0.12] focus:border-[#10e8a0]/50 text-xs text-white font-mono outline-none"
              />
              <button
                type="button"
                disabled={!arlInput.trim() || savingSecretKey === 'deezerArl'}
                onClick={() => void handleSaveArl()}
                className="h-9 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer disabled:opacity-40"
              >
                Сохранить ARL
              </button>
              {secretStatus.hasDeezerArl && (
                <button
                  type="button"
                  disabled={savingSecretKey === 'deezerArl'}
                  onClick={() => void handleClearArl()}
                  className="h-9 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-300 cursor-pointer disabled:opacity-40"
                >
                  Очистить
                </button>
              )}
            </div>
          </div>

          {/* Custom Hi-Fi API */}
          <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enableCustomHifi}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, enableCustomHifi: e.target.checked }))
                  }
                  className="accent-[#10e8a0] rounded cursor-pointer"
                />
                Custom Hi-Fi API (поиск по ISRC / BTS-манифест)
              </label>
              <span
                data-testid="hifi-token-status"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  secretStatus.hasHifiApiToken
                    ? 'bg-[#10e8a0]/15 text-[#10e8a0]'
                    : 'bg-white/[0.06] text-zinc-400'
                }`}
              >
                <KeyRound className="w-3 h-3" />
                {secretStatus.hasHifiApiToken ? 'Токен в DPAPI' : 'Без токена'}
              </span>
            </div>

            <input
              type="url"
              value={draft.hifiApiUrl}
              onChange={(e) => setDraft((prev) => ({ ...prev, hifiApiUrl: e.target.value }))}
              placeholder="Базовый URL вашего инстанса (например, https://hifi.example.com)"
              aria-label="Custom Hi-Fi API URL"
              className="w-full h-9 px-3.5 rounded-xl bg-[#0b0b12] border border-white/[0.12] focus:border-[#10e8a0]/50 text-xs text-white font-mono outline-none"
            />

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={hifiTokenInput}
                onChange={(e) => setHifiTokenInput(e.target.value)}
                placeholder={
                  secretStatus.hasHifiApiToken
                    ? 'Новый Bearer-токен (текущий зашифрован в DPAPI)'
                    : 'Опциональный Bearer-токен для инстанса'
                }
                aria-label="Custom Hi-Fi Token"
                className="flex-1 min-w-[220px] h-9 px-3.5 rounded-xl bg-[#0b0b12] border border-white/[0.12] focus:border-[#10e8a0]/50 text-xs text-white font-mono outline-none"
              />
              <button
                type="button"
                disabled={!hifiTokenInput.trim() || savingSecretKey === 'hifiApiToken'}
                onClick={() => void handleSaveHifiToken()}
                className="h-9 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer disabled:opacity-40"
              >
                Сохранить токен
              </button>
              {secretStatus.hasHifiApiToken && (
                <button
                  type="button"
                  disabled={savingSecretKey === 'hifiApiToken'}
                  onClick={() => void handleClearHifiToken()}
                  className="h-9 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-300 cursor-pointer disabled:opacity-40"
                >
                  Очистить
                </button>
              )}
              <button
                type="button"
                disabled={testingHifi}
                onClick={() => void handleTestHiFi()}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {testingHifi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10e8a0]" />
                ) : (
                  <Wifi className="w-3.5 h-3.5 text-[#10e8a0]" />
                )}
                Проверить соединение
              </button>
            </div>

            {hifiTestReport && (
              <div className="grid sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                {[
                  { label: 'Deezer ARL', res: hifiTestReport.deezer },
                  { label: 'Custom Hi-Fi API', res: hifiTestReport.customHifi }
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`p-2.5 rounded-lg border ${
                      item.res.ok
                        ? 'bg-[#10e8a0]/[0.06] border-[#10e8a0]/25 text-zinc-200'
                        : 'bg-white/[0.03] border-white/[0.08] text-zinc-400'
                    }`}
                  >
                    <div className="font-semibold text-white flex justify-between gap-2">
                      <span>{item.label}</span>
                      <span className="font-mono text-[10px]">{item.res.latencyMs} мс</span>
                    </div>
                    <div className="mt-0.5">{item.res.statusText}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-300 mb-2">
              <Sliders className="w-3.5 h-3.5 text-[#10e8a0]" />
              Пресет Web Audio (DSP)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DSP_PRESETS.map((preset) => {
                const selected = draft.dspPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, dspPreset: preset.id }))}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#10e8a0]/10 border-[#10e8a0]/50 text-white'
                        : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/[0.07] text-zinc-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">{preset.label}</div>
                    <div className="text-[10px] text-zinc-500 mt-0.5">{preset.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={saving || loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Сохранить настройки
            </button>
          </div>
        </section>
      </form>

      {/* Блок 3: О приложении и компактная диагностика */}
      <section className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">О приложении и диагностика</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Enal v0.1.3 (`com.enal.music`) · Deezer Hi-Fi / Custom Hi-Fi / InnerTube / SoundCloud
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={diagLoading}
              onClick={() => void handleRunDiagnostics()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {diagLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10e8a0]" />
              ) : (
                <Activity className="w-3.5 h-3.5 text-[#10e8a0]" />
              )}
              Проверить связь
            </button>

            <button
              type="button"
              onClick={() => void handleCopyLog()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Скопировать лог
            </button>
          </div>
        </div>

        {diagnostics && (
          <div className="grid sm:grid-cols-3 gap-2.5 pt-1">
            {[
              { name: 'Deezer', item: diagnostics.deezer },
              { name: 'YouTube Music', item: diagnostics.youtube },
              { name: 'SoundCloud', item: diagnostics.soundcloud }
            ].map(({ name, item }) => (
              <div
                key={name}
                className={`p-3 rounded-xl border text-xs ${
                  item.ok
                    ? 'bg-[#10e8a0]/[0.06] border-[#10e8a0]/25'
                    : 'bg-amber-500/[0.06] border-amber-500/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white inline-flex items-center gap-1.5">
                    {item.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#10e8a0]" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    {name}
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400">{item.latencyMs} мс</span>
                </div>
                <div className="text-[11px] text-zinc-300 mt-1">{item.statusText}</div>
                {item.detail && (
                  <div className="text-[10px] text-zinc-500 mt-0.5 truncate" title={item.detail}>
                    {item.detail}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
