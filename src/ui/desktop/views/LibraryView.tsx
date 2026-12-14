import React, { useState } from 'react';
import { Heart, ListMusic, Music2, Play, Plus } from 'lucide-react';
import { getPlaylistHqUrl } from '@core';
import { useLibrary } from '../../context/LibraryContext';
import { useNavigation } from '../../context/NavigationContext';
import { usePlayer } from '../../context/PlayerContext';
import { useToast } from '../../context/ToastContext';
import { TrackRow } from '../../shared/TrackRow';

interface LibraryViewProps {
  initialTab?: 'liked' | 'playlists';
}

export const LibraryView: React.FC<LibraryViewProps> = ({ initialTab = 'liked' }) => {
  const { likedTracks, playlists, createPlaylist } = useLibrary();
  const { playTrack } = usePlayer();
  const { navigate } = useNavigation();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'liked' | 'playlists'>(initialTab);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState<string>('');

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newPlaylistTitle.trim();
    if (!title) return;
    const created = createPlaylist(title);
    setNewPlaylistTitle('');
    setTab('playlists');
    pushToast({
      type: 'success',
      title: `Создан плейлист «${created.title}»`
    });
  };

  return (
    <div className="p-6 pb-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Медиатека</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Локальная коллекция любимых треков и сохранённых плейлистов
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white/[0.05] p-1 rounded-full self-start">
          <button
            type="button"
            onClick={() => setTab('liked')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'liked' ? 'bg-[#10e8a0] text-zinc-950' : 'text-zinc-300 hover:text-white'
            }`}
          >
            Любимые ({likedTracks.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('playlists')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'playlists' ? 'bg-[#10e8a0] text-zinc-950' : 'text-zinc-300 hover:text-white'
            }`}
          >
            Плейлисты ({playlists.length})
          </button>
        </div>
      </div>

      {tab === 'liked' ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between p-5 rounded-2xl bg-gradient-to-r from-[#10e8a0]/15 via-[#06b6d4]/10 to-transparent border border-white/[0.08]">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#10e8a0] to-[#06b6d4] flex items-center justify-center shadow-lg">
                <Heart className="w-7 h-7 text-zinc-950 fill-current" />
              </div>
              <div>
                <div className="text-lg font-bold text-white">Любимые треки</div>
                <div className="text-xs text-zinc-300">{likedTracks.length} треков в коллекции</div>
              </div>
            </div>

            {likedTracks.length > 0 && (
              <button
                type="button"
                onClick={() => playTrack(likedTracks[0], likedTracks)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Слушать всё
              </button>
            )}
          </div>

          {likedTracks.length === 0 ? (
            <div className="py-14 text-center rounded-2xl border border-dashed border-white/[0.08]">
              <Heart className="w-9 h-9 text-zinc-600 mx-auto mb-2" />
              <div className="text-sm font-medium text-zinc-300">Список любимых пока пуст</div>
              <p className="text-xs text-zinc-500 mt-1">
                Нажмите на сердечко у любого трека в подборках или поиске, чтобы сохранить его здесь.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {likedTracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  contextList={likedTracks}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-6">
          <form onSubmit={handleCreatePlaylist} className="flex items-center gap-2 max-w-md">
            <input
              type="text"
              value={newPlaylistTitle}
              onChange={(e) => setNewPlaylistTitle(e.target.value)}
              placeholder="Название нового плейлиста..."
              className="flex-1 h-10 px-4 rounded-xl bg-white/[0.06] border border-white/[0.08] focus:border-[#10e8a0]/45 text-sm text-white placeholder:text-zinc-500 outline-none"
            />
            <button
              type="submit"
              className="h-10 px-4 rounded-xl bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Создать
            </button>
          </form>

          {playlists.length === 0 ? (
            <div className="py-14 text-center rounded-2xl border border-dashed border-white/[0.08]">
              <ListMusic className="w-9 h-9 text-zinc-600 mx-auto mb-2" />
              <div className="text-sm font-medium text-zinc-300">Нет локальных плейлистов</div>
              <p className="text-xs text-zinc-500 mt-1">
                Создайте плейлист выше или сохраните персональный микс с Главной.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {playlists.map((pl) => {
                const cover = getPlaylistHqUrl(pl);
                return (
                  <div
                    key={pl.id}
                    onClick={() => navigate({ view: 'playlist', playlistId: pl.id })}
                    className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] transition-all cursor-pointer"
                  >
                    <div className="aspect-square rounded-xl bg-zinc-800 overflow-hidden mb-3 flex items-center justify-center">
                      {cover ? (
                        <img
                          src={cover}
                          alt={pl.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music2 className="w-10 h-10 text-zinc-600" />
                      )}
                    </div>
                    <div className="text-sm font-semibold text-white truncate">{pl.title}</div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      {pl.tracks?.length ?? 0} треков
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
