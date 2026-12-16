import React, { useCallback, useEffect, useState } from 'react';
import { Compass, Disc3, Play, RefreshCw } from 'lucide-react';
import { getPlaylistHqUrl, type Genre, type Playlist } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useNavigation } from '../../context/NavigationContext';
import { usePlayer } from '../../context/PlayerContext';
import { useToast } from '../../context/ToastContext';

const GENRE_ACCENTS = [
  'from-emerald-600/70 to-teal-900/90',
  'from-sky-600/70 to-indigo-950/90',
  'from-rose-600/70 to-purple-950/90',
  'from-amber-600/70 to-orange-950/90',
  'from-cyan-600/70 to-slate-900/90',
  'from-fuchsia-600/70 to-violet-950/90'
];

export const BrowseView: React.FC = () => {
  const { registry } = getEnalRuntime();
  const { navigate } = useNavigation();
  const { playTrack } = usePlayer();
  const { pushToast } = useToast();

  const [genres, setGenres] = useState<Genre[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<Genre | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loadingGenres, setLoadingGenres] = useState<boolean>(true);
  const [loadingPlaylists, setLoadingPlaylists] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadPlaylistsForGenre = useCallback(
    async (genre: Genre) => {
      const provider = registry.getPrimaryMetadataProvider();
      if (!provider) return;
      setSelectedGenre(genre);
      setLoadingPlaylists(true);
      try {
        const list = await provider.getGenrePlaylists(genre.id, genre.name);
        setPlaylists(list);
      } catch (err) {
        pushToast({
          type: 'error',
          title: `Не удалось загрузить подборки для «${genre.name}»`,
          message: err instanceof Error ? err.message : undefined
        });
      } finally {
        setLoadingPlaylists(false);
      }
    },
    [pushToast, registry]
  );

  const loadGenres = useCallback(async () => {
    const provider = registry.getPrimaryMetadataProvider();
    if (!provider) {
      setError('Провайдер метаданных отключён.');
      setLoadingGenres(false);
      return;
    }

    setLoadingGenres(true);
    setError(null);
    try {
      const list = await provider.getGenres();
      setGenres(list);
      if (list[0]) {
        void loadPlaylistsForGenre(list[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить каталог жанров YouTube Music');
    } finally {
      setLoadingGenres(false);
    }
  }, [loadPlaylistsForGenre, registry]);

  useEffect(() => {
    void loadGenres();
  }, [loadGenres]);

  const handleQuickPlayPlaylist = async (pl: Playlist, e: React.MouseEvent) => {
    e.stopPropagation();
    const provider = registry.getPrimaryMetadataProvider();
    if (!provider) return;
    try {
      const full = await provider.getPlaylist(pl.id);
      if (full.tracks && full.tracks.length > 0) {
        playTrack(full.tracks[0], full.tracks);
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: `Ошибка загрузки «${pl.title}»`,
        message: err instanceof Error ? err.message : undefined
      });
    }
  };

  if (loadingGenres) {
    return (
      <div className="p-6 space-y-6 animate-pulse">
        <div className="h-8 w-56 rounded bg-white/[0.06]" />
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-white/[0.05]" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-10 text-center">
        <Disc3 className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
        <div className="text-base font-semibold text-white">Ошибка загрузки обзора</div>
        <p className="text-xs text-zinc-400 mt-1">{error}</p>
        <button
          type="button"
          onClick={() => void loadGenres()}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#10e8a0] text-zinc-950 text-xs font-bold cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Повторить
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 pb-10 space-y-8">
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#10e8a0]/10 border border-[#10e8a0]/25 text-[#10e8a0] text-xs font-semibold">
          <Compass className="w-3.5 h-3.5" />
          Каталог YouTube Music
        </div>
        <h1 className="mt-3 text-2xl font-bold text-white">Обзор жанров и подборок</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Выберите жанр или настроение, чтобы открыть тематические плейлисты
        </p>
      </div>

      {/* Сетка жанров */}
      <section>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {genres.slice(0, 18).map((genre, idx) => {
            const active = selectedGenre?.id === genre.id;
            const gradient = GENRE_ACCENTS[idx % GENRE_ACCENTS.length];
            return (
              <button
                key={genre.id}
                type="button"
                onClick={() => void loadPlaylistsForGenre(genre)}
                className={`group relative h-24 rounded-2xl overflow-hidden bg-gradient-to-br ${gradient} p-3.5 text-left transition-all cursor-pointer border ${
                  active ? 'border-[#10e8a0] ring-2 ring-[#10e8a0]/30' : 'border-white/10 hover:border-white/25'
                }`}
              >
                <span className="relative z-10 text-sm font-bold text-white drop-shadow">
                  {genre.name}
                </span>
                {(genre.pictureMedium || genre.pictureLarge) && (
                  <img
                    src={genre.pictureMedium || genre.pictureLarge}
                    alt=""
                    loading="lazy"
                    className="absolute -right-2 -bottom-2 w-16 h-16 rounded-xl object-cover rotate-12 opacity-80 group-hover:scale-110 transition-transform shadow-lg"
                  />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Плейлисты выбранного жанра */}
      {selectedGenre && (
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-white">
              Плейлисты: <span className="text-[#10e8a0]">{selectedGenre.name}</span>
            </h2>
          </div>

          {loadingPlaylists ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 animate-pulse">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-square rounded-2xl bg-white/[0.05]" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() => navigate({ view: 'playlist', playlistId: pl.id })}
                  className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] hover:border-white/[0.1] transition-all cursor-pointer"
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg">
                    <img
                      src={getPlaylistHqUrl(pl)}
                      alt={pl.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                    />
                    <button
                      type="button"
                      onClick={(e) => void handleQuickPlayPlaylist(pl, e)}
                      title="Включить плейлист"
                      className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all hover:scale-105 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </button>
                  </div>
                  <div className="text-sm font-semibold text-white truncate">{pl.title}</div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">
                    {pl.trackCount ? `${pl.trackCount} треков` : pl.creator ?? 'Подборка'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
