import React, { useState } from 'react';
import { ListMusic, Play, Trash2, X } from 'lucide-react';
import { getTrackThumbUrl } from '@core';
import { usePlayer } from '../context/PlayerContext';
import { formatSampleRate, formatTime } from '../utils/format';

/**
 * Боковая панель очереди рендерится в flex-ряду строго под TopBar,
 * поэтому никогда не перекрывает и не вытесняет правый верхний угол TopBar.
 */
export const QueueDrawer: React.FC = () => {
  const {
    isQueueOpen,
    setQueueOpen,
    currentTrack,
    currentStream,
    queue,
    queueIndex,
    history,
    playFromQueueIndex,
    playTrack,
    removeFromQueue,
    clearUpcomingQueue
  } = usePlayer();

  const [tab, setTab] = useState<'queue' | 'history'>('queue');

  if (!isQueueOpen) return null;

  const upcoming = queue
    .map((track, idx) => ({ track, idx }))
    .filter(({ idx }) => idx > queueIndex);

  return (
    <aside
      data-testid="queue-drawer"
      className="w-80 xl:w-96 shrink-0 bg-[#101018]/98 border-l border-white/[0.08] flex flex-col min-h-0"
    >
      {/* Заголовок панели очереди */}
      <div className="h-14 px-4 border-b border-white/[0.07] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <ListMusic className="w-4 h-4 text-[#10e8a0]" />
          <div className="flex items-center gap-1 bg-white/[0.05] p-1 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setTab('queue')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                tab === 'queue' ? 'bg-white/[0.12] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Очередь
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                tab === 'history' ? 'bg-white/[0.12] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              История
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setQueueOpen(false)}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          aria-label="Закрыть очередь"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Содержимое */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {tab === 'queue' ? (
          <>
            {currentTrack && (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                  Сейчас играет
                </div>
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#10e8a0]/[0.08] border border-[#10e8a0]/20">
                  <img
                    src={getTrackThumbUrl(currentTrack)}
                    alt={currentTrack.title}
                    className="w-11 h-11 rounded-lg object-cover bg-zinc-800 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-[#10e8a0] truncate">
                      {currentTrack.title}
                    </div>
                    <div className="text-xs text-zinc-300 truncate">{currentTrack.artist}</div>
                    {currentStream && (
                      <div className="mt-1 inline-flex items-center gap-1.5 text-[10px] text-zinc-400 truncate max-w-full">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            currentStream.providerId === 'com.enal.provider.soundcloud'
                              ? 'bg-orange-400'
                              : 'bg-[#10e8a0]'
                          }`}
                        />
                        <span className="truncate">
                          {currentStream.matchLabel ?? currentStream.providerName ?? 'YouTube Music'}
                          {currentStream.codecLabel ? ` · ${currentStream.codecLabel}` : ''}
                          {currentStream.bitrateKbps ? ` · ${currentStream.bitrateKbps} kbps` : ''}
                          {currentStream.sampleRateHz ? ` · ${formatSampleRate(currentStream.sampleRateHz)}` : ''}
                        </span>
                      </div>
                    )}
                  </div>
                  <span className="text-xs text-zinc-400 tabular-nums shrink-0">
                    {formatTime(currentTrack.durationSec)}
                  </span>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Далее ({upcoming.length})
                </span>
                {upcoming.length > 0 && (
                  <button
                    type="button"
                    onClick={clearUpcomingQueue}
                    className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Очистить
                  </button>
                )}
              </div>

              {upcoming.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500">
                  Очередь пуста. Добавьте треки через кнопку «+» или выберите плейлист.
                </div>
              ) : (
                <div className="space-y-1">
                  {upcoming.map(({ track, idx }) => (
                    <div
                      key={`${track.id}-${idx}`}
                      className="group flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.06] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => playFromQueueIndex(idx)}
                        className="relative w-10 h-10 rounded-lg overflow-hidden bg-zinc-800 shrink-0 cursor-pointer"
                      >
                        <img
                          src={getTrackThumbUrl(track)}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Play className="w-4 h-4 text-white fill-current" />
                        </div>
                      </button>

                      <div
                        onClick={() => playFromQueueIndex(idx)}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-medium text-zinc-100 truncate">
                          {track.title}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">{track.artist}</div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeFromQueue(idx)}
                        title="Удалить из очереди"
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
              Недавно проиграно
            </div>
            {history.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500">История пока пуста.</div>
            ) : (
              <div className="space-y-1">
                {history.map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => playTrack(track)}
                    className="w-full group flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.06] transition-colors text-left cursor-pointer"
                  >
                    <img
                      src={getTrackThumbUrl(track)}
                      alt={track.title}
                      className="w-10 h-10 rounded-lg object-cover bg-zinc-800 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-zinc-100 truncate">{track.title}</div>
                      <div className="text-[11px] text-zinc-400 truncate">{track.artist}</div>
                    </div>
                    <span className="text-[11px] text-zinc-500 tabular-nums">
                      {formatTime(track.durationSec)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
