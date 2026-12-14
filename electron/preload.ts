import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  DiagnosticsReport,
  EngineStatus,
  HttpRequestOptions,
  HttpResponse,
  MediaKeyAction,
  YtDlpResolveRequest,
  YtDlpResolveResponse
} from '../src/core/types';

export interface EnalNativeApi {
  readonly platform: 'desktop';
  httpRequest<T = unknown>(url: string, options?: HttpRequestOptions): Promise<HttpResponse<T>>;
  resolveAudioWithEngine(req: YtDlpResolveRequest): Promise<YtDlpResolveResponse>;
  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<AppSettings>;
  getEngineStatus(): Promise<EngineStatus>;
  updateAudioEngine(): Promise<EngineStatus>;
  clearAudioDiskCache(): Promise<EngineStatus>;
  runDiagnostics(): Promise<DiagnosticsReport>;
  onEngineStatus(callback: (status: EngineStatus) => void): () => void;
  openExternal(url: string): Promise<void>;
  getAppVersion(): Promise<string>;
  onMediaKey(callback: (action: MediaKeyAction) => void): () => void;
}

const nativeApi: EnalNativeApi = {
  platform: 'desktop',
  httpRequest: (url, options) => ipcRenderer.invoke('enal:http-request', url, options),
  resolveAudioWithEngine: (req) => ipcRenderer.invoke('enal:ytdlp-resolve', req),
  getSettings: () => ipcRenderer.invoke('enal:get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('enal:save-settings', settings),
  getEngineStatus: () => ipcRenderer.invoke('enal:engine-status-get'),
  updateAudioEngine: () => ipcRenderer.invoke('enal:engine-update'),
  clearAudioDiskCache: () => ipcRenderer.invoke('enal:audio-cache-clear'),
  runDiagnostics: () => ipcRenderer.invoke('enal:run-diagnostics'),
  onEngineStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: EngineStatus) => {
      callback(status);
    };
    ipcRenderer.on('enal:engine-status', listener);
    return () => {
      ipcRenderer.removeListener('enal:engine-status', listener);
    };
  },
  openExternal: (url) => ipcRenderer.invoke('enal:open-external', url),
  getAppVersion: () => ipcRenderer.invoke('enal:app-version'),
  onMediaKey: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, action: MediaKeyAction) => {
      callback(action);
    };
    ipcRenderer.on('enal:media-key', listener);
    return () => {
      ipcRenderer.removeListener('enal:media-key', listener);
    };
  }
};

contextBridge.exposeInMainWorld('enalNative', nativeApi);
