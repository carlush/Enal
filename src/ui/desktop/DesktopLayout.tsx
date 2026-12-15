import React, { useState } from 'react';
import { useNavigation } from '../context/NavigationContext';
import { DonationsModal } from '../shared/DonationsModal';
import { ToastContainer } from '../shared/ToastContainer';
import { CinemaModeOverlay } from './CinemaModeOverlay';
import { PlayerBar } from './PlayerBar';
import { QueueDrawer } from './QueueDrawer';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { AlbumView } from './views/AlbumView';
import { ArtistView } from './views/ArtistView';
import { BrowseView } from './views/BrowseView';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { PlaylistView } from './views/PlaylistView';
import { PluginsView } from './views/PluginsView';
import { SearchView } from './views/SearchView';
import { SettingsView } from './views/SettingsView';

const DesktopRouter: React.FC = () => {
  const { route } = useNavigation();

  switch (route.view) {
    case 'home':
      return <HomeView />;
    case 'browse':
      return <BrowseView />;
    case 'search':
      return <SearchView />;
    case 'library':
      return <LibraryView initialTab={route.tab} />;
    case 'plugins':
      return <PluginsView />;
    case 'settings':
      return <SettingsView />;
    case 'album':
      return <AlbumView albumId={route.albumId} initialEditions={route.editions} />;
    case 'artist':
      return <ArtistView artistId={route.artistId} />;
    case 'playlist':
      return <PlaylistView playlistId={route.playlistId} />;
    default:
      return <HomeView />;
  }
};

export const DesktopLayout: React.FC = () => {
  const [donationsOpen, setDonationsOpen] = useState(false);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#09090d] text-zinc-100 overflow-hidden">
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar onOpenDonations={() => setDonationsOpen(true)} />

        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-gradient-to-b from-[#11121c] via-[#0b0b11] to-[#09090d]">
          <TopBar />

          {/* Основная область + боковая очередь строго под TopBar (не перекрывает правый верхний угол) */}
          <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
            <main className="flex-1 min-w-0 overflow-y-auto min-h-0">
              <DesktopRouter />
            </main>
            <QueueDrawer />
          </div>
        </div>
      </div>

      <PlayerBar />
      <CinemaModeOverlay />
      <ToastContainer />
      <DonationsModal open={donationsOpen} onClose={() => setDonationsOpen(false)} />
    </div>
  );
};
