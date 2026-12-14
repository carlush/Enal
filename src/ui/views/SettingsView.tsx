import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Globe,
  Loader2,
  Save,
  Server,
  Settings,
  ShieldAlert,
  WifiOff
} from 'lucide-react';
import { getPlatformBridge, type ProxyMode, type ProxySettings, type ProxyTestResult } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useNavigation } from '../context/NavigationContext';
import { useToast } from '../context/ToastContext';

const PROXY_MODES: Array<{
  mode: ProxyMode;
  title: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    mode: 'system',
    title: 'Системный прокси Windows',
    description:
      'Использовать настройки сети и прокси Windows (по умолчанию, рекомендуется для VPN и системного проксирования).',
    icon: Globe
  },
  {
    mode: 'direct',
    title: 'Без прокси (напрямую)',
    description: 'Игнорировать системный прокси и подключаться напрямую к API и медиасерверам.',
    icon: WifiOff
  },
  {
    mode: 'custom',
    title: 'Свой прокси',
    description: 'Указать локальный или удалённый HTTP / SOCKS5 прокси-сервер вручную.',
    icon: Server
  }
];

export const SettingsView: React.FC = () => {
  const { pushToast } = useToast();
  const { navigate } = useNavigation();
  const { streamResolver } = getEnalRuntime();

  const [settings, setSettings] = useState<ProxySettings>({ mode: 'system', customUrl: '' });
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [testing, setTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<ProxyTestResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    const bridge = getPlatformBridge();
    if (!bridge.getProxySettings) {
      setLoading(false);
      return;
    }

    bridge
      .getProxySettings()
      .then((loaded) => {
        if (cancelled) return;
        setSettings(loaded);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const bridge = getPlatformBridge();
    if (!bridge.setProxySettings) {
      pushToast({
        type: 'warning',
        title: 'Доступно только в настольной версии Electron'
      });
      return;
    }

    setSaving(true);
    setTestResult(null);
    try {
      const saved = await bridge.setProxySettings(settings);
      setSettings(saved);
      // При смене прокси сбрасываем кэш потоков, чтобы старые IP-привязанные URL не давали 403
      streamResolver.clearCache();
      pushToast({
        type: 'success',
        title: 'Настройки сети применены',
        message: 'Кэш Innertube и сохранённые потоки обновлены под новый режим прокси.'
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Не удалось применить прокси',
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    const bridge = getPlatformBridge();
    if (!bridge.testYoutubeMusicConnection) return;

    setTesting(true);
    try {
      const result = await bridge.testYoutubeMusicConnection();
      setTestResult(result);
    } catch (err) {
      setTestResult({
        ok: false,
        latencyMs: 0,
        statusText: 'Сбой проверки подключения',
        detail: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="p-6 pb-10 space-y-8 max-w-4xl">
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10e8a0]/10 border border-[#10e8a0]/25 text-[#10e8a0] text-xs font-semibold">
          <Settings className="w-3.5 h-3.5" />
          Сеть и воспроизведение · Enal v0.1.1
        </div>
        <h1 className="mt-3 text-2xl font-bold text-white">Настройки</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Управление сетевым стеком Electron (`net.fetch`), параметрами прокси и диагностикой подключения.
        </p>
      </div>

      {/* Настройки прокси */}
      <form
        onSubmit={handleSave}
        className="p-6 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-5"
      >
        <div>
          <h2 className="text-base font-bold text-white">Прокси для запросов и потокового аудио</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Все запросы к Deezer, YouTube Music, `googlevideo.com` и SoundCloud проходят через Chromium `session.defaultSession`.
          </p>
        </div>

        {loading ? (
          <div className="h-32 rounded-xl bg-white/[0.04] animate-pulse" />
        ) : (
          <div className="grid gap-3">
            {PROXY_MODES.map((item) => {
              const Icon = item.icon;
              const selected = settings.mode === item.mode;
              return (
                <label
                  key={item.mode}
                  className={`flex items-start gap-3.5 p-4 rounded-xl border transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#10e8a0]/[0.08] border-[#10e8a0]/45'
                      : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.07]'
                  }`}
                >
                  <input
                    type="radio"
                    name="proxyMode"
                    value={item.mode}
                    checked={selected}
                    onChange={() => setSettings((prev) => ({ ...prev, mode: item.mode }))}
                    className="mt-1 accent-[#10e8a0]"
                  />
                  <div className="w-9 h-9 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0">
                    <Icon className={`w-4 h-4 ${selected ? 'text-[#10e8a0]' : 'text-zinc-400'}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white">{item.title}</div>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        )}

        {settings.mode === 'custom' && (
          <div className="pt-1">
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Адрес прокси-сервера
            </label>
            <input
              type="text"
              value={settings.customUrl}
              onChange={(e) => setSettings((prev) => ({ ...prev, customUrl: e.target.value }))}
              placeholder="http://127.0.0.1:7890 или socks5://127.0.0.1:1080"
              className="w-full h-10 px-3.5 rounded-xl bg-[#0b0b12] border border-white/[0.12] focus:border-[#10e8a0]/50 text-sm text-white placeholder:text-zinc-600 outline-none font-mono"
            />
            <p className="text-[11px] text-zinc-500 mt-1.5">
              Локальный прокси-буфер воспроизведения (`127.0.0.1`) автоматически исключается из внешнего проксирования.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving || loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Сохранить и применить
          </button>

          <button
            type="button"
            disabled={testing || saving}
            onClick={() => void handleTestConnection()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#10e8a0]" />
            ) : (
              <Activity className="w-4 h-4 text-[#10e8a0]" />
            )}
            Проверить подключение к YouTube Music
          </button>
        </div>

        {testResult && (
          <div
            className={`p-4 rounded-xl border flex items-start gap-3 ${
              testResult.ok
                ? 'bg-[#10e8a0]/[0.08] border-[#10e8a0]/35'
                : 'bg-amber-500/[0.08] border-amber-500/35'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-5 h-5 text-[#10e8a0] shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">{testResult.statusText}</span>
                {testResult.latencyMs > 0 && (
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-black/30 text-zinc-200 tabular-nums shrink-0">
                    {testResult.latencyMs} мс
                  </span>
                )}
              </div>
              {testResult.detail && (
                <p className="text-xs text-zinc-300 mt-1 break-words">{testResult.detail}</p>
              )}
            </div>
          </div>
        )}
      </form>

      {/* Информация о Waterfall-фолбэке */}
      <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-white">Резервный каскад аудио (Waterfall)</h3>
          <p className="text-xs text-zinc-400 mt-1">
            1. <span className="text-[#10e8a0] font-medium">YouTube Music InnerTube</span> → 2.{' '}
            <span className="text-orange-400 font-medium">SoundCloud Fallback</span>. При ошибке или блокировке YouTube плеер автоматически подхватит трек через SoundCloud.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate({ view: 'plugins' })}
          className="shrink-0 px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-xs font-semibold text-zinc-200 cursor-pointer"
        >
          Открыть плагины
        </button>
      </div>
    </div>
  );
};
