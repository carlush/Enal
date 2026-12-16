import React, { useEffect, useMemo, useState } from 'react';
import {
  Blocks,
  CheckCircle2,
  Database,
  Power,
  Search,
  Trash2,
  X
} from 'lucide-react';
import type { PluginCapability, RegisteredPlugin } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useToast } from '../../context/ToastContext';

type PluginCategoryFilter = 'all' | 'metadata' | 'audio-stream' | 'dsp' | 'integration';

const FILTER_CHIPS: Array<{ id: PluginCategoryFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'metadata', label: 'Метаданные' },
  { id: 'audio-stream', label: 'Аудио' },
  { id: 'dsp', label: 'Эффекты' },
  { id: 'integration', label: 'Интеграции' }
];

const CAPABILITY_LABELS: Record<PluginCapability, string> = {
  metadata: 'Метаданные',
  'audio-stream': 'Аудио',
  dsp: 'Эффекты',
  integration: 'Интеграции',
  lyrics: 'Тексты'
};

export const PluginsView: React.FC = () => {
  const { registry, streamResolver } = getEnalRuntime();
  const { pushToast } = useToast();

  const [plugins, setPlugins] = useState<RegisteredPlugin[]>(() => registry.getAllPlugins());
  const [cacheStats, setCacheStats] = useState(() => streamResolver.getCacheStats());
  const [filterQuery, setFilterQuery] = useState<string>('');
  const [category, setCategory] = useState<PluginCategoryFilter>('all');

  useEffect(() => {
    const unsub = registry.subscribe(() => {
      setPlugins(registry.getAllPlugins());
    });
    return unsub;
  }, [registry]);

  const filteredPlugins = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return plugins.filter((entry) => {
      if (category !== 'all' && !entry.manifest.capabilities.includes(category)) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        entry.manifest.name,
        entry.manifest.description,
        entry.manifest.author,
        entry.manifest.id
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [category, filterQuery, plugins]);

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
      title: 'Кэш соответствий потоков очищен'
    });
  };

  return (
    <div className="p-6 pb-10 space-y-6 max-w-5xl">
      {/* Шапка + встроенный поиск по плагинам */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10e8a0]/10 border border-[#10e8a0]/25 text-[#10e8a0] text-xs font-semibold">
            <Blocks className="w-3.5 h-3.5" />
            Реестр модулей · PluginRegistry
          </div>
          <h1 className="mt-3 text-2xl font-bold text-white">Плагины и провайдеры</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Источники каталога и аудиопотоков (YouTube Music Innertube 1:1, Custom Hi-Fi), DSP-эффекты и системные интеграции.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Поиск по названию, автору, ID..."
            aria-label="Поиск плагинов"
            className="w-full h-10 pl-10 pr-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.09] focus:bg-[#181824] border border-white/[0.08] focus:border-[#10e8a0]/45 text-xs text-white placeholder:text-zinc-500 outline-none transition-all"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery('')}
              aria-label="Сбросить фильтр плагинов"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Чипы-фильтры по типу плагина */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_CHIPS.map((chip) => {
          const active = category === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setCategory(chip.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#10e8a0] text-zinc-950'
                  : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* Список плагинов */}
      <section className="space-y-3">
        {filteredPlugins.length === 0 ? (
          <div className="py-14 text-center rounded-2xl bg-white/[0.02] border border-dashed border-white/[0.08]">
            <Blocks className="w-10 h-10 text-zinc-600 mx-auto mb-2.5" />
            <div className="text-sm font-semibold text-zinc-200">Плагины не найдены</div>
            <p className="text-xs text-zinc-500 mt-1">
              По запросу {filterQuery ? `«${filterQuery}»` : 'выбранного фильтра'} нет активных модулей.
            </p>
            {(filterQuery || category !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setFilterQuery('');
                  setCategory('all');
                }}
                className="mt-4 px-4 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white cursor-pointer"
              >
                Сбросить фильтры
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-3">
            {filteredPlugins.map((entry) => (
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

                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {entry.manifest.description}
                  </p>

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
                        {CAPABILITY_LABELS[cap] ?? cap}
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
        )}
      </section>

      {/* Кэш URL/соответствий */}
      <section className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#06b6d4]/15 border border-[#06b6d4]/25 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-[#06b6d4]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Кэш соответствий потоков</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Кэш в памяти и localStorage для мгновенного повторного включения треков.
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
    </div>
  );
};
