import React, { useEffect, useState } from 'react';
import { Disc3, ListPlus, Play } from 'lucide-react';
import type { Album } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { TrackRow } from '../components/TrackRow';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';
import { useToast } from '../context/ToastContext';
import { formatTotalDuration } from '../utils/format';

interface AlbumViewProps {
  albumId: string;
}

export const AlbumView: React.FC<AlbumViewProps> = ({ albumId }) => {
  const { registry } = getEnalRuntime();
  const { playTrack, addToQueue } = usePlayer();
  const { navigate } = useNavigation();
  const { pushToast } = useToast();

  const [album, setAlbum] = useState<Album | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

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
    provider
      .getAlbum(albumId)
      .then((data) => {
        if (cancelled) return;
        setAlbum(data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Не удалось загрузить альбом');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [albumId, registry]);

  if (loading) {
    return (
      <div className="p-6 space-y-6 animate-pulse">
        <div className="flex items-end gap-6">
          <div className="w-48 h-48 rounded-2xl bg-white/[0.06]" />
          <div className="space-y-3 flex-1">
            <div className="h-4 w-24 rounded bg-white/[0.06]" />
            <div className="h-9 w-72 rounded bg-white/[0.08]" />
            <div className="h-4 w-48 rounded bg-white/[0.05]" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !album) {
    return (
      <div className="p-10 text-center">
        <Disc3 className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
        <div className="text-base font-semibold text-white">Ошибка загрузки альбома</div>
        <p className="text-xs text-zinc-400 mt-1">{error}</p>
      </div>
    );
  }

  const tracks = album.tracks ?? [];
  const releaseYear = album.releaseDate?.slice(0, 4);

  const handleQueueAlbum = () => {
    for (const t of tracks) {
      addToQueue(t);
    }
    pushToast({
      type: 'success',
      title: `Альбом добавлен в очередь`,
      message: `${tracks.length} треков из «${album.title}»`
    });
  };

  return (
    <div className="pb-10">
      {/* Шапка альбома */}
      <div className="relative overflow-hidden px-6 pt-8 pb-7 bg-gradient-to-b from-white/[0.08] via-white/[0.03] to-transparent">
        <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <img
            src={album.coverXl || album.coverLarge || album.coverMedium}
            alt={album.title}
            className="w-44 h-44 sm:w-52 sm:h-52 rounded-2xl object-cover shadow-[0_20px_60px_rgba(0,0,0,0.65)] shrink-0 bg-zinc-800"
          />

          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-widest text-[#10e8a0]">
              Альбом{album.genre ? ` · ${album.genre}` : ''}
            </div>
            <h1 className="mt-2 text-2xl sm:text-4xl font-extrabold text-white tracking-tight break-words">
              {album.title}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-zinc-300">
              {album.artistId ? (
                <button
                  type="button"
                  onClick={() => navigate({ view: 'artist', artistId: album.artistId! })}
                  className="font-semibold text-white hover:text-[#10e8a0] hover:underline cursor-pointer"
                >
                  {album.artist}
                </button>
              ) : (
                <span className="font-semibold text-white">{album.artist}</span>
              )}
              {releaseYear && (
                <>
                  <span className="text-zinc-600">•</span>
                  <span>{releaseYear}</span>
                </>
              )}
              <span className="text-zinc-600">•</span>
              <span>{tracks.length} треков</span>
              {album.durationSec ? (
                <>
                  <span className="text-zinc-600">•</span>
                  <span className="text-zinc-400">{formatTotalDuration(album.durationSec)}</span>
                </>
              ) : null}
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => tracks[0] && playTrack(tracks[0], tracks)}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 font-bold text-sm transition-transform hover:scale-[1.02] cursor-pointer disabled:opacity-50"
              >
                <Play className="w-4 h-4 fill-current" />
                Слушать альбом
              </button>
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={handleQueueAlbum}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <ListPlus className="w-4 h-4" />
                Весь в очередь
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Треклист */}
      <div className="px-6 mt-2 space-y-1">
        {tracks.map((track, idx) => (
          <TrackRow
            key={track.id}
            track={track}
            index={idx}
            contextList={tracks}
            showAlbum={false}
          />
        ))}
      </div>
    </div>
  );
};
