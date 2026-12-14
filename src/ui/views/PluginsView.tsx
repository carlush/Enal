import React, { useEffect, useState } from 'react';
import { Blocks, CheckCircle2, Cpu, Database, Layers, Power, Trash2 } from 'lucide-react';
import type { RegisteredPlugin } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useToast } from '../context/ToastContext';

export const PluginsView: React.FC = () => {
  const { registry, streamResolver } = getEnalRuntime();
  const { pushToast } = useToast();

  const [plugins, setPlugins] = useState<RegisteredPlugin[]>(() => registry.getAllPlugins());
  const [cacheStats, setCacheStats] = useState(() => streamResolver.getCacheStats());

  useEffect(() => {
    const unsub = registry.subscribe(() => {
      setPlugins(registry.getAllPlugins());
    });
    return unsub;
  }, [registry]);

  const handleTogglePlugin = (plugin: RegisteredPlugin) => {
    registry.setEnabled(plugin.manifest.id, !plugin.enabled);
    pushToast({
      type: !plugin.enabled ? 'success' : 'info',
      title: `${plugin.manifest.name} ${!plugin.enabled ? 'включён' : 'отключён'}`
    });
  };

  const handleClearCache = () => {
    streamResolver.clearCache();
    setCacheStats(streamResolver.getCacheStats());
    pushToast({
      type: 'success',
      title: 'Кэш аудиопотоков очищен',
      message: 'Следующее воспроизведение заново подберёт свежие URL.'
    });
  };

  return (
    <div className="p-6 pb-10 space-y-8 max-w-5xl">
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10e8a0]/10 border border-[#10e8a0]/25 text-[#10e8a0] text-xs font-semibold">
          <Blocks className="w-3.5 h-3.5" />
          Модульное ядро Enal · PluginRegistry
        </div>
        <h1 className="mt-3 text-2xl font-bold text-white">Плагины и провайдеры</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Активные источники метаданных и аудиопотоков. Архитектура подготовлена для подключения сторонних плагинов, Android-моста и DSP-эффектов без переписывания ядра.
        </p>
      </div>

      {/* Список зарегистрированных провайдеров */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
          Установленные провайдеры ({plugins.length})
        </h2>

        <div className="grid gap-3">
          {plugins.map((entry) => (
            <div
              key={entry.manifest.id}
              className="p-5 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-white">{entry.manifest.name}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.08] text-zinc-300 font-mono">
                    v{entry.manifest.version}
                  </span>
                  {entry.manifest.builtin && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/25 font-semibold">
                      Встроенный
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                      entry.enabled
                        ? 'bg-[#10e8a0]/15 text-[#10e8a0]'
                        : 'bg-zinc-700/60 text-zinc-400'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {entry.enabled ? 'Активен' : 'Отключён'}
                  </span>
                </div>

                <p className="text-xs text-zinc-300 leading-relaxed">{entry.manifest.description}</p>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 pt-1">
                  <code className="text-zinc-400 bg-black/30 px-2 py-0.5 rounded">
                    {entry.manifest.id}
                  </code>
                  <span>•</span>
                  <span>Автор: {entry.manifest.author}</span>
                  <span>•</span>
                  <span>Платформы: {entry.manifest.platforms.join(', ')}</span>
                  {entry.manifest.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300 font-medium"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleTogglePlugin(entry)}
                className={`shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  entry.enabled
                    ? 'bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200'
                    : 'bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {entry.enabled ? 'Отключить' : 'Включить'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Кэш аудиопотоков */}
      <section className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#06b6d4]/15 border border-[#06b6d4]/25 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-[#06b6d4]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Кэш соответствий Deezer → YouTube Music</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Сохранённые URL и ID потоков в памяти и localStorage для мгновенного повторного включения.
            </p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-zinc-300 tabular-nums">
              <span>В памяти: {cacheStats.memoryEntries}</span>
              <span>В localStorage: {cacheStats.persistedEntries}</span>
              <span className="text-[#10e8a0]">Попадания: {cacheStats.hits}</span>
              <span>Запросы: {cacheStats.misses}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClearCache}
          className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-rose-500/20 text-zinc-200 hover:text-rose-300 text-xs font-semibold transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Очистить кэш
        </button>
      </section>

      {/* Задел на будущие плагины */}
      <section className="grid sm:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-white/[0.02] border border-dashed border-white/[0.08]">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
            <Cpu className="w-4 h-4 text-[#10e8a0]" />
            DSP-процессоры и эквалайзер (v0.3.0)
          </div>
          <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
            Интерфейс <code className="text-zinc-300">DspPlugin</code> уже заложен в{' '}
            <code className="text-zinc-300">src/core/providers.ts</code> — параметрический эквалайзер и нормализация громкости подключаются к графу аудио без переписывания ядра.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white/[0.02] border border-dashed border-white/[0.08]">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
            <Layers className="w-4 h-4 text-[#06b6d4]" />
            Кроссплатформенный мост Android (v0.5.0+)
          </div>
          <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
            Весь сетевой и системный слой изолирован в{' '}
            <code className="text-zinc-300">PlatformBridge</code>, что позволяет перенести код ядра, провайдеров и UI на Android без переписывания бизнес-логики.
          </p>
        </div>
      </section>
    </div>
  );
};
