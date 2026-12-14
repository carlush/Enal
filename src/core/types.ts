export interface ArtistRef {
  id?: string;
  name: string;
}

export interface Track {
  id: string;
  sourceId: string;
  providerId: string;
  title: string;
  artist: string;
  artistId?: string;
  artists?: ArtistRef[];
  album?: string;
  albumId?: string;
  durationSec: number;
  coverSmall?: string;
  coverMedium?: string;
  coverLarge?: string;
  coverXl?: string;
  explicit?: boolean;
  rank?: number;
  trackNumber?: number;
  previewUrl?: string;
  externalUrl?: string;
}

export interface Album {
  id: string;
  sourceId: string;
  providerId: string;
  title: string;
  artist: string;
  artistId?: string;
  coverSmall?: string;
  coverMedium?: string;
  coverLarge?: string;
  coverXl?: string;
  releaseDate?: string;
  trackCount?: number;
  durationSec?: number;
  genre?: string;
  fans?: number;
  tracks?: Track[];
}

export interface Artist {
  id: string;
  sourceId: string;
  providerId: string;
  name: string;
  pictureSmall?: string;
  pictureMedium?: string;
  pictureLarge?: string;
  pictureXl?: string;
  fans?: number;
  albumCount?: number;
}

export interface Playlist {
  id: string;
  sourceId: string;
  providerId: string;
  title: string;
  description?: string;
  creator?: string;
  coverSmall?: string;
  coverMedium?: string;
  coverLarge?: string;
  coverXl?: string;
  trackCount?: number;
  tracks?: Track[];
  isLocal?: boolean;
}

export interface SearchResults {
  tracks: Track[];
  artists: Artist[];
  albums: Album[];
}

export interface ChartData {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
}

export interface ResolvedStream {
  trackId: string;
  providerId: string;
  providerName?: string;
  streamUrl: string;
  mimeType: string;
  isHls?: boolean;
  bitrateKbps?: number;
  codec?: string;
  sourceVideoId?: string;
  matchedTitle?: string;
  matchedArtist?: string;
  matchedDurationSec?: number;
  matchScore?: number;
  matchLabel?: string;
  resolvedAt: number;
  expiresAt: number;
  fromCache?: boolean;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type PlaybackStatus = 'idle' | 'resolving' | 'buffering' | 'playing' | 'paused' | 'error';

export type MediaKeyAction = 'play-pause' | 'next' | 'previous' | 'stop';

export interface ToastItem {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message?: string;
}

export interface HttpRequestOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface HttpResponse<T = unknown> {
  status: number;
  ok: boolean;
  data: T;
}

export interface YtmResolveRequest {
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  forceRefresh?: boolean;
  preferredVideoId?: string;
}

export interface YtmResolveResponse {
  streamUrl: string;
  mimeType: string;
  bitrateKbps?: number;
  codec?: string;
  videoId: string;
  matchedTitle: string;
  matchedArtist: string;
  matchedDurationSec: number;
  matchScore: number;
  matchLabel: string;
  expiresAt: number;
}

export interface SoundCloudResolveRequest {
  title: string;
  artist: string;
  durationSec: number;
}

export interface SoundCloudResolveResponse {
  streamUrl: string;
  mimeType: string;
  bitrateKbps?: number;
  isHls: boolean;
  sourceId: string;
  matchedTitle: string;
  matchedArtist: string;
  matchedDurationSec: number;
  matchScore: number;
  matchLabel: string;
  expiresAt: number;
}

export type ProxyMode = 'system' | 'direct' | 'custom';

export interface ProxySettings {
  mode: ProxyMode;
  customUrl: string;
}

export interface ProxyTestResult {
  ok: boolean;
  latencyMs: number;
  statusText: string;
  detail?: string;
}

/**
 * Платформенный мост (Desktop Electron / Android Capacitor / Web).
 * Ядро и UI используют только этот интерфейс, не привязываясь к Electron напрямую.
 */
export interface PlatformBridge {
  readonly platform: 'desktop' | 'android' | 'web';
  httpRequest<T = unknown>(url: string, options?: HttpRequestOptions): Promise<HttpResponse<T>>;
  resolveYoutubeMusicStream?(req: YtmResolveRequest): Promise<YtmResolveResponse>;
  resolveSoundCloudStream?(req: SoundCloudResolveRequest): Promise<SoundCloudResolveResponse>;
  toPlayableUrl?(streamUrl: string): string;
  getProxySettings?(): Promise<ProxySettings>;
  setProxySettings?(settings: ProxySettings): Promise<ProxySettings>;
  testYoutubeMusicConnection?(): Promise<ProxyTestResult>;
  openExternal(url: string): Promise<void>;
  getAppVersion(): Promise<string>;
  onMediaKey?(handler: (action: MediaKeyAction) => void): () => void;
}
