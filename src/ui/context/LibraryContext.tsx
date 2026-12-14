import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Playlist, Track } from '@core';

const LIKED_STORAGE_KEY = 'enal:library:liked:v1';
const PLAYLISTS_STORAGE_KEY = 'enal:library:playlists:v1';

interface LibraryContextValue {
  likedTracks: Track[];
  playlists: Playlist[];
  isLiked: (trackId: string) => boolean;
  toggleLike: (track: Track) => boolean;
  createPlaylist: (title: string) => Playlist;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => boolean;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const LibraryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [likedTracks, setLikedTracks] = useState<Track[]>(() =>
    readStorage<Track[]>(LIKED_STORAGE_KEY, [])
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    readStorage<Playlist[]>(PLAYLISTS_STORAGE_KEY, [])
  );

  useEffect(() => {
    try {
      localStorage.setItem(LIKED_STORAGE_KEY, JSON.stringify(likedTracks));
    } catch {
      // Ignore quota errors
    }
  }, [likedTracks]);

  useEffect(() => {
    try {
      localStorage.setItem(PLAYLISTS_STORAGE_KEY, JSON.stringify(playlists));
    } catch {
      // Ignore quota errors
    }
  }, [playlists]);

  const isLiked = useCallback(
    (trackId: string) => likedTracks.some((t) => t.id === trackId),
    [likedTracks]
  );

  const toggleLike = useCallback((track: Track): boolean => {
    let added = false;
    setLikedTracks((prev) => {
      const exists = prev.some((t) => t.id === track.id);
      if (exists) {
        added = false;
        return prev.filter((t) => t.id !== track.id);
      }
      added = true;
      return [track, ...prev];
    });
    return added;
  }, []);

  const createPlaylist = useCallback((title: string): Playlist => {
    const trimmed = title.trim() || 'Новый плейлист';
    const id = `local:${Date.now()}`;
    const playlist: Playlist = {
      id,
      sourceId: id,
      providerId: 'com.enal.library.local',
      title: trimmed,
      creator: 'Локальная медиатека',
      trackCount: 0,
      tracks: [],
      isLocal: true
    };
    setPlaylists((prev) => [playlist, ...prev]);
    return playlist;
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
  }, []);

  const addTrackToPlaylist = useCallback((playlistId: string, track: Track): boolean => {
    let added = false;
    setPlaylists((prev) =>
      prev.map((playlist) => {
        if (playlist.id !== playlistId) return playlist;
        const existing = playlist.tracks ?? [];
        if (existing.some((t) => t.id === track.id)) return playlist;
        added = true;
        const updatedTracks = [...existing, track];
        return {
          ...playlist,
          tracks: updatedTracks,
          trackCount: updatedTracks.length,
          coverMedium: playlist.coverMedium ?? track.coverMedium,
          coverLarge: playlist.coverLarge ?? track.coverLarge,
          coverXl: playlist.coverXl ?? track.coverXl
        };
      })
    );
    return added;
  }, []);

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((playlist) => {
        if (playlist.id !== playlistId) return playlist;
        const updatedTracks = (playlist.tracks ?? []).filter((t) => t.id !== trackId);
        return {
          ...playlist,
          tracks: updatedTracks,
          trackCount: updatedTracks.length
        };
      })
    );
  }, []);

  return (
    <LibraryContext.Provider
      value={{
        likedTracks,
        playlists,
        isLiked,
        toggleLike,
        createPlaylist,
        deletePlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
};

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary должен использоваться внутри LibraryProvider');
  return ctx;
}
