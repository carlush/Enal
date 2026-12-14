import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getPlatformBridge,
  type AppSettings,
  type DspPresetId,
  type EngineStatus
} from '@core';
import { getEnalRuntime } from '@providers/bootstrap';

const DEFAULT_SETTINGS: AppSettings = {
  proxy: { mode: 'system', customUrl: '' },
  browserCookies: 'off',
  audioQuality: 'max-opus',
  dspPreset: 'direct'
};

const DEFAULT_ENGINE_STATUS: EngineStatus = {
  installed: false,
  downloading: false,
  cacheSizeBytes: 0,
  cacheFilesCount: 0
};

interface SettingsContextValue {
  settings: AppSettings;
  engineStatus: EngineStatus;
  loading: boolean;
  saveSettings: (next: AppSettings) => Promise<AppSettings>;
  setDspPreset: (preset: DspPresetId) => Promise<void>;
  refreshEngineStatus: () => Promise<void>;
  updateAudioEngine: () => Promise<EngineStatus>;
  clearAudioCache: () => Promise<EngineStatus>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { streamResolver } = getEnalRuntime();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(DEFAULT_ENGINE_STATUS);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshEngineStatus = useCallback(async () => {
    const bridge = getPlatformBridge();
    if (!bridge.getEngineStatus) return;
    try {
      const st = await bridge.getEngineStatus();
      setEngineStatus(st);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const bridge = getPlatformBridge();

    Promise.all([
      bridge.getSettings ? bridge.getSettings() : Promise.resolve(DEFAULT_SETTINGS),
      bridge.getEngineStatus ? bridge.getEngineStatus() : Promise.resolve(DEFAULT_ENGINE_STATUS)
    ])
      .then(([loadedSettings, loadedEngine]) => {
        if (cancelled) return;
        setSettings(loadedSettings);
        setEngineStatus(loadedEngine);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    const unsub = bridge.onEngineStatus
      ? bridge.onEngineStatus((nextStatus) => {
          if (!cancelled) setEngineStatus(nextStatus);
        })
      : undefined;

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);

  const saveSettings = useCallback(
    async (next: AppSettings): Promise<AppSettings> => {
      const bridge = getPlatformBridge();
      const prev = settings;
      const saved = bridge.saveSettings ? await bridge.saveSettings(next) : next;
      setSettings(saved);

      if (
        prev.proxy.mode !== saved.proxy.mode ||
        prev.proxy.customUrl !== saved.proxy.customUrl ||
        prev.audioQuality !== saved.audioQuality
      ) {
        streamResolver.clearCache();
      }
      return saved;
    },
    [settings, streamResolver]
  );

  const setDspPreset = useCallback(
    async (preset: DspPresetId) => {
      await saveSettings({ ...settings, dspPreset: preset });
    },
    [saveSettings, settings]
  );

  const updateAudioEngine = useCallback(async (): Promise<EngineStatus> => {
    const bridge = getPlatformBridge();
    if (!bridge.updateAudioEngine) return engineStatus;
    const st = await bridge.updateAudioEngine();
    setEngineStatus(st);
    return st;
  }, [engineStatus]);

  const clearAudioCache = useCallback(async (): Promise<EngineStatus> => {
    const bridge = getPlatformBridge();
    streamResolver.clearCache();
    if (!bridge.clearAudioDiskCache) return engineStatus;
    const st = await bridge.clearAudioDiskCache();
    setEngineStatus(st);
    return st;
  }, [engineStatus, streamResolver]);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        engineStatus,
        loading,
        saveSettings,
        setDspPreset,
        refreshEngineStatus,
        updateAudioEngine,
        clearAudioCache
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings должен использоваться внутри SettingsProvider');
  return ctx;
}
