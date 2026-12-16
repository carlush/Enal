import React, { useState } from 'react';
import {
  ChevronDown,
  Heart,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles
} from 'lucide-react';
import { getTrackHqUrl } from '@core';
import { useLibrary } from '../context/LibraryContext';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';
import { formatSampleRate, formatTime } from '../utils/format';

export const CinemaModeOverlay: React.FC = () => {
  const {
    isCinemaOpen,
    setCinemaOpen,
    currentTrack,
    currentStream,
    ultraArtworkUrl,
    isLoadingUltraArt,
    status,
    currentTime,
    duration,
    shuffle,
    repeat,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    toggleShuffle,
    cycleRepeat
  } = usePlayer();

  const { isLiked, toggleLike } = useLibrary();
  const { navigate } = useNavigation();
  const [dragValue, setDragValue] = useState<number | null>(null);

  if (!isCinemaOpen || !currentTrack) return null;

  const displayArtwork = ultraArtworkUrl ?? currentTrack.coverXl ?? getTrackHqUrl(currentTrack);
  const isUltra = Boolean(ultraArtworkUrl && ultraArtworkUrl.includes('mzstatic.com'));
  const effectiveDuration = duration > 0 ? duration : currentTrack.durationSec ?? 0;
  const displayedTime = dragValue !== null ? dragValue : currentTime;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (displayedTime / effectiveDuration) * 100)) : 0;
  const isPlaying = status === 'playing';
  const isLoading = status === 'resolving' || status === 'buffering';

  return (
    <div
      data-testid="cinema-mode"
      className="fixed inset-0 z-50 bg-[#07070b] flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Динамический мягкий фон из цветов обложки */}
      {displayArtwork && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <img
            src={displayArtwork}
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover scale-125 blur-[110px] opacity-35 saturate-150 transition-all duration-700"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-[#07070b]/60 to-[#07070b]/95" />
        </div>
      )}

      {/* Верхняя панель Cinema Mode */}
      <div className="relative z-10 h-16 px-8 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-zinc-300">
          <span className="font-semibold text-white">Сейчас играет</span>
          {currentStream && (
            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.1] text-[11px] text-zinc-200">
              {currentStream.matchLabel ?? currentStream.providerName ?? 'YouTube Music'}
              {currentStream.codecLabel ? ` · ${currentStream.codecLabel}` : ''}
              {currentStream.bitrateKbps ? ` · ${currentStream.bitrateKbps} kbps` : ''}
              {currentStream.sampleRateHz ? ` · ${formatSampleRate(currentStream.sampleRateHz)}` : ''}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCinemaOpen(false)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" />
          Свернуть (Esc)
        </button>
      </div>

      {/* Центр: 3K–4K обложка */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 min-h-0">
        <div className="relative w-[min(46vh,420px)] aspect-square rounded-3xl overflow-hidden shadow-[0_30px_100px_rgba(0,0,0,0.85)] border border-white/10 bg-zinc-900">
          {displayArtwork && (
            <img
              src={displayArtwork}
              alt={currentTrack.title}
              data-artwork-tier={isUltra ? 'ultra' : 'hq'}
              className="w-full h-full object-cover"
            />
          )}

          <div className="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[10px] font-semibold text-zinc-100">
            {isLoadingUltraArt ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-[#10e8a0]" />
                3K...
              </>
            ) : isUltra ? (
              <>
                <Sparkles className="w-3 h-3 text-[#10e8a0]" />
                3K Ultra
              </>
            ) : (
              'HQ Обложка'
            )}
          </div>
        </div>

        <div className="mt-7 text-center max-w-2xl px-4">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight truncate">
            {currentTrack.title}
          </h1>
          <div className="mt-1.5 flex items-center justify-center gap-2 text-base text-zinc-300">
            <button
              type="button"
              onClick={() => {
                if (currentTrack.artistId) {
                  setCinemaOpen(false);
                  navigate({ view: 'artist', artistId: currentTrack.artistId });
                }
              }}
              className="hover:text-[#10e8a0] hover:underline cursor-pointer"
            >
              {currentTrack.artist}
            </button>
            {currentTrack.album && (
              <>
                <span className="text-zinc-600">•</span>
                <button
                  type="button"
                  onClick={() => {
                    if (currentTrack.albumId) {
                      setCinemaOpen(false);
                      navigate({ view: 'album', albumId: currentTrack.albumId });
                    }
                  }}
                  className="text-zinc-400 hover:text-white hover:underline cursor-pointer truncate max-w-xs"
                >
                  {currentTrack.album}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Нижнее управление Cinema Mode */}
      <div className="relative z-10 pb-8 pt-4 px-8 max-w-2xl w-full mx-auto space-y-4">
        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-400 tabular-nums w-11 text-right">
            {formatTime(displayedTime)}
          </span>
          <input
            type="range"
            min={0}
            max={effectiveDuration || 100}
            step={0.5}
            value={Math.min(displayedTime, effectiveDuration || 100)}
            onChange={(e) => setDragValue(Number(e.target.value))}
            onMouseUp={(e) => {
              const targetVal = Number((e.target as HTMLInputElement).value);
              setDragValue(null);
              seekTo(targetVal);
            }}
            style={{
              background: `linear-gradient(to right, #10e8a0 ${progressPct}%, rgba(255,255,255,0.18) ${progressPct}%)`
            }}
            className="enal-slider flex-1 h-1.5 rounded-full"
          />
          <span className="text-xs text-zinc-400 tabular-nums w-11">
            {formatTime(effectiveDuration)}
          </span>
        </div>

        <div className="flex items-center justify-center gap-6">
          <button
            type="button"
            onClick={toggleShuffle}
            className={`p-2 rounded-full transition-colors cursor-pointer ${
              shuffle ? 'text-[#10e8a0]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Shuffle className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={prevTrack}
            className="p-2 rounded-full text-zinc-200 hover:text-white cursor-pointer"
          >
            <SkipBack className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            className="w-14 h-14 rounded-full bg-white hover:bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-2xl transition-transform hover:scale-105 cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            className="p-2 rounded-full text-zinc-200 hover:text-white cursor-pointer"
          >
            <SkipForward className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            className={`p-2 rounded-full transition-colors cursor-pointer ${
              repeat !== 'off' ? 'text-[#10e8a0]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            {repeat === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => toggleLike(currentTrack)}
            className={`p-2 rounded-full transition-colors cursor-pointer ${
              isLiked(currentTrack.id) ? 'text-[#10e8a0]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Heart className={`w-5 h-5 ${isLiked(currentTrack.id) ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>
    </div>
  );
};
