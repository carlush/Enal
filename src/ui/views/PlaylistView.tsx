import React, { useEffect, useState } from 'react';
import { Disc3, ListMusic, Play, Trash2 } from 'lucide-react';
import type { Playlist } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { TrackRow } from '../components/TrackRow';
import { useLibrary } from '../context/LibraryContext';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';
import { useToast } from '../context/ToastContext';

interface PlaylistViewProps {
  playlistId: string;
}

export const PlaylistView: React.FC<PlaylistViewProps> = ({ playlistId }) => {
  const { registry } = getEnalRuntime();
  const { playlists, removeTrackFromPlaylist, deletePlaylist } = useLibrary();
  const { playTrack } = usePlayer();
  const { navigate } = useNavigation();
  const { pushToast } = useToast();

  const localPlaylist = playlists.find((p) => p.id === playlistId);
  const isLocal = playlistId.startsWith('local:');

  const [remotePlaylist, setRemotePlaylist] = useState<Playlist | null>(null);
  const [loading, setLoading] = useState<boolean>(!isLocal);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLocal) {
      setLoading(false);
      return;
    }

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
      .getPlaylist(playlistId)
      .then((data) => {
        if (cancelled) return;
        setRemotePlaylist(data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Не удалось загрузить плейлист');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLocal, playlistId, registry]);

  const playlist = isLocal ? localPlaylist : remotePlaylist;

  if (loading) {
    return (
      <div className="p-6 space-y-6 animate-pulse">
        <div className="flex items-end gap-6">
          <div className="w-44 h-44 rounded-2xl bg-white/[0.06]" />
          <div className="space-y-3 flex-1">
            <div className="h-4 w-24 rounded bg-white/[0.06]" />
            <div className="h-9 w-64 rounded bg-white/[0.08]" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !playlist) {
    return (
      <div className="p-10 text-center">
        <Disc3 className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
        <div className="text-base font-semibold text-white">Плейлист не найден</div>
        <p className="text-xs text-zinc-400 mt-1">{error ?? 'Возможно, он был удалён.'}</p>
      </div>
    );
  }

  const tracks = playlist.tracks ?? [];

  return (
    <div className="pb-10">
      <div className="px-6 pt-8 pb-7 bg-gradient-to-b from-white/[0.07] via-white/[0.02] to-transparent">
        <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <div className="w-44 h-44 rounded-2xl overflow-hidden bg-zinc-800 shadow-2xl flex items-center justify-center shrink-0">
            {playlist.coverXl || playlist.coverLarge || playlist.coverMedium ? (
              <img
                src={playlist.coverXl || playlist.coverLarge || playlist.coverMedium}
                alt={playlist.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <ListMusic className="w-12 h-12 text-zinc-600" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-widest text-[#10e8a0]">
              {isLocal ? 'Локальный плейлист' : 'Подборка'}
            </div>
            <h1 className="mt-2 text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              {playlist.title}
            </h1>
            {playlist.description && (
              <p className="mt-1.5 text-xs text-zinc-400 line-clamp-2 max-w-2xl">
                {playlist.description}
              </p>
            )}
            <div className="mt-2 text-xs text-zinc-400">
              {playlist.creator ? `${playlist.creator} · ` : ''}
              {tracks.length} треков
            </div>

            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => tracks[0] && playTrack(tracks[0], tracks)}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 font-bold text-sm transition-transform hover:scale-[1.02] cursor-pointer disabled:opacity-40"
              >
                <Play className="w-4 h-4 fill-current" />
                Воспроизвести
              </button>

              {isLocal && (
                <button
                  type="button"
                  onClick={() => {
                    deletePlaylist(playlist.id);
                    pushToast({ type: 'info', title: `Плейлист «${playlist.title}» удалён` });
                    navigate({ view: 'library', tab: 'playlists' });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-300 text-xs font-medium transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Удалить
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="px-6 mt-2 space-y-1">
        {tracks.length === 0 ? (
          <div className="py-14 text-center text-sm text-zinc-500">
            В этом плейлисте пока нет треков. Добавляйте их через меню «•••» у любого трека.
          </div>
        ) : (
          tracks.map((track, idx) => (
            <TrackRow
              key={`${track.id}-${idx}`}
              track={track}
              index={idx}
              contextList={tracks}
              onRemoveFromPlaylist={
                isLocal ? () => removeTrackFromPlaylist(playlist.id, track.id) : undefined
              }
            />
          ))
        )}
      </div>
    </div>
  );
};
