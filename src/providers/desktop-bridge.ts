import type {
  AppSettings,
  DiagnosticsReport,
  EngineStatus,
  HiFiConnectionTestReport,
  HttpRequestOptions,
  HttpResponse,
  MediaKeyAction,
  PlatformBridge,
  SecretKeyName,
  SecretStatus,
  YtDlpResolveRequest,
  YtDlpResolveResponse
} from '@core';

declare global {
  interface Window {
    enalNative?: {
      platform: 'desktop';
      httpRequest<T = unknown>(url: string, options?: HttpRequestOptions): Promise<HttpResponse<T>>;
      resolveAudioWithEngine(req: YtDlpResolveRequest): Promise<YtDlpResolveResponse>;
      getSettings(): Promise<AppSettings>;
      saveSettings(settings: AppSettings): Promise<AppSettings>;
      getSecretStatus(): Promise<SecretStatus>;
      setSecret(key: SecretKeyName, value: string): Promise<SecretStatus>;
      clearSecret(key: SecretKeyName): Promise<SecretStatus>;
      testHiFiConnections(params?: {
        deezerArl?: string;
        hifiApiUrl?: string;
        hifiApiToken?: string;
      }): Promise<HiFiConnectionTestReport>;
      getEngineStatus(): Promise<EngineStatus>;
      updateAudioEngine(): Promise<EngineStatus>;
      clearAudioDiskCache(): Promise<EngineStatus>;
      runDiagnostics(): Promise<DiagnosticsReport>;
      onEngineStatus(callback: (status: EngineStatus) => void): () => void;
      openExternal(url: string): Promise<void>;
      getAppVersion(): Promise<string>;
      onMediaKey(callback: (action: MediaKeyAction) => void): () => void;
    };
  }
}

function cleanIpcError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  const cleaned = raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '');
  return new Error(cleaned);
}

export function createDesktopOrWebBridge(): PlatformBridge {
  const native = typeof window !== 'undefined' ? window.enalNative : undefined;

  if (native) {
    return {
      platform: 'desktop',
      httpRequest: <T = unknown>(url: string, options?: HttpRequestOptions) =>
        native.httpRequest<T>(url, options).catch((e) => {
          throw cleanIpcError(e);
        }),
      resolveAudioWithEngine: (req) =>
        native.resolveAudioWithEngine(req).catch((e) => {
          throw cleanIpcError(e);
        }),
      getSettings: () => native.getSettings(),
      saveSettings: (settings) =>
        native.saveSettings(settings).catch((e) => {
          throw cleanIpcError(e);
        }),
      getSecretStatus: () => native.getSecretStatus(),
      setSecret: (key, value) =>
        native.setSecret(key, value).catch((e) => {
          throw cleanIpcError(e);
        }),
      clearSecret: (key) =>
        native.clearSecret(key).catch((e) => {
          throw cleanIpcError(e);
        }),
      testHiFiConnections: (params) =>
        native.testHiFiConnections(params).catch((e) => {
          throw cleanIpcError(e);
        }),
      getEngineStatus: () => native.getEngineStatus(),
      updateAudioEngine: () =>
        native.updateAudioEngine().catch((e) => {
          throw cleanIpcError(e);
        }),
      clearAudioDiskCache: () => native.clearAudioDiskCache(),
      runDiagnostics: () => native.runDiagnostics(),
      onEngineStatus: (handler) => native.onEngineStatus(handler),
      openExternal: (url) => native.openExternal(url),
      getAppVersion: () => native.getAppVersion(),
      onMediaKey: (handler) => native.onMediaKey(handler)
    };
  }

  return {
    platform: 'web',
    async httpRequest<T = unknown>(url: string, options?: HttpRequestOptions): Promise<HttpResponse<T>> {
      const res = await fetch(url, {
        method: options?.method ?? 'GET',
        headers: options?.headers,
        body: options?.body
      });
      const data = (await res.json()) as T;
      return { status: res.status, ok: res.ok, data };
    },
    async openExternal(url: string): Promise<void> {
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    async getAppVersion(): Promise<string> {
      return '0.1.5';
    }
  };
}
