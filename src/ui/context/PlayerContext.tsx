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
  getTrackHqUrl,
  getTrackThumbUrl,
  type DspPresetId,
  type PlaybackStatus,
  type RepeatMode,
  type ResolvedStream,
  type Track
} from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { useSettings } from './SettingsContext';
import { useToast } from './ToastContext';

const VOLUME_STORAGE_KEY = 'enal:player:volume:v1';
const MAX_CONSECUTIVE_FAILURES = 3;
const NEXT_TRACK_PREFETCH_DELAY_MS = 4500;

interface PlayerContextValue {
  currentTrack: Track | null;
  currentStream: ResolvedStream | null;
  ultraArtworkUrl: string | undefined;
  isLoadingUltraArt: boolean;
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
  isCinemaOpen: boolean;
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
  setCinemaOpen: (open: boolean) => void;
  resolveAlternativeVersion: () => Promise<void>;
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

const DSP_CURVES: Record<DspPresetId, { low: number; mid: number; high: number }> = {
  direct: { low: 0, mid: 0, high: 0 },
  hifi: { low: 2.5, mid: -1.0, high: 3.5 },
  bass: { low: 6.0, mid: -1.5, high: 1.0 },
  vocal: { low: -2.0, mid: 4.5, high: 2.0 }
};

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushToast } = useToast();
  const { settings } = useSettings();
  const { streamResolver, artworkResolver, recommendations } = getEnalRuntime();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  if (!audioRef.current && typeof Audio !== 'undefined') {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audioRef.current = audio;
  }

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [currentStream, setCurrentStream] = useState<ResolvedStream | null>(null);
  const [ultraArtworkUrl, setUltraArtworkUrl] = useState<string | undefined>(undefined);
  const [isLoadingUltraArt, setIsLoadingUltraArt] = useState<boolean>(false);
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
  const [isCinemaOpen, setCinemaOpen] = useState<boolean>(false);

  // Refs для предотвращения race conditions и управления circuit breaker
  const hlsRef = useRef<Hls | null>(null);
  const requestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const retriedRef = useRef<boolean>(false);
  const consecutiveFailuresRef = useRef<number>(0);
  const trackStartedAtTimeRef = useRef<number>(0);
  const trackCompletionRecordedRef = useRef<boolean>(false);

  // Web Audio DSP refs (подключается лениво только при выборе пресета != 'direct')
  const audioCtxRef = useRef<AudioContext | null>(null);
  const eqNodesRef = useRef<{
    low: BiquadFilterNode;
    mid: BiquadFilterNode;
    high: BiquadFilterNode;
  } | null>(null);

  const currentTrackRef = useRef<Track | null>(null);
  const currentStreamRef = useRef<ResolvedStream | null>(null);
  const excludedVideoIdsRef = useRef<Map<string, Set<string>>>(new Map());
  const queueRef = useRef<Track[]>([]);
  const queueIndexRef = useRef<number>(-1);
  const shuffleRef = useRef<boolean>(false);
  const repeatRef = useRef<RepeatMode>('off');
  const statusRef = useRef<PlaybackStatus>('idle');
  const isCinemaOpenRef = useRef<boolean>(false);

  currentTrackRef.current = currentTrack;
  currentStreamRef.current = currentStream;
  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  statusRef.current = status;
  isCinemaOpenRef.current = isCinemaOpen;

  // Применение громкости
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  // Web Audio DSP пресеты (в режиме 'direct' звуковой тракт остаётся нетронутым, пока пресет не переключён)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const preset = settings.dspPreset;

    if (preset === 'direct' && !audioCtxRef.current) {
      return;
    }

    if (!audioCtxRef.current && typeof AudioContext !== 'undefined') {
      try {
        const ctx = new AudioContext();
        const source = ctx.createMediaElementSource(audio);

        const low = ctx.createBiquadFilter();
        low.type = 'lowshelf';
        low.frequency.value = 90;

        const mid = ctx.createBiquadFilter();
        mid.type = 'peaking';
        mid.frequency.value = 1500;
        mid.Q.value = 1.0;

        const high = ctx.createBiquadFilter();
        high.type = 'highshelf';
        high.frequency.value = 8000;

        source.connect(low);
        low.connect(mid);
        mid.connect(high);
        high.connect(ctx.destination);

        audioCtxRef.current = ctx;
        eqNodesRef.current = { low, mid, high };
      } catch {
        return;
      }
    }

    const eq = eqNodesRef.current;
    const ctx = audioCtxRef.current;
    if (!eq || !ctx) return;

    const curve = DSP_CURVES[preset] ?? DSP_CURVES.direct;
    eq.low.gain.setTargetAtTime(curve.low, ctx.currentTime, 0.04);
    eq.mid.gain.setTargetAtTime(curve.mid, ctx.currentTime, 0.04);
    eq.high.gain.setTargetAtTime(curve.high, ctx.currentTime, 0.04);
  }, [settings.dspPreset]);

  // Ленивая подгрузка 3K-обложки ТОЛЬКО когда открыт Cinema Mode (чтобы не грузить сеть при обычном переключении треков)
  useEffect(() => {
    if (!currentTrack) {
      setUltraArtworkUrl(undefined);
      setIsLoadingUltraArt(false);
      return;
    }

    const fallbackArt =
      currentTrack.artwork?.ultra ?? currentTrack.coverXl ?? getTrackHqUrl(currentTrack);

    if (!isCinemaOpen) {
      setUltraArtworkUrl(fallbackArt);
      setIsLoadingUltraArt(false);
      return;
    }

    let cancelled = false;
    setUltraArtworkUrl(fallbackArt);
    setIsLoadingUltraArt(true);

    artworkResolver
      .resolveUltraArtwork(currentTrack)
      .then((url) => {
        if (cancelled) return;
        setUltraArtworkUrl(url ?? fallbackArt);
        setIsLoadingUltraArt(false);
      })
      .catch(() => {
        if (!cancelled) setIsLoadingUltraArt(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack, isCinemaOpen, artworkResolver]);

  const setVolume = useCallback((value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    setVolumeState(clamped);
    if (clamped > 0) setMuted(false);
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

  const finalizeListeningSignal = useCallback(() => {
    const prevTrack = currentTrackRef.current;
    const audio = audioRef.current;
    if (!prevTrack || !audio || trackCompletionRecordedRef.current) return;
    const listened = Math.max(audio.currentTime || 0, trackStartedAtTimeRef.current);
    if (listened > 0.5) {
      recommendations.recordTrackCompletion(prevTrack, listened);
      trackCompletionRecordedRef.current = true;
    }
  }, [recommendations]);

  const loadAndPlay = useCallback(
    async (
      track: Track,
      options: boolean | { forceRefresh?: boolean; excludeVideoIds?: string[] } = false
    ) => {
      const audio = audioRef.current;
      if (!audio) return;

      const resolvedOpts =
        typeof options === 'boolean' ? { forceRefresh: options } : options;
      const forceRefresh = resolvedOpts.forceRefresh ?? false;
      const excludeVideoIds = resolvedOpts.excludeVideoIds;

      finalizeListeningSignal();

      const reqId = ++requestIdRef.current;
      abortControllerRef.current?.abort();
      const abortController = new AbortController();
      abortControllerRef.current = abortController;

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
      trackStartedAtTimeRef.current = 0;
      trackCompletionRecordedRef.current = false;

      try {
        const resolved = await streamResolver.resolve(track, {
          forceRefresh,
          excludeVideoIds
        });
        if (reqId !== requestIdRef.current || abortController.signal.aborted) return;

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

            hls.on(Hls.Events.MANIFEST_PARSED, () => resolveHls());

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

          if (reqId !== requestIdRef.current || abortController.signal.aborted) {
            destroyHls();
            return;
          }
        } else {
          audio.src = playableUrl;
          audio.load();
        }

        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          await audioCtxRef.current.resume().catch(() => undefined);
        }

        await audio.play();
        if (reqId !== requestIdRef.current || abortController.signal.aborted) return;

        consecutiveFailuresRef.current = 0;
        setStatus('playing');
      } catch (err) {
        if (reqId !== requestIdRef.current || abortController.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }

        consecutiveFailuresRef.current += 1;
        setStatus('error');

        if (consecutiveFailuresRef.current >= MAX_CONSECUTIVE_FAILURES) {
          consecutiveFailuresRef.current = 0;
          pushToast({
            type: 'error',
            title: 'Воспроизведение остановлено',
            message:
              'Слишком много сетевых ошибок подряд (3). Проверьте сеть или настройки прокси в разделе «Настройки».'
          });
          return;
        }

        const message = err instanceof Error ? err.message : 'Ошибка загрузки аудиопотока';
        pushToast({
          type: 'error',
          title: `Не удалось воспроизвести «${track.title}»`,
          message
        });
      }
    },
    [destroyHls, finalizeListeningSignal, pushToast, streamResolver]
  );

  const pushHistory = useCallback((track: Track | null) => {
    if (!track) return;
    setHistory((prev) => [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 30));
  }, []);

  const playTrack = useCallback(
    (track: Track, contextList?: Track[]) => {
      consecutiveFailuresRef.current = 0;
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
      consecutiveFailuresRef.current = 0;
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
      setQueue((prev) => (prev.length === 0 ? [track] : [...prev, track]));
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
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => undefined);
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

  const seekTo = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      const clamped = Math.min(maxDur || seconds, Math.max(0, seconds));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration]
  );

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

  const resolveAlternativeVersion = useCallback(async () => {
    const track = currentTrackRef.current;
    if (!track) return;

    let excluded = excludedVideoIdsRef.current.get(track.id);
    if (!excluded) {
      excluded = new Set<string>();
      excludedVideoIdsRef.current.set(track.id, excluded);
    }

    const currentVid = currentStreamRef.current?.sourceVideoId;
    if (currentVid) {
      excluded.add(currentVid);
    }

    streamResolver.invalidate(track.id);
    await loadAndPlay(track, {
      forceRefresh: true,
      excludeVideoIds: Array.from(excluded)
    });
  }, [loadAndPlay, streamResolver]);

  // Фоновый prefetch следующего трека из очереди через 4.5 сек после стабильного старта
  const isActivePlayback = status === 'playing' || status === 'buffering';
  useEffect(() => {
    if (!isActivePlayback || !currentTrack) return;
    if (repeat === 'one' || shuffle) return;

    let nextIdx = -1;
    if (queueIndex + 1 < queue.length) {
      nextIdx = queueIndex + 1;
    } else if (repeat === 'all' && queue.length > 1) {
      nextIdx = 0;
    }

    const nextCandidate = nextIdx >= 0 ? queue[nextIdx] : undefined;
    if (!nextCandidate || nextCandidate.id === currentTrack.id) return;

    const timer = window.setTimeout(() => {
      const audio = audioRef.current;
      if (!audio || audio.paused) return;
      if (statusRef.current !== 'playing' && statusRef.current !== 'buffering') return;
      if (currentTrackRef.current?.id !== currentTrack.id) return;
      void streamResolver.prefetch(nextCandidate);
    }, NEXT_TRACK_PREFETCH_DELAY_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isActivePlayback, currentTrack, queue, queueIndex, shuffle, repeat, streamResolver]);

  // События HTMLAudioElement + circuit breaker + вкус пользователя
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      const t = audio.currentTime || 0;
      setCurrentTime(t);
      if (t > trackStartedAtTimeRef.current) {
        trackStartedAtTimeRef.current = t;
      }
      const tr = currentTrackRef.current;
      if (tr && !trackCompletionRecordedRef.current && tr.durationSec > 0 && t >= tr.durationSec * 0.5) {
        recommendations.recordTrackCompletion(tr, t);
        trackCompletionRecordedRef.current = true;
      }
    };
    const onDurationChange = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onPlaying = () => {
      consecutiveFailuresRef.current = 0;
      setStatus('playing');
    };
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
      if (!track || (!audio.src && !hlsRef.current)) return;

      if (!retriedRef.current) {
        retriedRef.current = true;
        streamResolver.invalidate(track.id);
        pushToast({
          type: 'warning',
          title: 'Обновление аудиопотока',
          message: `Повторный запрос для «${track.title}»...`
        });
        void loadAndPlay(track, true);
        return;
      }

      consecutiveFailuresRef.current += 1;
      setStatus('error');

      if (consecutiveFailuresRef.current >= MAX_CONSECUTIVE_FAILURES) {
        consecutiveFailuresRef.current = 0;
        pushToast({
          type: 'error',
          title: 'Воспроизведение остановлено',
          message: '3 ошибки воспроизведения подряд. Проверьте подключение в разделе «Настройки».'
        });
        return;
      }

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
      abortControllerRef.current?.abort();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [destroyHls, loadAndPlay, nextTrack, pushToast, recommendations, streamResolver]);

  // Горячие клавиши (строго игнорируются в полях ввода и при открытой модалке)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && isCinemaOpenRef.current) {
        setCinemaOpen(false);
        return;
      }

      const hasOpenModal = Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
      if (hasOpenModal) return;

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

  // MediaSession API (системный оверлей Windows)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      return;
    }

    const artwork: MediaImage[] = [];
    const thumb = getTrackThumbUrl(currentTrack);
    const hq = getTrackHqUrl(currentTrack);
    if (thumb) artwork.push({ src: thumb, sizes: '250x250', type: 'image/jpeg' });
    if (hq) artwork.push({ src: hq, sizes: '1000x1000', type: 'image/jpeg' });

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
        ultraArtworkUrl,
        isLoadingUltraArt,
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
        isCinemaOpen,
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
        toggleQueue,
        setCinemaOpen,
        resolveAlternativeVersion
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
