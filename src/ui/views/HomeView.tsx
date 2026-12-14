import React, { useCallback, useEffect, useState } from 'react';
import { Disc3, ListPlus, Play, RefreshCw, Sparkles } from 'lucide-react';
import type { Album, ChartData } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { TrackRow } from '../components/TrackRow';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';
import { useToast } from '../context/ToastContext';
import { formatFans } from '../utils/format';

export const HomeView: React.FC = () => {
  const { registry } = getEnalRuntime();
  const { playTrack, addToQueue } = usePlayer();
  const { navigate } = useNavigation();
  const { pushToast } = useToast();

  const [charts, setCharts] = useState<ChartData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllTracks, setShowAllTracks] = useState<boolean>(false);

  const loadCharts = useCallback(async () => {
    const provider = registry.getPrimaryMetadataProvider();
    if (!provider) {
      setError('Провайдер метаданных отключён. Включите Deezer Metadata в разделе «Плагины».');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await provider.getCharts(20);
      setCharts(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить чарты Deezer');
    } finally {
      setLoading(false);
    }
  }, [registry]);

  useEffect(() => {
    void loadCharts();
  }, [loadCharts]);

  const handlePlayAlbumQuick = async (album: Album, e: React.MouseEvent) => {
    e.stopPropagation();
    const provider = registry.getPrimaryMetadataProvider();
    if (!provider) return;
    try {
      const fullAlbum = await provider.getAlbum(album.id);
      if (fullAlbum.tracks && fullAlbum.tracks.length > 0) {
        playTrack(fullAlbum.tracks[0], fullAlbum.tracks);
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: `Не удалось загрузить альбом «${album.title}»`,
        message: err instanceof Error ? err.message : undefined
      });
    }
  };

  if (loading) {
    return (
      <div className="p-6 space-y-8 animate-pulse">
        <div className="h-52 rounded-2xl bg-white/[0.05]" />
        <div className="space-y-3">
          <div className="h-6 w-48 rounded bg-white/[0.06]" />
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-14 rounded-xl bg-white/[0.04]" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !charts) {
    return (
      <div className="p-10 flex flex-col items-center justify-center text-center min-h-[360px]">
        <Disc3 className="w-12 h-12 text-zinc-600 mb-3" />
        <h2 className="text-lg font-semibold text-white">Не удалось загрузить главную</h2>
        <p className="text-sm text-zinc-400 mt-1 max-w-md">{error}</p>
        <button
          type="button"
          onClick={() => void loadCharts()}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 text-sm font-semibold cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Повторить
        </button>
      </div>
    );
  }

  const spotlight = charts.tracks[0];
  const visibleTracks = showAllTracks ? charts.tracks : charts.tracks.slice(0, 8);

  return (
    <div className="p-6 pb-10 space-y-10">
      {/* Hero Spotlight */}
      {spotlight && (
        <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#132925] via-[#121420] to-[#0d0d14] p-6 sm:p-7">
          <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-[#10e8a0]/15 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col sm:flex-row items-start sm:items-center gap-6">
            <img
              src={spotlight.coverXl || spotlight.coverLarge || spotlight.coverMedium}
              alt={spotlight.title}
              className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl object-cover shadow-[0_16px_45px_rgba(0,0,0,0.65)] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#10e8a0]/15 text-[#10e8a0] border border-[#10e8a0]/25">
                <Sparkles className="w-3 h-3" />
                #1 в чарте сегодня
              </div>
              <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-white tracking-tight truncate">
                {spotlight.title}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-zinc-300">
                {spotlight.artistId ? (
                  <button
                    type="button"
                    onClick={() => navigate({ view: 'artist', artistId: spotlight.artistId! })}
                    className="font-medium hover:text-[#10e8a0] hover:underline cursor-pointer"
                  >
                    {spotlight.artist}
                  </button>
                ) : (
                  <span>{spotlight.artist}</span>
                )}
                {spotlight.album && (
                  <>
                    <span className="text-zinc-600">•</span>
                    <button
                      type="button"
                      onClick={() =>
                        spotlight.albumId && navigate({ view: 'album', albumId: spotlight.albumId })
                      }
                      className="text-zinc-400 hover:text-white hover:underline cursor-pointer truncate"
                    >
                      {spotlight.album}
                    </button>
                  </>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => playTrack(spotlight, charts.tracks)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#10e8a0] hover:bg-[#2ef2b1] text-zinc-950 font-bold text-sm transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer shadow-lg"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Слушать
                </button>
                <button
                  type="button"
                  onClick={() => addToQueue(spotlight)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  <ListPlus className="w-4 h-4" />
                  В очередь
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Популярные треки */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-xl font-bold text-white">Топ чарта</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Популярные треки прямо сейчас · воспроизведение через YouTube Music
            </p>
          </div>
          {charts.tracks.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllTracks((prev) => !prev)}
              className="text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
            >
              {showAllTracks ? 'Свернуть' : `Показать все (${charts.tracks.length})`}
            </button>
          )}
        </div>

        <div className="space-y-1">
          {visibleTracks.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              index={idx}
              contextList={charts.tracks}
            />
          ))}
        </div>
      </section>

      {/* Популярные альбомы */}
      {charts.albums.length > 0 && (
        <section>
          <h2 className="text-xl font-bold text-white mb-4">Популярные альбомы</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {charts.albums.slice(0, 12).map((album) => (
              <div
                key={album.id}
                onClick={() => navigate({ view: 'album', albumId: album.id })}
                className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] hover:border-white/[0.1] transition-all cursor-pointer"
              >
                <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg">
                  <img
                    src={album.coverLarge || album.coverMedium}
                    alt={album.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <button
                    type="button"
                    onClick={(e) => void handlePlayAlbumQuick(album, e)}
                    title="Включить альбом"
                    className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all hover:scale-105 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
                <div className="text-sm font-semibold text-white truncate">{album.title}</div>
                <div className="text-xs text-zinc-400 truncate mt-0.5">{album.artist}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Топ исполнителей */}
      {charts.artists.length > 0 && (
        <section>
          <h2 className="text-xl font-bold text-white mb-4">Популярные артисты</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {charts.artists.slice(0, 12).map((artist) => (
              <div
                key={artist.id}
                onClick={() => navigate({ view: 'artist', artistId: artist.id })}
                className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] hover:border-white/[0.1] transition-all cursor-pointer text-center"
              >
                <div className="aspect-square rounded-full overflow-hidden bg-zinc-800 mb-3 shadow-lg mx-auto">
                  <img
                    src={artist.pictureLarge || artist.pictureMedium}
                    alt={artist.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="text-sm font-semibold text-white truncate">{artist.name}</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  {formatFans(artist.fans) || 'Исполнитель'}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Подборки (плейлисты Deezer) */}
      {charts.playlists.length > 0 && (
        <section>
          <h2 className="text-xl font-bold text-white mb-4">Подборки и плейлисты</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {charts.playlists.slice(0, 12).map((playlist) => (
              <div
                key={playlist.id}
                onClick={() => navigate({ view: 'playlist', playlistId: playlist.id })}
                className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] hover:border-white/[0.1] transition-all cursor-pointer"
              >
                <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg">
                  <img
                    src={playlist.coverLarge || playlist.coverMedium}
                    alt={playlist.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="text-sm font-semibold text-white truncate">{playlist.title}</div>
                <div className="text-xs text-zinc-400 truncate mt-0.5">
                  {playlist.trackCount ? `${playlist.trackCount} треков` : playlist.creator ?? 'Подборка'}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
