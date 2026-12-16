import React, { useEffect, useMemo, useState } from 'react';
import { Disc3, Loader2, Play, User } from 'lucide-react';
import {
  classifyAlbumCategory,
  deduplicateAlbums,
  getAlbumHqUrl,
  getArtistHqUrl,
  getEffectiveReleaseYear,
  type Album,
  type AlbumCategory,
  type Artist,
  type Track
} from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useNavigation } from '../../context/NavigationContext';
import { usePlayer } from '../../context/PlayerContext';
import { TrackRow } from '../../shared/TrackRow';
import { formatFans } from '../../utils/format';

interface ArtistViewProps {
  artistId: string;
}

type DiscographyTab = 'all' | AlbumCategory;

export const ArtistView: React.FC<ArtistViewProps> = ({ artistId }) => {
  const { registry, musicBrainz } = getEnalRuntime();
  const { playTrack } = usePlayer();
  const { navigate } = useNavigation();

  const [artist, setArtist] = useState<Artist | null>(null);
  const [topTracks, setTopTracks] = useState<Track[]>([]);
  const [rawAlbumsCount, setRawAlbumsCount] = useState<number>(0);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [activeTab, setActiveTab] = useState<DiscographyTab>('all');
  const [mbEnriching, setMbEnriching] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllTop, setShowAllTop] = useState<boolean>(false);
  const [avatarError, setAvatarError] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    const provider = registry.getPrimaryMetadataProvider();
    if (!provider) {
      setError('Провайдер метаданных отключён.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setShowAllTop(false);
    setAvatarError(false);
    setActiveTab('all');
    setMbEnriching(false);

    Promise.all([
      provider.getArtist(artistId),
      provider.getArtistTopTracks(artistId, 20),
      provider.getArtistAlbums(artistId, 500)
    ])
      .then(([artistData, tracksData, albumsData]) => {
        if (cancelled) return;
        const deduped = deduplicateAlbums(albumsData);
        setArtist(artistData);
        setTopTracks(tracksData);
        setRawAlbumsCount(albumsData.length);
        setAlbums(deduped);
        setLoading(false);

        // Фоновое обогащение оригинальных дат (first-release-date) и типов через MusicBrainz
        setMbEnriching(true);
        musicBrainz
          .enrichArtistDiscography(artistData.name, deduped)
          .then((enriched) => {
            if (cancelled) return;
            setAlbums(enriched);
          })
          .catch(() => undefined)
          .finally(() => {
            if (!cancelled) setMbEnriching(false);
          });
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Не удалось загрузить страницу артиста');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [artistId, musicBrainz, registry]);

  const counts = useMemo(() => {
    const c = { album: 0, single: 0, compilation: 0, live_remix: 0 };
    for (const a of albums) {
      const cat = a.category ?? classifyAlbumCategory(a);
      c[cat] += 1;
    }
    return c;
  }, [albums]);

  const filteredAlbums = useMemo(() => {
    if (activeTab === 'all') return albums;
    return albums.filter((a) => (a.category ?? classifyAlbumCategory(a)) === activeTab);
  }, [activeTab, albums]);

  if (loading) {
    return (
      <div className="p-6 space-y-6 animate-pulse">
        <div className="h-52 rounded-2xl bg-white/[0.05]" />
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 rounded-xl bg-white/[0.04]" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !artist) {
    return (
      <div className="p-10 text-center">
        <User className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
        <div className="text-base font-semibold text-white">Артист недоступен</div>
        <p className="text-xs text-zinc-400 mt-1">{error}</p>
      </div>
    );
  }

  const avatarUrl = artist.pictureXl ?? getArtistHqUrl(artist);
  const displayedTop = showAllTop ? topTracks : topTracks.slice(0, 5);
  const discographyTabs: Array<{ id: DiscographyTab; label: string }> = [
    { id: 'all', label: `Все (${albums.length})` },
    { id: 'album', label: `Альбомы (${counts.album})` },
    { id: 'single', label: `Синглы и EP (${counts.single})` },
    { id: 'compilation', label: `Сборники (${counts.compilation})` },
    ...(counts.live_remix > 0
      ? [{ id: 'live_remix' as DiscographyTab, label: `Концерты / Ремиксы (${counts.live_remix})` }]
      : [])
  ];

  return (
    <div className="pb-10 space-y-8">
      <div className="relative overflow-hidden px-6 pt-8 pb-7 bg-gradient-to-b from-[#10e8a0]/12 via-white/[0.03] to-transparent">
        <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6">
          {avatarUrl && !avatarError ? (
            <img
              src={avatarUrl}
              alt={artist.name}
              onError={() => setAvatarError(true)}
              className="w-40 h-40 sm:w-48 sm:h-48 rounded-full object-cover shadow-[0_20px_60px_rgba(0,0,0,0.7)] shrink-0 border-2 border-white/10"
            />
          ) : (
            <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-full bg-white/[0.06] flex items-center justify-center shadow-[0_20px_60px_rgba(0,0,0,0.7)] shrink-0 border-2 border-white/10">
              <User className="w-16 h-16 text-zinc-500" />
            </div>
          )}

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="text-xs font-semibold uppercase tracking-widest text-[#10e8a0]">
              Исполнитель
            </div>
            <h1 className="mt-1.5 text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
              {artist.name}
            </h1>
            <div className="mt-2 text-sm text-zinc-300">
              {formatFans(artist.fans) || 'Популярный исполнитель'}
              {rawAlbumsCount > 0
                ? ` · ${rawAlbumsCount} релизов (${albums.length} уникальных)`
                : artist.albumCount
                  ? ` · ${artist.albumCount} релизов`
                  : ''}
            </div>

            {topTracks.length > 0 && (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => playTrack(topTracks[0], topTracks)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 font-bold text-sm transition-transform hover:scale-[1.02] cursor-pointer shadow-lg"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Слушать популярное
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <section className="px-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-bold text-white">Популярные треки</h2>
          {topTracks.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllTop((prev) => !prev)}
              className="text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
            >
              {showAllTop ? 'Свернуть' : `Показать ещё (${topTracks.length})`}
            </button>
          )}
        </div>

        <div className="space-y-1">
          {displayedTop.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              index={idx}
              contextList={topTracks}
            />
          ))}
        </div>
      </section>

      {albums.length > 0 && (
        <section className="px-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-bold text-white">Дискография</h2>
              {mbEnriching && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <Loader2 className="w-3 h-3 animate-spin text-[#10e8a0]" />
                  Уточнение дат...
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {discographyTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-white text-zinc-950'
                      : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div
            data-testid="artist-discography-grid"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4"
          >
            {filteredAlbums.map((album) => {
              const cover = getAlbumHqUrl(album);
              const year = getEffectiveReleaseYear(album);
              const extraEditions = album.editions && album.editions.length > 1 ? album.editions.length - 1 : 0;
              return (
                <div
                  key={album.id}
                  data-album-card-title={album.title}
                  onClick={() =>
                    navigate({
                      view: 'album',
                      albumId: album.id,
                      ...(album.editions && album.editions.length > 1
                        ? { editions: album.editions }
                        : {})
                    })
                  }
                  className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] transition-all cursor-pointer"
                >
                  <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg flex items-center justify-center relative">
                    {cover ? (
                      <img
                        src={cover}
                        alt={album.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                      />
                    ) : (
                      <Disc3 className="w-8 h-8 text-zinc-600" />
                    )}
                    {extraEditions > 0 && (
                      <span className="absolute right-2 bottom-2 px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-semibold text-zinc-200">
                        +{extraEditions} изд.
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-white truncate">{album.title}</div>
                  <div className="text-xs text-zinc-400 mt-0.5 flex items-center justify-between gap-2">
                    <span>{year > 0 ? year : 'Релиз'}</span>
                    {album.category === 'single' && (
                      <span className="text-[10px] text-zinc-500">EP / Single</span>
                    )}
                    {album.category === 'compilation' && (
                      <span className="text-[10px] text-zinc-500">Сборник</span>
                    )}
                    {album.category === 'live_remix' && (
                      <span className="text-[10px] text-zinc-500">Live / Remix</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
