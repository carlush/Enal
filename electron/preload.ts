import { contextBridge, ipcRenderer } from 'electron';
import type {
  HttpRequestOptions,
  HttpResponse,
  MediaKeyAction,
  ProxySettings,
  ProxyTestResult,
  SoundCloudResolveRequest,
  SoundCloudResolveResponse,
  YtmResolveRequest,
  YtmResolveResponse
} from '../src/core/types';

export interface EnalNativeApi {
  readonly platform: 'desktop';
  httpRequest<T = unknown>(url: string, options?: HttpRequestOptions): Promise<HttpResponse<T>>;
  resolveYoutubeMusicStream(req: YtmResolveRequest): Promise<YtmResolveResponse>;
  resolveSoundCloudStream(req: SoundCloudResolveRequest): Promise<SoundCloudResolveResponse>;
  toPlayableUrl(streamUrl: string): string;
  getProxySettings(): Promise<ProxySettings>;
  setProxySettings(settings: ProxySettings): Promise<ProxySettings>;
  testYoutubeMusicConnection(): Promise<ProxyTestResult>;
  openExternal(url: string): Promise<void>;
  getAppVersion(): Promise<string>;
  onMediaKey(callback: (action: MediaKeyAction) => void): () => void;
}

let cachedProxyBaseUrl: string | null = null;
function getProxyBaseUrl(): string | null {
  if (!cachedProxyBaseUrl) {
    cachedProxyBaseUrl = ipcRenderer.sendSync('enal:get-proxy-url-sync') as string | null;
  }
  return cachedProxyBaseUrl;
}

const nativeApi: EnalNativeApi = {
  platform: 'desktop',
  httpRequest: (url, options) => ipcRenderer.invoke('enal:http-request', url, options),
  resolveYoutubeMusicStream: (req) => ipcRenderer.invoke('enal:ytm-resolve', req),
  resolveSoundCloudStream: (req) => ipcRenderer.invoke('enal:sc-resolve', req),
  toPlayableUrl: (streamUrl) => {
    const base = getProxyBaseUrl();
    if (!base || !streamUrl.includes('googlevideo.com')) {
      return streamUrl;
    }
    return `${base}/audio?url=${encodeURIComponent(streamUrl)}`;
  },
  getProxySettings: () => ipcRenderer.invoke('enal:get-proxy-settings'),
  setProxySettings: (settings) => ipcRenderer.invoke('enal:set-proxy-settings', settings),
  testYoutubeMusicConnection: () => ipcRenderer.invoke('enal:test-ytm-connection'),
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
