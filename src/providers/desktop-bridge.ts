import type {
  HttpRequestOptions,
  HttpResponse,
  MediaKeyAction,
  PlatformBridge,
  YtmResolveRequest,
  YtmResolveResponse
} from '@core';

declare global {
  interface Window {
    enalNative?: {
      platform: 'desktop';
      httpRequest<T = unknown>(url: string, options?: HttpRequestOptions): Promise<HttpResponse<T>>;
      resolveYoutubeMusicStream(req: YtmResolveRequest): Promise<YtmResolveResponse>;
      toPlayableUrl?(streamUrl: string): string;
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
      resolveYoutubeMusicStream: (req) =>
        native.resolveYoutubeMusicStream(req).catch((e) => {
          throw cleanIpcError(e);
        }),
      toPlayableUrl: (streamUrl) =>
        native.toPlayableUrl ? native.toPlayableUrl(streamUrl) : streamUrl,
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
      return '0.1.0';
    }
  };
}
