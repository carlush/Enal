import React, { useEffect, useState } from 'react';
import { Disc3, Play, User } from 'lucide-react';
import type { Album, Artist, Track } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { TrackRow } from '../components/TrackRow';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';
import { formatFans } from '../utils/format';

interface ArtistViewProps {
  artistId: string;
}

export const ArtistView: React.FC<ArtistViewProps> = ({ artistId }) => {
  const { registry } = getEnalRuntime();
  const { playTrack } = usePlayer();
  const { navigate } = useNavigation();

  const [artist, setArtist] = useState<Artist | null>(null);
  const [topTracks, setTopTracks] = useState<Track[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllTop, setShowAllTop] = useState<boolean>(false);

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

    Promise.all([
      provider.getArtist(artistId),
      provider.getArtistTopTracks(artistId, 20),
      provider.getArtistAlbums(artistId, 20)
    ])
      .then(([artistData, tracksData, albumsData]) => {
        if (cancelled) return;
        setArtist(artistData);
        setTopTracks(tracksData);
        setAlbums(albumsData);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Не удалось загрузить страницу артиста');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [artistId, registry]);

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

  const displayedTop = showAllTop ? topTracks : topTracks.slice(0, 5);

  return (
    <div className="pb-10 space-y-8">
      {/* Шапка исполнителя */}
      <div className="relative overflow-hidden px-6 pt-8 pb-7 bg-gradient-to-b from-[#10e8a0]/12 via-white/[0.03] to-transparent">
        <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6">
          <img
            src={artist.pictureXl || artist.pictureLarge || artist.pictureMedium}
            alt={artist.name}
            className="w-40 h-40 sm:w-48 sm:h-48 rounded-full object-cover shadow-[0_20px_60px_rgba(0,0,0,0.7)] shrink-0 border-2 border-white/10"
          />

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="text-xs font-semibold uppercase tracking-widest text-[#10e8a0]">
              Исполнитель
            </div>
            <h1 className="mt-1.5 text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
              {artist.name}
            </h1>
            <div className="mt-2 text-sm text-zinc-300">
              {formatFans(artist.fans) || 'Популярный исполнитель'}
              {artist.albumCount ? ` · ${artist.albumCount} релизов` : ''}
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

      {/* Популярные треки */}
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

      {/* Дискография */}
      {albums.length > 0 && (
        <section className="px-6">
          <h2 className="text-xl font-bold text-white mb-4">Дискография</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {albums.map((album) => (
              <div
                key={album.id}
                onClick={() => navigate({ view: 'album', albumId: album.id })}
                className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] transition-all cursor-pointer"
              >
                <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg flex items-center justify-center">
                  {album.coverLarge || album.coverMedium ? (
                    <img
                      src={album.coverLarge || album.coverMedium}
                      alt={album.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                    />
                  ) : (
                    <Disc3 className="w-8 h-8 text-zinc-600" />
                  )}
                </div>
                <div className="text-sm font-semibold text-white truncate">{album.title}</div>
                <div className="text-xs text-zinc-400 mt-0.5">
                  {album.releaseDate ? album.releaseDate.slice(0, 4) : 'Альбом'}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
