import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Radio, Search, X } from 'lucide-react';
import { useNavigation } from '../context/NavigationContext';
import { useSettings } from '../context/SettingsContext';

export const TopBar: React.FC = () => {
  const {
    route,
    searchQuery,
    setSearchQuery,
    navigate,
    goBack,
    goForward,
    canGoBack,
    canGoForward
  } = useNavigation();

  const { engineStatus } = useSettings();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
        e.preventDefault();
        inputRef.current?.focus();
        navigate({ view: 'search' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (route.view !== 'search') {
      navigate({ view: 'search' });
    }
  };

  return (
    <header
      data-testid="topbar"
      className="h-16 shrink-0 px-6 flex items-center justify-between gap-4 border-b border-white/[0.05] bg-[#0d0d14]/90 backdrop-blur-md z-20"
    >
      <div className="flex items-center gap-3 flex-1 min-w-0 max-w-2xl">
        {/* Навигация Вперёд / Назад */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={goBack}
            disabled={!canGoBack}
            aria-label="Назад"
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              canGoBack
                ? 'bg-white/[0.08] text-white hover:bg-white/[0.15] cursor-pointer'
                : 'bg-white/[0.03] text-zinc-600 cursor-not-allowed'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goForward}
            disabled={!canGoForward}
            aria-label="Вперёд"
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              canGoForward
                ? 'bg-white/[0.08] text-white hover:bg-white/[0.15] cursor-pointer'
                : 'bg-white/[0.03] text-zinc-600 cursor-not-allowed'
            }`}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Единая верхняя строка живого поиска */}
        <div className="relative flex-1 min-w-0 max-w-md">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onFocus={() => {
              if (route.view !== 'search') {
                navigate({ view: 'search' });
              }
            }}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Поиск треков, артистов и альбомов..."
            className="w-full h-9 pl-10 pr-16 rounded-full bg-white/[0.07] hover:bg-white/[0.1] focus:bg-[#1a1a26] border border-transparent focus:border-[#10e8a0]/45 text-sm text-white placeholder:text-zinc-500 outline-none transition-all"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Очистить поиск"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="hidden sm:inline-block absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500 border border-white/10 rounded px-1.5 py-0.5 pointer-events-none">
              Ctrl+K
            </span>
          )}
        </div>
      </div>

      {/* Индикатор правого верхнего угла (всегда остаётся в шапке поверх области контента) */}
      <div data-testid="topbar-status" className="shrink-0 flex items-center gap-2">
        {engineStatus.downloading ? (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#10e8a0]/15 border border-[#10e8a0]/30 text-[11px] text-[#10e8a0] font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{engineStatus.statusText ?? 'Подготовка аудиодвижка...'}</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => navigate({ view: 'plugins' })}
            title="Открыть реестр провайдеров и плагинов"
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.07] text-[11px] text-zinc-300 transition-colors cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5 text-[#10e8a0]" />
            <span className="whitespace-nowrap">Deezer · yt-dlp</span>
          </button>
        )}
      </div>
    </header>
  );
};
