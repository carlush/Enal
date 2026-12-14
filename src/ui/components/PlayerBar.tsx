import React, { useState } from 'react';
import {
  Heart,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react';
import { useLibrary } from '../context/LibraryContext';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';
import { formatTime } from '../utils/format';

export const PlayerBar: React.FC = () => {
  const {
    currentTrack,
    currentStream,
    queue,
    queueIndex,
    status,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    isQueueOpen,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleQueue
  } = usePlayer();

  const { isLiked, toggleLike } = useLibrary();
  const { navigate } = useNavigation();

  const [dragValue, setDragValue] = useState<number | null>(null);

  const effectiveDuration = duration > 0 ? duration : currentTrack?.durationSec ?? 0;
  const displayedTime = dragValue !== null ? dragValue : currentTime;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (displayedTime / effectiveDuration) * 100)) : 0;

  const effectiveVolume = muted ? 0 : volume;
  const volumePct = Math.round(effectiveVolume * 100);

  const isLoading = status === 'resolving' || status === 'buffering';
  const isPlaying = status === 'playing';
  const upcomingCount = queueIndex >= 0 ? Math.max(0, queue.length - queueIndex - 1) : queue.length;

  const VolumeIcon =
    effectiveVolume === 0 ? VolumeX : effectiveVolume < 0.5 ? Volume1 : Volume2;

  return (
    <footer className="h-[88px] shrink-0 bg-[#0b0b11]/95 backdrop-blur-xl border-t border-white/[0.08] px-4 flex items-center justify-between gap-4 z-30">
      {/* Левая часть: текущий трек */}
      <div className="flex items-center gap-3 w-[28%] min-w-[200px]">
        {currentTrack ? (
          <>
            <div
              onClick={() =>
                currentTrack.albumId && navigate({ view: 'album', albumId: currentTrack.albumId })
              }
              className={`w-14 h-14 rounded-xl overflow-hidden bg-zinc-800 shrink-0 shadow-lg ${
                currentTrack.albumId ? 'cursor-pointer hover:opacity-90' : ''
              }`}
            >
              {currentTrack.coverMedium || currentTrack.coverSmall ? (
                <img
                  src={currentTrack.coverMedium || currentTrack.coverSmall}
                  alt={currentTrack.title}
                  className="w-full h-full object-cover"
                />
              ) : null}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-white truncate">
                  {currentTrack.title}
                </span>
              </div>
              <div className="text-xs text-zinc-400 truncate mt-0.5">
                {currentTrack.artistId ? (
                  <button
                    type="button"
                    onClick={() => navigate({ view: 'artist', artistId: currentTrack.artistId! })}
                    className="hover:text-white hover:underline cursor-pointer truncate max-w-full text-left"
                  >
                    {currentTrack.artist}
                  </button>
                ) : (
                  currentTrack.artist
                )}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                {status === 'resolving' ? (
                  <span className="text-[10px] text-[#10e8a0] font-medium">
                    Поиск аудиопотока...
                  </span>
                ) : currentStream ? (
                  <span className="inline-flex items-center gap-1.5 text-[10px] text-zinc-400 truncate">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        currentStream.providerId === 'com.enal.provider.soundcloud'
                          ? 'bg-orange-400'
                          : 'bg-[#10e8a0]'
                      }`}
                    />
                    <span className="truncate">
                      {currentStream.matchLabel ?? currentStream.providerName ?? 'YouTube Music'}
                      {currentStream.bitrateKbps ? ` · ${currentStream.bitrateKbps} kbps` : ''}
                      {currentStream.fromCache ? ' · Кэш' : ''}
                    </span>
                  </span>
                ) : status === 'error' ? (
                  <span className="text-[10px] text-rose-400">Ошибка потока</span>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              onClick={() => toggleLike(currentTrack)}
              title={isLiked(currentTrack.id) ? 'Убрать из любимых' : 'В любимые'}
              className={`p-2 rounded-lg transition-colors cursor-pointer shrink-0 ${
                isLiked(currentTrack.id)
                  ? 'text-[#10e8a0]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${isLiked(currentTrack.id) ? 'fill-current' : ''}`} />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-3 text-zinc-500">
            <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center">
              <Play className="w-4 h-4 text-zinc-600" />
            </div>
            <div className="text-xs">Выберите трек для воспроизведения</div>
          </div>
        )}
      </div>

      {/* Центр: управление и прогресс-бар */}
      <div className="flex flex-col items-center gap-1.5 flex-1 max-w-xl">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={toggleShuffle}
            title="Перемешать (Shuffle)"
            className={`p-1.5 rounded-full transition-colors cursor-pointer ${
              shuffle ? 'text-[#10e8a0]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Shuffle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={prevTrack}
            disabled={!currentTrack}
            title="Предыдущий трек"
            className="p-1.5 rounded-full text-zinc-300 hover:text-white disabled:text-zinc-600 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            disabled={!currentTrack}
            title={isPlaying ? 'Пауза (Пробел)' : 'Воспроизвести (Пробел)'}
            className="w-10 h-10 rounded-full bg-white hover:bg-[#10e8a0] text-zinc-950 disabled:bg-zinc-700 disabled:text-zinc-500 disabled:cursor-not-allowed flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-md"
          >
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            disabled={!currentTrack}
            title="Следующий трек"
            className="p-1.5 rounded-full text-zinc-300 hover:text-white disabled:text-zinc-600 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            title={`Повтор: ${
              repeat === 'off' ? 'выкл' : repeat === 'all' ? 'все треки' : 'один трек'
            }`}
            className={`p-1.5 rounded-full transition-colors cursor-pointer ${
              repeat !== 'off' ? 'text-[#10e8a0]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            {repeat === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
          </button>
        </div>

        {/* Ползунок перемотки */}
        <div className="w-full flex items-center gap-2.5">
          <span className="text-[11px] text-zinc-400 tabular-nums w-10 text-right">
            {formatTime(displayedTime)}
          </span>
          <input
            type="range"
            min={0}
            max={effectiveDuration || 100}
            step={0.5}
            value={Math.min(displayedTime, effectiveDuration || 100)}
            disabled={!currentTrack || effectiveDuration <= 0}
            onChange={(e) => setDragValue(Number(e.target.value))}
            onMouseUp={(e) => {
              const targetVal = Number((e.target as HTMLInputElement).value);
              setDragValue(null);
              seekTo(targetVal);
            }}
            onTouchEnd={(e) => {
              const targetVal = Number((e.target as HTMLInputElement).value);
              setDragValue(null);
              seekTo(targetVal);
            }}
            onKeyUp={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                const targetVal = Number((e.target as HTMLInputElement).value);
                setDragValue(null);
                seekTo(targetVal);
              }
            }}
            style={{
              background: `linear-gradient(to right, #10e8a0 ${progressPct}%, rgba(255,255,255,0.14) ${progressPct}%)`
            }}
            className="enal-slider flex-1 h-1 rounded-full"
            aria-label="Перемотка трека"
          />
          <span className="text-[11px] text-zinc-400 tabular-nums w-10">
            {formatTime(effectiveDuration)}
          </span>
        </div>
      </div>

      {/* Правая часть: очередь и громкость */}
      <div className="flex items-center justify-end gap-3 w-[25%] min-w-[170px]">
        <button
          type="button"
          onClick={toggleQueue}
          title="Очередь воспроизведения"
          className={`relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
            isQueueOpen
              ? 'bg-[#10e8a0]/15 text-[#10e8a0]'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <ListMusic className="w-4 h-4" />
          {upcomingCount > 0 && (
            <span className="text-[10px] font-semibold tabular-nums">{upcomingCount}</span>
          )}
        </button>

        <div className="flex items-center gap-2 w-28">
          <button
            type="button"
            onClick={toggleMute}
            title={muted ? 'Включить звук (M)' : 'Без звука (M)'}
            className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <VolumeIcon className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={effectiveVolume}
            onChange={(e) => setVolume(Number(e.target.value))}
            style={{
              background: `linear-gradient(to right, #10e8a0 ${volumePct}%, rgba(255,255,255,0.14) ${volumePct}%)`
            }}
            className="enal-slider flex-1 h-1 rounded-full"
            aria-label="Громкость"
          />
        </div>
      </div>
    </footer>
  );
};
