import React, { useState } from 'react';
import { Heart, ListPlus, Loader2, MoreHorizontal, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { getTrackThumbUrl, type Track } from '@core';
import { useLibrary } from '../context/LibraryContext';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';
import { useToast } from '../context/ToastContext';
import { formatTime } from '../utils/format';

interface TrackRowProps {
  track: Track;
  index: number;
  contextList?: Track[];
  showAlbum?: boolean;
  onRemoveFromPlaylist?: () => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  contextList,
  showAlbum = true,
  onRemoveFromPlaylist
}) => {
  const { currentTrack, status, playTrack, togglePlayPause, addToQueue, playNextInQueue } =
    usePlayer();
  const { isLiked, toggleLike, playlists, addTrackToPlaylist } = useLibrary();
  const { navigate } = useNavigation();
  const { pushToast } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);

  const isCurrent = currentTrack?.id === track.id;
  const isPlaying = isCurrent && status === 'playing';
  const isLoading = isCurrent && (status === 'resolving' || status === 'buffering');
  const liked = isLiked(track.id);
  const thumbUrl = getTrackThumbUrl(track);

  const handlePlay = () => {
    if (isCurrent) {
      togglePlayPause();
    } else {
      playTrack(track, contextList);
    }
  };

  return (
    <div
      onDoubleClick={handlePlay}
      className={`group relative grid items-center gap-3 px-3 py-2 rounded-xl transition-colors ${
        showAlbum
          ? 'grid-cols-[32px_minmax(0,1.6fr)_minmax(0,1fr)_auto_64px]'
          : 'grid-cols-[32px_minmax(0,1fr)_auto_64px]'
      } ${
        isCurrent
          ? 'bg-white/[0.08] text-white'
          : 'hover:bg-white/[0.05] text-zinc-200'
      }`}
    >
      {/* Индекс / Кнопка Play / Эквалайзер */}
      <div className="flex items-center justify-center w-8 h-8">
        <button
          type="button"
          onClick={handlePlay}
          title={isPlaying ? 'Пауза' : 'Воспроизвести'}
          className="flex items-center justify-center w-7 h-7 rounded-full cursor-pointer"
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 text-[#10e8a0] animate-spin" />
          ) : isPlaying ? (
            <>
              <div className="flex items-end gap-[2px] h-3.5 group-hover:hidden">
                <span className="w-[3px] bg-[#10e8a0] rounded-full enal-eq-bar-1" />
                <span className="w-[3px] bg-[#10e8a0] rounded-full enal-eq-bar-2" />
                <span className="w-[3px] bg-[#10e8a0] rounded-full enal-eq-bar-3" />
              </div>
              <Pause className="w-4 h-4 text-[#10e8a0] hidden group-hover:block fill-current" />
            </>
          ) : (
            <>
              <span
                className={`text-xs tabular-nums group-hover:hidden ${
                  isCurrent ? 'text-[#10e8a0] font-semibold' : 'text-zinc-500'
                }`}
              >
                {index + 1}
              </span>
              <Play className="w-4 h-4 text-white hidden group-hover:block fill-current ml-0.5" />
            </>
          )}
        </button>
      </div>

      {/* Обложка (thumb 250-500px) + Название + Артист */}
      <div className="flex items-center gap-3 min-w-0">
        <div
          onClick={handlePlay}
          className="relative w-10 h-10 rounded-lg overflow-hidden bg-zinc-800 shrink-0 cursor-pointer"
        >
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={track.title}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-zinc-800" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              onClick={handlePlay}
              className={`truncate text-sm font-medium cursor-pointer hover:underline ${
                isCurrent ? 'text-[#10e8a0]' : 'text-zinc-100'
              }`}
            >
              {track.title}
            </span>
            {track.explicit && (
              <span className="shrink-0 px-1 py-[1px] text-[9px] font-bold uppercase rounded bg-zinc-700/80 text-zinc-300 leading-none">
                E
              </span>
            )}
          </div>
          <div className="truncate text-xs text-zinc-400">
            {track.artistId ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate({ view: 'artist', artistId: track.artistId! });
                }}
                className="hover:text-white hover:underline cursor-pointer truncate max-w-full text-left"
              >
                {track.artist}
              </button>
            ) : (
              <span>{track.artist}</span>
            )}
          </div>
        </div>
      </div>

      {/* Альбом */}
      {showAlbum && (
        <div className="min-w-0 hidden sm:block">
          {track.album ? (
            track.albumId ? (
              <button
                type="button"
                onClick={() => navigate({ view: 'album', albumId: track.albumId! })}
                className="truncate text-xs text-zinc-400 hover:text-white hover:underline cursor-pointer max-w-full text-left block"
              >
                {track.album}
              </button>
            ) : (
              <span className="truncate text-xs text-zinc-400 block">{track.album}</span>
            )
          ) : (
            <span className="text-xs text-zinc-600">—</span>
          )}
        </div>
      )}

      {/* Действия: Лайк + Очередь/Плейлист */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => toggleLike(track)}
          title={liked ? 'Убрать из любимых' : 'Добавить в любимые'}
          className={`p-1.5 rounded-lg transition-opacity cursor-pointer ${
            liked
              ? 'text-[#10e8a0] opacity-100'
              : 'text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100'
          }`}
        >
          <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
        </button>

        <button
          type="button"
          onClick={() => addToQueue(track)}
          title="Добавить в очередь"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <ListPlus className="w-4 h-4" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            title="Ещё"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-8 z-40 w-56 rounded-xl bg-[#1b1b26] border border-white/10 shadow-2xl p-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    playNextInQueue(track);
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-zinc-200 hover:bg-white/10 text-left cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#10e8a0]" />
                  Сыграет следующим
                </button>
                <button
                  type="button"
                  onClick={() => {
                    addToQueue(track);
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-zinc-200 hover:bg-white/10 text-left cursor-pointer"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  Добавить в конец очереди
                </button>
                {playlists.length > 0 && (
                  <div className="mt-1 pt-1 border-t border-white/10">
                    <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-zinc-500">
                      В плейлист
                    </div>
                    {playlists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          const ok = addTrackToPlaylist(pl.id, track);
                          pushToast({
                            type: ok ? 'success' : 'info',
                            title: ok ? `Добавлено в «${pl.title}»` : `Уже в «${pl.title}»`
                          });
                          setMenuOpen(false);
                        }}
                        className="w-full truncate px-2.5 py-1.5 rounded-lg text-zinc-300 hover:bg-white/10 text-left cursor-pointer"
                      >
                        {pl.title}
                      </button>
                    ))}
                  </div>
                )}
                {onRemoveFromPlaylist && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveFromPlaylist();
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 mt-1 border-t border-white/10 rounded-lg text-rose-400 hover:bg-rose-500/10 text-left cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Удалить из плейлиста
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Длительность */}
      <div className="text-right text-xs text-zinc-400 tabular-nums pr-1">
        {formatTime(track.durationSec)}
      </div>
    </div>
  );
};
