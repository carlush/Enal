import React, { useEffect, useRef, useState } from 'react';
import { Disc3, Loader2, Play, Search, Sparkles } from 'lucide-react';
import type { SearchResults } from '@core';
import { getEnalRuntime } from '@providers/bootstrap';
import { TrackRow } from '../components/TrackRow';
import { useNavigation } from '../context/NavigationContext';
import { usePlayer } from '../context/PlayerContext';

type SearchTab = 'all' | 'tracks' | 'artists' | 'albums';

const QUICK_SUGGESTIONS = [
  'Daft Punk',
  'The Weeknd',
  'Кино',
  'Linkin Park',
  'Dua Lipa',
  'M83',
  'Lofi Beats'
];

export const SearchView: React.FC = () => {
  const { searchQuery, setSearchQuery, navigate } = useNavigation();
  const { playTrack } = usePlayer();
  const { registry } = getEnalRuntime();

  const [tab, setTab] = useState<SearchTab>('all');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const reqIdRef = useRef<number>(0);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) {
      setResults(null);
      setLoading(false);
      setError(null);
      return;
    }

    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);

    const timer = setTimeout(() => {
      const provider = registry.getPrimaryMetadataProvider();
      if (!provider) {
        if (reqId === reqIdRef.current) {
          setError('Провайдер метаданных отключён в разделе «Плагины».');
          setLoading(false);
        }
        return;
      }

      provider
        .searchAll(query, 20)
        .then((res) => {
          if (reqId !== reqIdRef.current) return;
          setResults(res);
          setLoading(false);
        })
        .catch((err) => {
          if (reqId !== reqIdRef.current) return;
          setError(err instanceof Error ? err.message : 'Ошибка поиска');
          setLoading(false);
        });
    }, 350);

    return () => clearTimeout(timer);
  }, [searchQuery, registry]);

  const trimmed = searchQuery.trim();

  if (!trimmed) {
    return (
      <div className="p-6 max-w-4xl">
        <div className="rounded-2xl bg-gradient-to-br from-[#141926] to-[#0f1018] border border-white/[0.07] p-7">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#10e8a0]/15 border border-[#10e8a0]/25 flex items-center justify-center">
              <Search className="w-5 h-5 text-[#10e8a0]" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Живой поиск музыки</h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                Введите название трека, артиста или альбома в строку поиска выше
              </p>
            </div>
          </div>

          <div className="mt-6">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-3">
              Попробуйте поискать
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK_SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSearchQuery(item)}
                  className="px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-[#10e8a0]/20 hover:text-[#10e8a0] border border-white/[0.06] text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: SearchTab; label: string }> = [
    { id: 'all', label: 'Все' },
    { id: 'tracks', label: `Треки (${results?.tracks.length ?? 0})` },
    { id: 'artists', label: `Исполнители (${results?.artists.length ?? 0})` },
    { id: 'albums', label: `Альбомы (${results?.albums.length ?? 0})` }
  ];

  const topTrack = results?.tracks[0];
  const hasAnyResults =
    (results?.tracks.length ?? 0) > 0 ||
    (results?.artists.length ?? 0) > 0 ||
    (results?.albums.length ?? 0) > 0;

  return (
    <div className="p-6 pb-10 space-y-6">
      {/* Фильтры */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-zinc-950'
                  : 'bg-white/[0.07] text-zinc-300 hover:bg-white/[0.13]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-xs text-[#10e8a0]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Поиск в Deezer...
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">
          {error}
        </div>
      )}

      {!loading && results && !hasAnyResults && (
        <div className="py-16 text-center">
          <Disc3 className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
          <div className="text-base font-semibold text-white">Ничего не найдено</div>
          <p className="text-xs text-zinc-400 mt-1">
            По запросу «{trimmed}» в Deezer ничего не найдено. Проверьте написание.
          </p>
        </div>
      )}

      {results && hasAnyResults && (
        <div className="space-y-8">
          {/* Лучший результат + Треки */}
          {(tab === 'all' || tab === 'tracks') && results.tracks.length > 0 && (
            <div className={tab === 'all' && topTrack ? 'grid lg:grid-cols-[320px_1fr] gap-6' : ''}>
              {tab === 'all' && topTrack && (
                <div>
                  <h2 className="text-lg font-bold text-white mb-3">Лучший результат</h2>
                  <div
                    onClick={() => playTrack(topTrack, results.tracks)}
                    className="group relative p-5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.07] transition-all cursor-pointer"
                  >
                    <img
                      src={topTrack.coverLarge || topTrack.coverMedium}
                      alt={topTrack.title}
                      className="w-24 h-24 rounded-xl object-cover shadow-lg"
                    />
                    <div className="mt-4">
                      <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#10e8a0] uppercase tracking-wider">
                        <Sparkles className="w-3 h-3" />
                        Трек
                      </div>
                      <div className="text-xl font-bold text-white truncate mt-1">
                        {topTrack.title}
                      </div>
                      <div className="text-sm text-zinc-400 truncate mt-0.5">{topTrack.artist}</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playTrack(topTrack, results.tracks);
                      }}
                      className="absolute right-5 bottom-5 w-12 h-12 rounded-full bg-[#10e8a0] text-zinc-950 flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all hover:scale-105 cursor-pointer"
                    >
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </button>
                  </div>
                </div>
              )}

              <div>
                <h2 className="text-lg font-bold text-white mb-3">Треки</h2>
                <div className="space-y-1">
                  {(tab === 'all' ? results.tracks.slice(0, 6) : results.tracks).map(
                    (track, idx) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        index={idx}
                        contextList={results.tracks}
                      />
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Артисты */}
          {(tab === 'all' || tab === 'artists') && results.artists.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-white mb-3">Исполнители</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {results.artists.map((artist) => (
                  <div
                    key={artist.id}
                    onClick={() => navigate({ view: 'artist', artistId: artist.id })}
                    className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] transition-all cursor-pointer text-center"
                  >
                    <div className="aspect-square rounded-full overflow-hidden bg-zinc-800 mb-3 shadow-lg">
                      <img
                        src={artist.pictureLarge || artist.pictureMedium}
                        alt={artist.name}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="text-sm font-semibold text-white truncate">{artist.name}</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">Исполнитель</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Альбомы */}
          {(tab === 'all' || tab === 'albums') && results.albums.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-white mb-3">Альбомы</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {results.albums.map((album) => (
                  <div
                    key={album.id}
                    onClick={() => navigate({ view: 'album', albumId: album.id })}
                    className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] transition-all cursor-pointer"
                  >
                    <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-3 shadow-lg">
                      <img
                        src={album.coverLarge || album.coverMedium}
                        alt={album.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                      />
                    </div>
                    <div className="text-sm font-semibold text-white truncate">{album.title}</div>
                    <div className="text-xs text-zinc-400 truncate mt-0.5">{album.artist}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
