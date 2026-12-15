import React, { createContext, useCallback, useContext, useState } from 'react';
import type { Album } from '@core';

export type AppRoute =
  | { view: 'home' }
  | { view: 'browse'; genreId?: string; genreName?: string }
  | { view: 'search'; initialQuery?: string }
  | { view: 'library'; tab?: 'liked' | 'playlists' }
  | { view: 'plugins' }
  | { view: 'settings' }
  | { view: 'album'; albumId: string; editions?: Album[] }
  | { view: 'artist'; artistId: string }
  | { view: 'playlist'; playlistId: string };

interface NavigationContextValue {
  route: AppRoute;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  navigate: (next: AppRoute) => void;
  goBack: () => void;
  goForward: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

function routesEqual(a: AppRoute, b: AppRoute): boolean {
  if (a.view !== b.view) return false;
  if (a.view === 'album' && b.view === 'album') return a.albumId === b.albumId;
  if (a.view === 'artist' && b.view === 'artist') return a.artistId === b.artistId;
  if (a.view === 'playlist' && b.view === 'playlist') return a.playlistId === b.playlistId;
  if (a.view === 'library' && b.view === 'library') return a.tab === b.tab;
  if (a.view === 'browse' && b.view === 'browse') return a.genreId === b.genreId;
  return true;
}

export const NavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [history, setHistory] = useState<AppRoute[]>([{ view: 'home' }]);
  const [index, setIndex] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const route = history[index] ?? { view: 'home' };

  const navigate = useCallback(
    (next: AppRoute) => {
      if (next.view === 'search' && typeof next.initialQuery === 'string') {
        setSearchQuery(next.initialQuery);
      }
      setHistory((prev) => {
        const current = prev[index];
        if (current && routesEqual(current, next)) {
          return prev;
        }
        const sliced = prev.slice(0, index + 1);
        const updated = [...sliced, next];
        setIndex(updated.length - 1);
        return updated;
      });
    },
    [index]
  );

  const goBack = useCallback(() => {
    setIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const goForward = useCallback(() => {
    setIndex((prev) => Math.min(history.length - 1, prev + 1));
  }, [history.length]);

  return (
    <NavigationContext.Provider
      value={{
        route,
        searchQuery,
        setSearchQuery,
        navigate,
        goBack,
        goForward,
        canGoBack: index > 0,
        canGoForward: index < history.length - 1
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
};

export function useNavigation(): NavigationContextValue {
  const ctx = useContext(NavigationContext);
  if (!ctx) throw new Error('useNavigation должен использоваться внутри NavigationProvider');
  return ctx;
}
