import React, { useState } from 'react';
import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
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
import { getTrackThumbUrl } from '@core';
import { useLibrary } from '../context/LibraryContext';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { formatSampleRate, formatTime } from '../utils/format';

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
    toggleQueue,
    setCinemaOpen
  } = usePlayer();

  const { engineStatus } = useSettings();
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

  const thumbUrl = currentTrack ? getTrackThumbUrl(currentTrack) : undefined;

  const streamSpecParts: string[] = [];
  let qualityBadgeText = '';
  let isLosslessBadge = false;
  let streamTooltip = '';

  if (currentStream) {
    const sourceLabel =
      currentStream.sourceProvider ??
      currentStream.matchLabel ??
      currentStream.providerName ??
      'YouTube Music';
    const isFlacOrLossless = Boolean(currentStream.lossless) || currentStream.codecLabel === 'FLAC';
    isLosslessBadge = isFlacOrLossless;

    if (isFlacOrLossless) {
      const depth = currentStream.bitDepth ?? 16;
      const sr = currentStream.sampleRateHz
        ? (currentStream.sampleRateHz / 1000).toFixed(currentStream.sampleRateHz % 1000 === 0 ? 0 : 1)
        : '44.1';
      qualityBadgeText = `FLAC · ${depth}/${sr}`;
    } else if (currentStream.codecLabel) {
      qualityBadgeText = currentStream.bitrateKbps
        ? `${currentStream.codecLabel} · ${currentStream.bitrateKbps} kbps`
        : currentStream.codecLabel;
    }

    streamSpecParts.push(sourceLabel);
    if (currentStream.cacheMode === 'disk-cache' || currentStream.fromCache) {
      streamSpecParts.push('Кэш');
    }

    const tooltipParts = [sourceLabel];
    if (currentStream.codecLabel) tooltipParts.push(currentStream.codecLabel);
    if (currentStream.bitrateKbps) tooltipParts.push(`${currentStream.bitrateKbps} kbps`);
    const khz = formatSampleRate(currentStream.sampleRateHz);
    if (khz) tooltipParts.push(khz);
    if (currentStream.engine) tooltipParts.push(`движок: ${currentStream.engine}`);
    streamTooltip = tooltipParts.join(' · ');
  }

  return (
    <footer className="h-[88px] shrink-0 bg-[#0b0b11]/95 backdrop-blur-xl border-t border-white/[0.08] px-4 flex items-center justify-between gap-4 z-30">
      {/* Левая часть: текущий трек */}
      <div className="flex items-center gap-3 w-[30%] min-w-[220px]">
        {currentTrack ? (
          <>
            <button
              type="button"
              onClick={() => setCinemaOpen(true)}
              title="Открыть полноэкранный режим «Сейчас играет» (Cinema Mode)"
              className="group relative w-14 h-14 rounded-xl overflow-hidden bg-zinc-800 shrink-0 shadow-lg cursor-pointer"
            >
              {thumbUrl ? (
                <img
                  src={thumbUrl}
                  alt={currentTrack.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              ) : null}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Maximize2 className="w-4 h-4 text-white" />
              </div>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  onClick={() => setCinemaOpen(true)}
                  className="text-sm font-semibold text-white truncate hover:underline cursor-pointer"
                >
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
                  <span className="text-[10px] text-[#10e8a0] font-medium truncate">
                    {engineStatus.downloading
                      ? engineStatus.statusText ?? 'Подготовка аудиодвижка...'
                      : 'Подбор чистого аудиопотока...'}
                  </span>
                ) : currentStream ? (
                  <span
                    title={streamTooltip}
                    className="inline-flex items-center gap-1.5 text-[10px] text-zinc-400 truncate max-w-full"
                  >
                    {qualityBadgeText && (
                      <span
                        data-testid="quality-badge"
                        className={`inline-flex items-center px-1.5 py-[1px] rounded border font-semibold tracking-tight shrink-0 ${
                          isLosslessBadge
                            ? 'border-[#10e8a0]/40 bg-[#10e8a0]/12 text-[#10e8a0]'
                            : 'border-white/10 bg-white/[0.04] text-zinc-300'
                        }`}
                      >
                        {qualityBadgeText}
                      </span>
                    )}
                    <span className="truncate">{streamSpecParts.join(' · ')}</span>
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

      {/* Центр: управление и ползунок перемотки */}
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

      {/* Правая часть: Cinema Mode, очередь и громкость */}
      <div className="flex items-center justify-end gap-2.5 w-[25%] min-w-[190px]">
        <button
          type="button"
          disabled={!currentTrack}
          onClick={() => setCinemaOpen(true)}
          title="Полноэкранный режим «Сейчас играет»"
          className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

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
