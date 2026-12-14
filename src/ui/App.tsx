import React, { useState } from 'react';
import { DonationsModal } from './components/DonationsModal';
import { PlayerBar } from './components/PlayerBar';
import { QueueDrawer } from './components/QueueDrawer';
import { Sidebar } from './components/Sidebar';
import { ToastContainer } from './components/ToastContainer';
import { TopBar } from './components/TopBar';
import { LibraryProvider } from './context/LibraryContext';
import { NavigationProvider, useNavigation } from './context/NavigationContext';
import { PlayerProvider } from './context/PlayerContext';
import { ToastProvider } from './context/ToastContext';
import { AlbumView } from './views/AlbumView';
import { ArtistView } from './views/ArtistView';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { PlaylistView } from './views/PlaylistView';
import { PluginsView } from './views/PluginsView';
import { SearchView } from './views/SearchView';
import { SettingsView } from './views/SettingsView';

const MainRouter: React.FC = () => {
  const { route } = useNavigation();

  switch (route.view) {
    case 'home':
      return <HomeView />;
    case 'search':
      return <SearchView />;
    case 'library':
      return <LibraryView initialTab={route.tab} />;
    case 'plugins':
      return <PluginsView />;
    case 'settings':
      return <SettingsView />;
    case 'album':
      return <AlbumView albumId={route.albumId} />;
    case 'artist':
      return <ArtistView artistId={route.artistId} />;
    case 'playlist':
      return <PlaylistView playlistId={route.playlistId} />;
    default:
      return <HomeView />;
  }
};

const EnalShell: React.FC = () => {
  const [donationsOpen, setDonationsOpen] = useState(false);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#09090d] text-zinc-100 overflow-hidden">
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar onOpenDonations={() => setDonationsOpen(true)} />

        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-gradient-to-b from-[#11121c] via-[#0b0b11] to-[#09090d]">
          <TopBar />
          <main className="flex-1 overflow-y-auto min-h-0">
            <MainRouter />
          </main>
        </div>
      </div>

      <PlayerBar />
      <QueueDrawer />
      <ToastContainer />
      <DonationsModal open={donationsOpen} onClose={() => setDonationsOpen(false)} />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ToastProvider>
      <LibraryProvider>
        <NavigationProvider>
          <PlayerProvider>
            <EnalShell />
          </PlayerProvider>
        </NavigationProvider>
      </LibraryProvider>
    </ToastProvider>
  );
};
