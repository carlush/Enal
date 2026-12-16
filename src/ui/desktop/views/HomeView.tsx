import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
  Music2,
  Play,
  RefreshCw,
  Sparkles
} from 'lucide-react';
import {
  getAlbumHqUrl,
  getArtistHqUrl,
  getPlaylistHqUrl,
  type Album,
  type HomeFeedData,
  type Playlist
} from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useLibrary } from '../../context/LibraryContext';
import { useNavigation } from '../../context/NavigationContext';
import { usePlayer } from '../../context/PlayerContext';
import { useToast } from '../../context/ToastContext';

function getGreetingByHour(): { title: string; subtitle: string } {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return { title: 'Доброе утро', subtitle: 'Свежие подборки и миксы для бодрого старта дня' };
  }
  if (hour >= 12 && hour < 18) {
    return { title: 'Добрый день', subtitle: 'Персональные рекомендации и актуальные плейлисты' };
  }
  if (hour >= 18 && hour < 23) {
    return { title: 'Добрый вечер', subtitle: 'Музыка под настроение вечера и ваши любимые релизы' };
  }
  return { title: 'Доброй ночи', subtitle: 'Спокойные волны, любимые треки и ночные открытия' };
}

const HorizontalShelfHeader: React.FC<{
  title: string;
  subtitle?: string;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}> = ({ title, subtitle, scrollRef }) => {
  const scrollBy = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <div className="flex items-end justify-between gap-4 mb-4">
      <div>
        <h2 className="text-xl font-bold text-white tracking-tight">{title}</h2>
        {subtitle && <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => scrollBy(-460)}
          aria-label={`Прокрутить ${title} влево`}
          className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => scrollBy(460)}
          aria-label={`Прокрутить ${title} вправо`}
          className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

const MixCoverVisual: React.FC<{ mix: Playlist }> = ({ mix }) => {
  const covers = mix.collageCovers ?? [];
  if (covers.length >= 4) {
    return (
      <div className="w-full h-full grid grid-cols-2 grid-rows-2">
        {covers.slice(0, 4).map((src, i) => (
          <img
            key={i}
            src={src}
            alt=""
            loading="lazy"
            className="w-full h-full object-cover"
          />
        ))}
      </div>
    );
  }
  const single = getPlaylistHqUrl(mix) ?? covers[0];
  if (single) {
    return <img src={single} alt={mix.title} loading="lazy" className="w-full h-full object-cover" />;
  }
  return (
    <div className="w-full h-full bg-gradient-to-br from-[#10e8a0]/40 via-[#06b6d4]/30 to-[#1e1b4b] flex items-center justify-center">
      <Sparkles className="w-10 h-10 text-white/80" />
    </div>
  );
};

export const HomeView: React.FC = () => {
  const { registry, recommendations } = getEnalRuntime();
  const { likedTracks, playlists } = useLibrary();
  const { playTrack } = usePlayer();
  const { navigate } = useNavigation();
  const { pushToast } = useToast();

  const [feed, setFeed] = useState<HomeFeedData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const mixesScrollRef = useRef<HTMLDivElement | null>(null);
  const trendingScrollRef = useRef<HTMLDivElement | null>(null);
  const albumsScrollRef = useRef<HTMLDivElement | null>(null);
  const artistsScrollRef = useRef<HTMLDivElement | null>(null);

  const loadFeed = useCallback(
    async (forceRefresh = false) => {
      const provider = registry.getPrimaryMetadataProvider();
      if (!provider) {
        setError('Провайдер метаданных отключён. Включите YouTube Music Catalog в разделе «Плагины».');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const data = await recommendations.buildHomeFeed(provider, { forceRefresh });
        setFeed(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось загрузить главную витрину');
      } finally {
        setLoading(false);
      }
    },
    [recommendations, registry]
  );

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  const handlePlayMix = (mix: Playlist, e: React.MouseEvent) => {
    e.stopPropagation();
    recommendations.recordMixOpened(mix.id);
    if (mix.tracks && mix.tracks.length > 0) {
      playTrack(mix.tracks[0], mix.tracks);
    }
  };

  const handlePlayRemotePlaylist = async (playlist: Playlist, e: React.MouseEvent) => {
    e.stopPropagation();
    const provider = registry.getPrimaryMetadataProvider();
    if (!provider) return;
    try {
      const full = await provider.getPlaylist(playlist.id);
      if (full.tracks && full.tracks.length > 0) {
        playTrack(full.tracks[0], full.tracks);
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: `Не удалось загрузить «${playlist.title}»`,
        message: err instanceof Error ? err.message : undefined
      });
    }
  };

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

  const greeting = getGreetingByHour();

  if (loading) {
    return (
      <div className="p-6 space-y-8 animate-pulse">
        <div className="h-10 w-64 rounded-xl bg-white/[0.06]" />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-16 rounded-xl bg-white/[0.05]" />
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="aspect-square rounded-2xl bg-white/[0.05]" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !feed) {
    return (
      <div className="p-10 flex flex-col items-center justify-center text-center min-h-[360px]">
        <Disc3 className="w-12 h-12 text-zinc-600 mb-3" />
        <h2 className="text-lg font-semibold text-white">Не удалось загрузить главную</h2>
        <p className="text-sm text-zinc-400 mt-1 max-w-md">{error}</p>
        <button
          type="button"
          onClick={() => void loadFeed(true)}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 text-sm font-semibold cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Повторить
        </button>
      </div>
    );
  }

  // Компактная сетка быстрого доступа (2×3)
  type QuickSlot =
    | { kind: 'liked' }
    | { kind: 'playlist'; playlist: Playlist }
    | { kind: 'mix'; mix: Playlist };

  const quickSlots: QuickSlot[] = [{ kind: 'liked' }];
  for (const pl of playlists.slice(0, 3)) {
    quickSlots.push({ kind: 'playlist', playlist: pl });
  }
  for (const mix of feed.mixes) {
    if (quickSlots.length >= 6) break;
    quickSlots.push({ kind: 'mix', mix });
  }
  for (const pl of feed.trendingPlaylists) {
    if (quickSlots.length >= 6) break;
    quickSlots.push({ kind: 'playlist', playlist: pl });
  }

  const hasFeedContent =
    feed.mixes.length > 0 ||
    feed.trendingPlaylists.length > 0 ||
    feed.popularAlbums.length > 0 ||
    feed.similarArtists.length > 0;

  return (
    <div className="p-6 pb-10 space-y-9">
      {/* Динамическое приветствие и сетка быстрого доступа 2×3 */}
      <section>
        <div className="mb-5">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            {greeting.title}
          </h1>
          <p className="text-xs text-zinc-400 mt-1">{greeting.subtitle}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {quickSlots.slice(0, 6).map((slot, idx) => {
            if (slot.kind === 'liked') {
              return (
                <div
                  key="quick-liked"
                  onClick={() => navigate({ view: 'library', tab: 'liked' })}
                  className="group flex items-center justify-between gap-3 pr-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.06] overflow-hidden transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-16 h-16 bg-gradient-to-br from-[#10e8a0] to-[#06b6d4] flex items-center justify-center shrink-0">
                      <Heart className="w-6 h-6 text-zinc-950 fill-current" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">Любимые треки</div>
                      <div className="text-[11px] text-zinc-400">
                        {likedTracks.length > 0 ? `${likedTracks.length} треков` : 'Ваша коллекция'}
                      </div>
                    </div>
                  </div>
                  {likedTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playTrack(likedTracks[0], likedTracks);
                      }}
                      title="Слушать любимые"
                      className="w-9 h-9 rounded-full bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity hover:scale-105 cursor-pointer shrink-0"
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </button>
                  )}
                </div>
              );
            }

            if (slot.kind === 'mix') {
              const { mix } = slot;
              return (
                <div
                  key={`quick-mix-${mix.id}`}
                  onClick={() => {
                    recommendations.recordMixOpened(mix.id);
                    navigate({ view: 'playlist', playlistId: mix.id });
                  }}
                  className="group flex items-center justify-between gap-3 pr-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.05] overflow-hidden transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-16 h-16 shrink-0 bg-zinc-800 overflow-hidden">
                      <MixCoverVisual mix={mix} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{mix.title}</div>
                      <div className="text-[11px] text-zinc-400 truncate">{mix.creator}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handlePlayMix(mix, e)}
                    title={`Слушать ${mix.title}`}
                    className="w-9 h-9 rounded-full bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity hover:scale-105 cursor-pointer shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
              );
            }

            const { playlist } = slot;
            const plCover = getPlaylistHqUrl(playlist) ?? playlist.coverMedium;
            return (
              <div
                key={`quick-pl-${playlist.id}-${idx}`}
                onClick={() => navigate({ view: 'playlist', playlistId: playlist.id })}
                className="group flex items-center justify-between gap-3 pr-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.05] overflow-hidden transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-16 h-16 shrink-0 bg-zinc-800 overflow-hidden flex items-center justify-center">
                    {plCover ? (
                      <img src={plCover} alt={playlist.title} className="w-full h-full object-cover" />
                    ) : (
                      <Music2 className="w-6 h-6 text-zinc-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{playlist.title}</div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {playlist.isLocal ? 'Ваш плейлист' : playlist.creator ?? 'Подборка'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    if (playlist.isLocal && playlist.tracks?.length) {
                      e.stopPropagation();
                      playTrack(playlist.tracks[0], playlist.tracks);
                    } else {
                      void handlePlayRemotePlaylist(playlist, e);
                    }
                  }}
                  title={`Слушать ${playlist.title}`}
                  className="w-9 h-9 rounded-full bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity hover:scale-105 cursor-pointer shrink-0"
                >
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Полка 1: Рекомендации для тебя */}
      {feed.mixes.length > 0 && (
        <section>
          <HorizontalShelfHeader
            title="Рекомендации для тебя"
            subtitle="Автогенерируемые миксы на основе вашего профиля вкуса и радиостанций"
            scrollRef={mixesScrollRef}
          />
          <div
            ref={mixesScrollRef}
            className="flex gap-4 overflow-x-auto pb-2 scroll-smooth"
          >
            {feed.mixes.map((mix) => (
              <div
                key={mix.id}
                onClick={() => {
                  recommendations.recordMixOpened(mix.id);
                  navigate({ view: 'playlist', playlistId: mix.id });
                }}
                className="group w-48 shrink-0 p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.05] hover:border-white/[0.12] transition-all cursor-pointer"
              >
                <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg">
                  <MixCoverVisual mix={mix} />
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md text-[10px] font-semibold text-[#10e8a0]">
                    {mix.creator}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handlePlayMix(mix, e)}
                    title={`Включить ${mix.title}`}
                    className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all hover:scale-105 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
                <div className="text-sm font-bold text-white truncate">{mix.title}</div>
                <div className="text-xs text-zinc-400 line-clamp-2 mt-0.5 min-h-[32px]">
                  {mix.description}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Полка 2: Плейлисты в тренде (YouTube Music Home & Charts) */}
      {feed.trendingPlaylists.length > 0 && (
        <section>
          <HorizontalShelfHeader
            title="Плейлисты в тренде"
            subtitle="Актуальные подборки и миксы YouTube Music"
            scrollRef={trendingScrollRef}
          />
          <div
            ref={trendingScrollRef}
            className="flex gap-4 overflow-x-auto pb-2 scroll-smooth"
          >
            {feed.trendingPlaylists.map((playlist) => (
              <div
                key={playlist.id}
                onClick={() => navigate({ view: 'playlist', playlistId: playlist.id })}
                className="group w-48 shrink-0 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] hover:border-white/[0.1] transition-all cursor-pointer"
              >
                <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg">
                  <img
                    src={getPlaylistHqUrl(playlist)}
                    alt={playlist.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <button
                    type="button"
                    onClick={(e) => void handlePlayRemotePlaylist(playlist, e)}
                    title="Включить плейлист"
                    className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all hover:scale-105 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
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

      {/* Полка 3: Популярные альбомы (YouTube Music Explore, HQ) */}
      {feed.popularAlbums.length > 0 && (
        <section>
          <HorizontalShelfHeader
            title="Популярные альбомы"
            subtitle="Главные релизы и пластинки в высоком качестве обложек"
            scrollRef={albumsScrollRef}
          />
          <div
            ref={albumsScrollRef}
            className="flex gap-4 overflow-x-auto pb-2 scroll-smooth"
          >
            {feed.popularAlbums.map((album) => (
              <div
                key={album.id}
                onClick={() => navigate({ view: 'album', albumId: album.id })}
                className="group w-48 shrink-0 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] hover:border-white/[0.1] transition-all cursor-pointer"
              >
                <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg">
                  <img
                    src={getAlbumHqUrl(album)}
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

      {/* Полка 4: Похожие артисты (круглые карточки) */}
      {feed.similarArtists.length > 0 && (
        <section>
          <HorizontalShelfHeader
            title={feed.similarArtistsTitle}
            subtitle="Исполнители по вашим вкусам и близкие волны"
            scrollRef={artistsScrollRef}
          />
          <div
            ref={artistsScrollRef}
            className="flex gap-4 overflow-x-auto pb-2 scroll-smooth"
          >
            {feed.similarArtists.map((artist) => (
              <div
                key={artist.id}
                onClick={() => navigate({ view: 'artist', artistId: artist.id })}
                className="group w-40 shrink-0 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] hover:border-white/[0.1] transition-all cursor-pointer text-center"
              >
                <div className="aspect-square rounded-full overflow-hidden bg-zinc-800 mb-3 shadow-lg mx-auto">
                  <img
                    src={getArtistHqUrl(artist)}
                    alt={artist.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="text-sm font-semibold text-white truncate">{artist.name}</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">Исполнитель</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!hasFeedContent && (
        <section className="p-8 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex flex-col items-center justify-center text-center">
          <Disc3 className="w-10 h-10 text-zinc-500 mb-3" />
          <div className="text-base font-semibold text-white">Подборки временно недоступны</div>
          <p className="text-xs text-zinc-400 mt-1 max-w-md">
            Не удалось получить рекомендации YouTube Music. Проверьте сеть или прокси и попробуйте снова.
          </p>
          <button
            type="button"
            onClick={() => void loadFeed(true)}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Обновить главную
          </button>
        </section>
      )}
    </div>
  );
};
