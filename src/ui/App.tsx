import React from 'react';
import { getPlatformBridge } from '@core';
import { LibraryProvider } from './context/LibraryContext';
import { NavigationProvider } from './context/NavigationContext';
import { PlayerProvider } from './context/PlayerContext';
import { SettingsProvider } from './context/SettingsContext';
import { ToastProvider } from './context/ToastContext';
import { DesktopLayout } from './desktop/DesktopLayout';

/**
 * Точка переключения платформенного UI.
 * Для ПК используется src/ui/desktop/DesktopLayout, а в v0.3.0 рядом
 * подключается тач-интерфейс src/ui/mobile/ на тех же ядре и контекстах.
 */
const PlatformUiShell: React.FC = () => {
  const bridge = getPlatformBridge();
  if (bridge.platform === 'android') {
    // Задел под src/ui/mobile/ (на v0.1.1 отдаёт DesktopLayout как fallback)
    return <DesktopLayout />;
  }
  return <DesktopLayout />;
};

export const App: React.FC = () => {
  return (
    <ToastProvider>
      <SettingsProvider>
        <LibraryProvider>
          <NavigationProvider>
            <PlayerProvider>
              <PlatformUiShell />
            </PlayerProvider>
          </NavigationProvider>
        </LibraryProvider>
      </SettingsProvider>
    </ToastProvider>
  );
};
