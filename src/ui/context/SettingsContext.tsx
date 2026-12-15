import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getPlatformBridge,
  type AppSettings,
  type DspPresetId,
  type EngineStatus,
  type HiFiConnectionTestReport,
  type SecretKeyName,
  type SecretStatus
} from '@core';
import { getEnalRuntime } from '@providers/bootstrap';

const DEFAULT_SETTINGS: AppSettings = {
  proxy: { mode: 'system', customUrl: '' },
  browserCookies: 'off',
  audioQuality: 'lossless',
  dspPreset: 'direct',
  hifiApiUrl: '',
  enableDeezerHifi: true,
  enableCustomHifi: true
};

const DEFAULT_SECRET_STATUS: SecretStatus = {
  hasDeezerArl: false,
  hasHifiApiToken: false,
  encryptionAvailable: false
};

const DEFAULT_ENGINE_STATUS: EngineStatus = {
  installed: false,
  downloading: false,
  cacheSizeBytes: 0,
  cacheFilesCount: 0
};

interface SettingsContextValue {
  settings: AppSettings;
  secretStatus: SecretStatus;
  engineStatus: EngineStatus;
  loading: boolean;
  saveSettings: (next: AppSettings) => Promise<AppSettings>;
  saveSecret: (key: SecretKeyName, value: string) => Promise<SecretStatus>;
  clearSecret: (key: SecretKeyName) => Promise<SecretStatus>;
  testHiFiConnections: (params?: {
    deezerArl?: string;
    hifiApiUrl?: string;
    hifiApiToken?: string;
  }) => Promise<HiFiConnectionTestReport | null>;
  setDspPreset: (preset: DspPresetId) => Promise<void>;
  refreshEngineStatus: () => Promise<void>;
  updateAudioEngine: () => Promise<EngineStatus>;
  clearAudioCache: () => Promise<EngineStatus>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { streamResolver, updateHiFiRuntimeState } = getEnalRuntime();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [secretStatus, setSecretStatus] = useState<SecretStatus>(DEFAULT_SECRET_STATUS);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(DEFAULT_ENGINE_STATUS);
  const [loading, setLoading] = useState<boolean>(true);

  const syncRuntime = useCallback(
    (s: AppSettings, sec: SecretStatus) => {
      updateHiFiRuntimeState({
        audioQuality: s.audioQuality,
        enableDeezerHifi: s.enableDeezerHifi,
        enableCustomHifi: s.enableCustomHifi,
        hifiApiUrl: s.hifiApiUrl,
        hasDeezerArl: sec.hasDeezerArl
      });
    },
    [updateHiFiRuntimeState]
  );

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
      bridge.getEngineStatus ? bridge.getEngineStatus() : Promise.resolve(DEFAULT_ENGINE_STATUS),
      bridge.getSecretStatus ? bridge.getSecretStatus() : Promise.resolve(DEFAULT_SECRET_STATUS)
    ])
      .then(([loadedSettings, loadedEngine, loadedSecrets]) => {
        if (cancelled) return;
        setSettings(loadedSettings);
        setEngineStatus(loadedEngine);
        setSecretStatus(loadedSecrets);
        syncRuntime(loadedSettings, loadedSecrets);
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
  }, [syncRuntime]);

  const saveSettings = useCallback(
    async (next: AppSettings): Promise<AppSettings> => {
      const bridge = getPlatformBridge();
      const prev = settings;
      const saved = bridge.saveSettings ? await bridge.saveSettings(next) : next;
      setSettings(saved);
      syncRuntime(saved, secretStatus);

      if (
        prev.proxy.mode !== saved.proxy.mode ||
        prev.proxy.customUrl !== saved.proxy.customUrl ||
        prev.audioQuality !== saved.audioQuality ||
        prev.hifiApiUrl !== saved.hifiApiUrl ||
        prev.enableDeezerHifi !== saved.enableDeezerHifi ||
        prev.enableCustomHifi !== saved.enableCustomHifi
      ) {
        streamResolver.clearCache();
      }
      return saved;
    },
    [secretStatus, settings, streamResolver, syncRuntime]
  );

  const saveSecret = useCallback(
    async (key: SecretKeyName, value: string): Promise<SecretStatus> => {
      const bridge = getPlatformBridge();
      if (!bridge.setSecret) return secretStatus;
      const nextStatus = await bridge.setSecret(key, value);
      setSecretStatus(nextStatus);
      syncRuntime(settings, nextStatus);
      streamResolver.clearCache();
      return nextStatus;
    },
    [secretStatus, settings, streamResolver, syncRuntime]
  );

  const clearSecret = useCallback(
    async (key: SecretKeyName): Promise<SecretStatus> => {
      const bridge = getPlatformBridge();
      if (!bridge.clearSecret) return secretStatus;
      const nextStatus = await bridge.clearSecret(key);
      setSecretStatus(nextStatus);
      syncRuntime(settings, nextStatus);
      streamResolver.clearCache();
      return nextStatus;
    },
    [secretStatus, settings, streamResolver, syncRuntime]
  );

  const testHiFiConnections = useCallback(
    async (params?: {
      deezerArl?: string;
      hifiApiUrl?: string;
      hifiApiToken?: string;
    }): Promise<HiFiConnectionTestReport | null> => {
      const bridge = getPlatformBridge();
      if (!bridge.testHiFiConnections) return null;
      return bridge.testHiFiConnections(params);
    },
    []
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
        secretStatus,
        engineStatus,
        loading,
        saveSettings,
        saveSecret,
        clearSecret,
        testHiFiConnections,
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
