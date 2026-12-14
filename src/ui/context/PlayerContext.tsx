import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react';
import Hls from 'hls.js';
import {
  getPlatformBridge,
  type PlaybackStatus,
  type RepeatMode,
  type ResolvedStream,
  type Track
} from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useToast } from './ToastContext';

const VOLUME_STORAGE_KEY = 'enal:player:volume:v1';

interface PlayerContextValue {
  currentTrack: Track | null;
  currentStream: ResolvedStream | null;
  queue: Track[];
  queueIndex: number;
  history: Track[];
  status: PlaybackStatus;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isQueueOpen: boolean;
  playTrack: (track: Track, contextList?: Track[]) => void;
  playFromQueueIndex: (index: number) => void;
  addToQueue: (track: Track) => void;
  playNextInQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearUpcomingQueue: () => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (seconds: number) => void;
  seekRelative: (deltaSeconds: number) => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setQueueOpen: (open: boolean) => void;
  toggleQueue: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function loadInitialVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (!raw) return 0.8;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.8;
  } catch {
    return 0.8;
  }
}

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushToast } = useToast();
  const { streamResolver } = getEnalRuntime();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  if (!audioRef.current && typeof Audio !== 'undefined') {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;
  }

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [currentStream, setCurrentStream] = useState<ResolvedStream | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(-1);
  const [history, setHistory] = useState<Track[]>([]);
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolumeState] = useState<number>(loadInitialVolume);
  const [muted, setMuted] = useState<boolean>(false);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [isQueueOpen, setQueueOpen] = useState<boolean>(false);

  // Refs для синхронного доступа в event listeners и защиты от race conditions
  const hlsRef = useRef<Hls | null>(null);
  const requestIdRef = useRef<number>(0);
  const retriedRef = useRef<boolean>(false);
  const currentTrackRef = useRef<Track | null>(null);
  const queueRef = useRef<Track[]>([]);
  const queueIndexRef = useRef<number>(-1);
  const shuffleRef = useRef<boolean>(false);
  const repeatRef = useRef<RepeatMode>('off');
  const statusRef = useRef<PlaybackStatus>('idle');

  currentTrackRef.current = currentTrack;
  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  statusRef.current = status;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  const setVolume = useCallback((value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    setVolumeState(clamped);
    if (clamped > 0) {
      setMuted(false);
    }
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const loadAndPlay = useCallback(
    async (track: Track, forceRefresh = false) => {
      const audio = audioRef.current;
      if (!audio) return;

      const reqId = ++requestIdRef.current;
      if (!forceRefresh) {
        retriedRef.current = false;
      }

      destroyHls();
      audio.pause();
      audio.removeAttribute('src');
      audio.load();

      setCurrentTrack(track);
      setCurrentStream(null);
      setCurrentTime(0);
      setDuration(track.durationSec || 0);
      setStatus('resolving');

      try {
        const resolved = await streamResolver.resolve(track, { forceRefresh });
        if (reqId !== requestIdRef.current) return;

        const bridge = getPlatformBridge();
        const playableUrl = bridge.toPlayableUrl
          ? bridge.toPlayableUrl(resolved.streamUrl)
          : resolved.streamUrl;

        setCurrentStream(resolved);
        setStatus('buffering');

        const isHlsStream =
          Boolean(resolved.isHls) ||
          resolved.mimeType.includes('mpegurl') ||
          playableUrl.includes('.m3u8');

        if (isHlsStream && Hls.isSupported()) {
          await new Promise<void>((resolveHls, rejectHls) => {
            const hls = new Hls({ enableWorker: true });
            hlsRef.current = hls;

            hls.on(Hls.Events.MANIFEST_PARSED, () => {
              resolveHls();
            });

            hls.on(Hls.Events.ERROR, (_event, data) => {
              if (!data.fatal) return;
              if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                hls.recoverMediaError();
                return;
              }
              hls.destroy();
              if (hlsRef.current === hls) hlsRef.current = null;
              rejectHls(new Error(`Ошибка HLS-потока: ${data.details}`));
            });

            hls.loadSource(playableUrl);
            hls.attachMedia(audio);
          });
          if (reqId !== requestIdRef.current) {
            destroyHls();
            return;
          }
        } else {
          audio.src = playableUrl;
          audio.load();
        }

        await audio.play();
        if (reqId !== requestIdRef.current) return;
        setStatus('playing');
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message = err instanceof Error ? err.message : 'Ошибка загрузки аудиопотока';
        setStatus('error');
        pushToast({
          type: 'error',
          title: `Не удалось воспроизвести «${track.title}»`,
          message
        });
      }
    },
    [destroyHls, pushToast, streamResolver]
  );

  const pushHistory = useCallback((track: Track | null) => {
    if (!track) return;
    setHistory((prev) => [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 30));
  }, []);

  const playTrack = useCallback(
    (track: Track, contextList?: Track[]) => {
      if (currentTrackRef.current && currentTrackRef.current.id !== track.id) {
        pushHistory(currentTrackRef.current);
      }

      if (contextList && contextList.length > 0) {
        const idx = contextList.findIndex((item) => item.id === track.id);
        if (idx >= 0) {
          setQueue(contextList);
          setQueueIndex(idx);
        } else {
          setQueue([track, ...contextList]);
          setQueueIndex(0);
        }
      } else {
        const existingIdx = queueRef.current.findIndex((item) => item.id === track.id);
        if (existingIdx >= 0) {
          setQueueIndex(existingIdx);
        } else {
          const nextQueue = [...queueRef.current, track];
          setQueue(nextQueue);
          setQueueIndex(nextQueue.length - 1);
        }
      }

      void loadAndPlay(track, false);
    },
    [loadAndPlay, pushHistory]
  );

  const playFromQueueIndex = useCallback(
    (index: number) => {
      const target = queueRef.current[index];
      if (!target) return;
      if (currentTrackRef.current && currentTrackRef.current.id !== target.id) {
        pushHistory(currentTrackRef.current);
      }
      setQueueIndex(index);
      void loadAndPlay(target, false);
    },
    [loadAndPlay, pushHistory]
  );

  const addToQueue = useCallback(
    (track: Track) => {
      setQueue((prev) => {
        if (prev.length === 0) {
          return [track];
        }
        return [...prev, track];
      });
      pushToast({
        type: 'success',
        title: 'Добавлено в очередь',
        message: `${track.artist} — ${track.title}`
      });
    },
    [pushToast]
  );

  const playNextInQueue = useCallback(
    (track: Track) => {
      setQueue((prev) => {
        if (prev.length === 0 || queueIndexRef.current < 0) {
          return [track, ...prev];
        }
        const copy = [...prev];
        copy.splice(queueIndexRef.current + 1, 0, track);
        return copy;
      });
      pushToast({
        type: 'info',
        title: 'Сыграет следующим',
        message: `${track.artist} — ${track.title}`
      });
    },
    [pushToast]
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const copy = [...prev];
      copy.splice(index, 1);
      if (index < queueIndexRef.current) {
        setQueueIndex((idx) => Math.max(0, idx - 1));
      } else if (index === queueIndexRef.current) {
        setQueueIndex((idx) => Math.min(copy.length - 1, idx));
      }
      return copy;
    });
  }, []);

  const clearUpcomingQueue = useCallback(() => {
    const idx = queueIndexRef.current;
    if (idx < 0) {
      setQueue([]);
      return;
    }
    setQueue((prev) => (prev[idx] ? [prev[idx]] : []));
    setQueueIndex(0);
  }, []);

  const nextTrack = useCallback(
    (fromEnded = false) => {
      const list = queueRef.current;
      const idx = queueIndexRef.current;
      const audio = audioRef.current;

      if (fromEnded && repeatRef.current === 'one' && audio && currentTrackRef.current) {
        audio.currentTime = 0;
        void audio.play();
        setStatus('playing');
        return;
      }

      if (list.length === 0) return;

      let nextIdx = -1;
      if (shuffleRef.current && list.length > 1) {
        const candidates = list.map((_, i) => i).filter((i) => i !== idx);
        nextIdx = candidates[Math.floor(Math.random() * candidates.length)];
      } else if (idx + 1 < list.length) {
        nextIdx = idx + 1;
      } else if (repeatRef.current === 'all') {
        nextIdx = 0;
      }

      if (nextIdx >= 0 && list[nextIdx]) {
        pushHistory(currentTrackRef.current);
        setQueueIndex(nextIdx);
        void loadAndPlay(list[nextIdx], false);
      } else if (fromEnded && audio) {
        audio.pause();
        audio.currentTime = 0;
        setCurrentTime(0);
        setStatus('paused');
      }
    },
    [loadAndPlay, pushHistory]
  );

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const list = queueRef.current;
    const idx = queueIndexRef.current;
    if (list.length === 0) return;

    let prevIdx = idx - 1;
    if (prevIdx < 0) {
      prevIdx = repeatRef.current === 'all' ? list.length - 1 : 0;
    }

    if (list[prevIdx]) {
      setQueueIndex(prevIdx);
      void loadAndPlay(list[prevIdx], false);
    }
  }, [loadAndPlay]);

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    const track = currentTrackRef.current;
    if (!audio || !track) return;

    if (statusRef.current === 'resolving') return;

    if (audio.paused) {
      if (!audio.src && !hlsRef.current) {
        void loadAndPlay(track, true);
        return;
      }
      void audio
        .play()
        .then(() => setStatus('playing'))
        .catch(() => {
          void loadAndPlay(track, true);
        });
    } else {
      audio.pause();
      setStatus('paused');
    }
  }, [loadAndPlay]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    const clamped = Math.min(maxDur || seconds, Math.max(0, seconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration]);

  const seekRelative = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current;
      if (!audio || !currentTrackRef.current) return;
      seekTo(audio.currentTime + deltaSeconds);
    },
    [seekTo]
  );

  const toggleShuffle = useCallback(() => setShuffle((prev) => !prev), []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const toggleQueue = useCallback(() => setQueueOpen((prev) => !prev), []);

  // Подписка на события HTMLAudioElement (включая авто-перезапрос протухшего потока)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onDurationChange = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onPlaying = () => setStatus('playing');
    const onPause = () => {
      if (statusRef.current !== 'resolving' && statusRef.current !== 'error') {
        setStatus('paused');
      }
    };
    const onWaiting = () => {
      if (statusRef.current === 'playing') {
        setStatus('buffering');
      }
    };
    const onEnded = () => {
      nextTrack(true);
    };
    const onError = () => {
      const track = currentTrackRef.current;
      if (!track || !audio.src) return;

      if (!retriedRef.current) {
        retriedRef.current = true;
        streamResolver.invalidate(track.id);
        pushToast({
          type: 'warning',
          title: 'Поток истёк или недоступен',
          message: `Обновляем аудиопоток для «${track.title}»...`
        });
        void loadAndPlay(track, true);
        return;
      }

      setStatus('error');
      pushToast({
        type: 'error',
        title: `Ошибка воспроизведения «${track.title}»`,
        message: 'Источник не ответил после повторного запроса. Попробуйте другой трек.'
      });
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      destroyHls();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [destroyHls, loadAndPlay, nextTrack, pushToast, streamResolver]);

  // Горячие клавиши в приложении (Пробел — пауза, стрелки — перемотка, M — mute)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (event.code === 'Space') {
        if (!currentTrackRef.current) return;
        event.preventDefault();
        togglePlayPause();
      } else if (event.code === 'ArrowRight') {
        if (!currentTrackRef.current) return;
        event.preventDefault();
        seekRelative(5);
      } else if (event.code === 'ArrowLeft') {
        if (!currentTrackRef.current) return;
        event.preventDefault();
        seekRelative(-5);
      } else if (event.code === 'KeyM' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [seekRelative, toggleMute, togglePlayPause]);

  // Глобальные системные медиа-клавиши из Electron main
  useEffect(() => {
    const bridge = getPlatformBridge();
    if (!bridge.onMediaKey) return;

    return bridge.onMediaKey((action) => {
      if (action === 'play-pause') togglePlayPause();
      else if (action === 'next') nextTrack(false);
      else if (action === 'previous') prevTrack();
      else if (action === 'stop') {
        const audio = audioRef.current;
        if (audio) {
          audio.pause();
          audio.currentTime = 0;
          setCurrentTime(0);
          setStatus('paused');
        }
      }
    });
  }, [nextTrack, prevTrack, togglePlayPause]);

  // Интеграция с MediaSession API (системный оверлей Windows)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      return;
    }

    const artwork: MediaImage[] = [];
    if (currentTrack.coverMedium) artwork.push({ src: currentTrack.coverMedium, sizes: '250x250', type: 'image/jpeg' });
    if (currentTrack.coverLarge) artwork.push({ src: currentTrack.coverLarge, sizes: '500x500', type: 'image/jpeg' });
    if (currentTrack.coverXl) artwork.push({ src: currentTrack.coverXl, sizes: '1000x1000', type: 'image/jpeg' });

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album ?? 'Enal',
      artwork
    });

    navigator.mediaSession.setActionHandler('play', () => togglePlayPause());
    navigator.mediaSession.setActionHandler('pause', () => togglePlayPause());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack(false));
    navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') seekTo(details.seekTime);
    });
  }, [currentTrack, nextTrack, prevTrack, seekTo, togglePlayPause]);

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        currentStream,
        queue,
        queueIndex,
        history,
        status,
        currentTime,
        duration,
        volume,
        muted,
        shuffle,
        repeat,
        isQueueOpen,
        playTrack,
        playFromQueueIndex,
        addToQueue,
        playNextInQueue,
        removeFromQueue,
        clearUpcomingQueue,
        togglePlayPause,
        nextTrack: () => nextTrack(false),
        prevTrack,
        seekTo,
        seekRelative,
        setVolume,
        toggleMute,
        toggleShuffle,
        cycleRepeat,
        setQueueOpen,
        toggleQueue
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer должен использоваться внутри PlayerProvider');
  return ctx;
}
