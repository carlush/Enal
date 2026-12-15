import React, { useEffect, useState } from 'react';
import {
  Blocks,
  Compass,
  Disc3,
  Heart,
  Home,
  Library,
  Music2,
  Settings
} from 'lucide-react';
import { getPlatformBridge } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useLibrary } from '../context/LibraryContext';
import { useNavigation } from '../context/NavigationContext';
import { EnalLogo } from '../shared/EnalLogo';

interface SidebarProps {
  onOpenDonations: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onOpenDonations }) => {
  const { route, navigate } = useNavigation();
  const { likedTracks, playlists } = useLibrary();
  const [appVersion, setAppVersion] = useState<string>('');
  const activePluginCount = getEnalRuntime()
    .registry.getAllPlugins()
    .filter((p) => p.enabled).length;

  useEffect(() => {
    let cancelled = false;
    getPlatformBridge()
      .getAppVersion()
      .then((ver) => {
        if (!cancelled && ver) {
          setAppVersion(ver.startsWith('v') ? ver : `v${ver}`);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const navItems = [
    {
      id: 'home' as const,
      label: 'Главная',
      icon: Home,
      active: route.view === 'home',
      onClick: () => navigate({ view: 'home' })
    },
    {
      id: 'browse' as const,
      label: 'Обзор',
      icon: Compass,
      active: route.view === 'browse',
      onClick: () => navigate({ view: 'browse' })
    },
    {
      id: 'library' as const,
      label: 'Медиатека',
      icon: Library,
      active: route.view === 'library',
      badge: likedTracks.length > 0 ? likedTracks.length : undefined,
      onClick: () => navigate({ view: 'library' })
    },
    {
      id: 'plugins' as const,
      label: 'Плагины',
      icon: Blocks,
      active: route.view === 'plugins',
      badge: activePluginCount,
      onClick: () => navigate({ view: 'plugins' })
    }
  ];

  return (
    <aside className="w-60 shrink-0 bg-[#0c0c12] border-r border-white/[0.06] flex flex-col justify-between p-3 select-none">
      <div className="flex flex-col gap-5 min-h-0 flex-1">
        {/* Логотип Enal */}
        <div
          onClick={() => navigate({ view: 'home' })}
          className="flex items-center justify-between px-2.5 pt-1 cursor-pointer group"
        >
          <div className="flex items-center gap-2.5">
            <EnalLogo className="w-8 h-8 shadow-[0_0_18px_rgba(16,232,160,0.2)] rounded-lg" />
            <div>
              <div className="text-base font-bold tracking-tight text-white leading-none group-hover:text-[#10e8a0] transition-colors">
                Enal
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5 tracking-wide">CORE & PLAYBACK</div>
            </div>
          </div>
          {appVersion && (
            <span
              data-testid="app-version-badge"
              className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#10e8a0]/10 text-[#10e8a0] border border-[#10e8a0]/20"
            >
              {appVersion}
            </span>
          )}
        </div>

        {/* Основная навигация (без лишней вкладки «Поиск») */}
        <nav className="flex flex-col gap-1" aria-label="Основная навигация">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  item.active
                    ? 'bg-white/[0.1] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`w-[18px] h-[18px] ${item.active ? 'text-[#10e8a0]' : ''}`}
                  />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${
                      item.active
                        ? 'bg-[#10e8a0]/20 text-[#10e8a0]'
                        : 'bg-white/[0.06] text-zinc-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Коллекция */}
        <div className="flex-1 min-h-0 flex flex-col border-t border-white/[0.06] pt-3">
          <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Коллекция
          </div>
          <div className="flex-1 overflow-y-auto flex flex-col gap-1 pr-1">
            <button
              type="button"
              onClick={() => navigate({ view: 'library', tab: 'liked' })}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-zinc-300 hover:text-white hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
            >
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#10e8a0]/35 to-[#06b6d4]/30 flex items-center justify-center shrink-0">
                <Heart className="w-3.5 h-3.5 text-[#10e8a0] fill-current" />
              </div>
              <div className="min-w-0">
                <div className="font-medium truncate">Любимые треки</div>
                <div className="text-[10px] text-zinc-500">{likedTracks.length} треков</div>
              </div>
            </button>

            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => navigate({ view: 'playlist', playlistId: pl.id })}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors text-left cursor-pointer ${
                  route.view === 'playlist' && route.playlistId === pl.id
                    ? 'bg-white/[0.09] text-white'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <div className="w-7 h-7 rounded-lg bg-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
                  {pl.coverMedium ? (
                    <img src={pl.coverMedium} alt={pl.title} className="w-full h-full object-cover" />
                  ) : (
                    <Music2 className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-medium truncate">{pl.title}</div>
                  <div className="text-[10px] text-zinc-500">
                    {pl.tracks?.length ?? pl.trackCount ?? 0} треков
                  </div>
                </div>
              </button>
            ))}

            {playlists.length === 0 && (
              <div className="px-3 py-2 text-[11px] text-zinc-500 flex items-center gap-2">
                <Disc3 className="w-3.5 h-3.5 shrink-0 text-zinc-600" />
                <span>Создайте плейлист в Медиатеке</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Нижние кнопки: «Настройки» + «Поддержать Enal» */}
      <div className="pt-3 border-t border-white/[0.06] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => navigate({ view: 'settings' })}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
            route.view === 'settings'
              ? 'bg-white/[0.1] text-white'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
          }`}
        >
          <Settings className={`w-3.5 h-3.5 ${route.view === 'settings' ? 'text-[#10e8a0]' : ''}`} />
          Настройки
        </button>

        <button
          type="button"
          onClick={onOpenDonations}
          className="w-full group flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#10e8a0] bg-[#10e8a0]/[0.08] hover:bg-[#10e8a0]/[0.16] border border-[#10e8a0]/25 hover:border-[#10e8a0]/45 transition-all cursor-pointer"
        >
          <Heart className="w-3.5 h-3.5 group-hover:scale-110 transition-transform fill-[#10e8a0]/25" />
          Поддержать Enal
        </button>
      </div>
    </aside>
  );
};
