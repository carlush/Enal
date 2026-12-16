import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getPlatformBridge,
  type AppSettings,
  type DspPresetId,
  type HiFiConnectionTestReport,
  type SecretKeyName,
  type SecretStatus
} from '@core';
import { getEnalRuntime } from '@providers/bootstrap';

const DEFAULT_SETTINGS: AppSettings = {
  proxy: { mode: 'system', customUrl: '' },
  audioQuality: 'lossless',
  dspPreset: 'direct',
  hifiApiUrl: '',
  enableCustomHifi: true
};

const DEFAULT_SECRET_STATUS: SecretStatus = {
  hasHifiApiToken: false,
  encryptionAvailable: false
};

interface SettingsContextValue {
  settings: AppSettings;
  secretStatus: SecretStatus;
  appVersion: string;
  loading: boolean;
  saveSettings: (next: AppSettings) => Promise<AppSettings>;
  saveSecret: (key: SecretKeyName, value: string) => Promise<SecretStatus>;
  clearSecret: (key: SecretKeyName) => Promise<SecretStatus>;
  testHiFiConnections: (params?: {
    hifiApiUrl?: string;
    hifiApiToken?: string;
  }) => Promise<HiFiConnectionTestReport | null>;
  setDspPreset: (preset: DspPresetId) => Promise<void>;
  clearAudioCache: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { streamResolver, updateHiFiRuntimeState } = getEnalRuntime();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [secretStatus, setSecretStatus] = useState<SecretStatus>(DEFAULT_SECRET_STATUS);
  const [appVersion, setAppVersion] = useState<string>('0.2.0');
  const [loading, setLoading] = useState<boolean>(true);

  const syncRuntime = useCallback(
    (s: AppSettings) => {
      updateHiFiRuntimeState({
        audioQuality: s.audioQuality,
        enableCustomHifi: s.enableCustomHifi,
        hifiApiUrl: s.hifiApiUrl
      });
    },
    [updateHiFiRuntimeState]
  );

  useEffect(() => {
    let cancelled = false;
    const bridge = getPlatformBridge();

    Promise.all([
      bridge.getSettings ? bridge.getSettings() : Promise.resolve(DEFAULT_SETTINGS),
      bridge.getSecretStatus ? bridge.getSecretStatus() : Promise.resolve(DEFAULT_SECRET_STATUS),
      bridge.getAppVersion().catch(() => '0.2.0')
    ])
      .then(([loadedSettings, loadedSecrets, ver]) => {
        if (cancelled) return;
        setSettings(loadedSettings);
        setSecretStatus(loadedSecrets);
        if (ver) setAppVersion(ver.replace(/^v/i, ''));
        syncRuntime(loadedSettings);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [syncRuntime]);

  const saveSettings = useCallback(
    async (next: AppSettings): Promise<AppSettings> => {
      const bridge = getPlatformBridge();
      const prev = settings;
      const saved = bridge.saveSettings ? await bridge.saveSettings(next) : next;
      setSettings(saved);
      syncRuntime(saved);

      if (
        prev.proxy.mode !== saved.proxy.mode ||
        prev.proxy.customUrl !== saved.proxy.customUrl ||
        prev.audioQuality !== saved.audioQuality ||
        prev.hifiApiUrl !== saved.hifiApiUrl ||
        prev.enableCustomHifi !== saved.enableCustomHifi
      ) {
        streamResolver.clearCache();
      }
      return saved;
    },
    [settings, streamResolver, syncRuntime]
  );

  const saveSecret = useCallback(
    async (key: SecretKeyName, value: string): Promise<SecretStatus> => {
      const bridge = getPlatformBridge();
      if (!bridge.setSecret) return secretStatus;
      const nextStatus = await bridge.setSecret(key, value);
      setSecretStatus(nextStatus);
      syncRuntime(settings);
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
      syncRuntime(settings);
      streamResolver.clearCache();
      return nextStatus;
    },
    [secretStatus, settings, streamResolver, syncRuntime]
  );

  const testHiFiConnections = useCallback(
    async (params?: {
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

  const clearAudioCache = useCallback(async (): Promise<void> => {
    const bridge = getPlatformBridge();
    streamResolver.clearCache();
    if (bridge.clearAudioCache) {
      await bridge.clearAudioCache();
    }
  }, [streamResolver]);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        secretStatus,
        appVersion,
        loading,
        saveSettings,
        saveSecret,
        clearSecret,
        testHiFiConnections,
        setDspPreset,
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
