export interface ArtistRef {
  id?: string;
  name: string;
}

export interface ArtworkSet {
  /** 250–500 px: для строк треков, мини-плеера и очереди */
  thumb?: string;
  /** 1000–1800 px: для карточек альбомов, плейлистов и шапок */
  hq?: string;
  /** 3000–4000 px: для полноэкранного Cinema Mode («Сейчас играет») */
  ultra?: string;
}

export interface Track {
  id: string;
  sourceId: string;
  providerId: string;
  videoId?: string;
  canonicalId?: string;
  title: string;
  artist: string;
  artistId?: string;
  artists?: ArtistRef[];
  album?: string;
  albumId?: string;
  durationSec: number;
  artwork?: ArtworkSet;
  coverSmall?: string;
  coverMedium?: string;
  coverLarge?: string;
  coverXl?: string;
  explicit?: boolean;
  rank?: number;
  trackNumber?: number;
  isrc?: string;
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
  artwork?: ArtworkSet;
  coverSmall?: string;
  coverMedium?: string;
  coverLarge?: string;
  coverXl?: string;
  releaseDate?: string;
  trackCount?: number;
  durationSec?: number;
  genre?: string;
  fans?: number;
  explicit?: boolean;
  recordType?: 'album' | 'ep' | 'single' | 'compile' | string;
  originalReleaseYear?: number;
  canonicalGroupTitle?: string;
  category?: 'album' | 'single' | 'compilation' | 'live_remix';
  editions?: Album[];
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

export interface Genre {
  id: string;
  name: string;
  pictureSmall?: string;
  pictureMedium?: string;
  pictureLarge?: string;
  pictureXl?: string;
}

export interface Playlist {
  id: string;
  sourceId: string;
  providerId: string;
  title: string;
  description?: string;
  reason?: string;
  creator?: string;
  coverSmall?: string;
  coverMedium?: string;
  coverLarge?: string;
  coverXl?: string;
  collageCovers?: string[];
  trackCount?: number;
  tracks?: Track[];
  isLocal?: boolean;
  isGenerated?: boolean;
}

export interface SearchResults {
  tracks: Track[];
  artists: Artist[];
  albums: Album[];
  playlists?: Playlist[];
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
  codec?: string;
  codecLabel?: string;
  bitrateKbps?: number;
  sampleRateHz?: number;
  bitDepth?: number;
  lossless?: boolean;
  sourceProvider?: string;
  cacheMode?: 'stream' | 'disk-cache';
  engine?: 'innertube' | 'cache' | 'custom-hifi';
  sourceVideoId?: string;
  matchedTitle?: string;
  matchedArtist?: string;
  matchedDurationSec?: number;
  matchScore?: number;
  matchLabel?: string;
  resolvedAt: number;
  expiresAt: number;
  fromCache?: boolean;
  timings?: {
    searchMs: number;
    resolveMs: number;
    totalMs: number;
  };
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
  credentials?: 'omit' | 'include' | 'same-origin';
}

export interface HttpResponse<T = unknown> {
  status: number;
  ok: boolean;
  data: T;
}

export type ProxyMode = 'system' | 'direct' | 'custom';
export type AudioQualityMode = 'lossless' | 'high' | 'standard';
export type DspPresetId = 'direct' | 'hifi' | 'bass' | 'vocal';
export type SecretKeyName = 'hifiApiToken';

export interface SecretStatus {
  hasHifiApiToken: boolean;
  encryptionAvailable: boolean;
}

export interface HiFiConnectionTestReport {
  customHifi: ServiceCheckResult;
}

export interface ProxySettings {
  mode: ProxyMode;
  customUrl: string;
}

export interface AppSettings {
  proxy: ProxySettings;
  audioQuality: AudioQualityMode;
  dspPreset: DspPresetId;
  hifiApiUrl: string;
  enableCustomHifi: boolean;
}

export interface StreamResolveRequest {
  trackId: string;
  videoId?: string;
  title: string;
  artist: string;
  album?: string;
  isrc?: string;
  durationSec: number;
  source: 'youtube' | 'custom-hifi';
  audioQuality?: AudioQualityMode;
  forceRefresh?: boolean;
  excludeVideoIds?: string[];
}

export interface StreamResolveResponse {
  streamUrl: string;
  mimeType: string;
  isHls: boolean;
  codec: string;
  codecLabel: string;
  bitrateKbps?: number;
  sampleRateHz?: number;
  bitDepth?: number;
  lossless?: boolean;
  sourceProvider?: string;
  cacheMode: 'stream' | 'disk-cache';
  engine?: 'innertube' | 'cache' | 'custom-hifi';
  sourceId: string;
  matchedTitle: string;
  matchedArtist: string;
  matchedDurationSec: number;
  matchScore: number;
  matchLabel: string;
  expiresAt: number;
  timings?: {
    searchMs: number;
    resolveMs: number;
    totalMs: number;
  };
}

export interface ServiceCheckResult {
  ok: boolean;
  latencyMs: number;
  statusText: string;
  detail?: string;
}

export interface DiagnosticsReport {
  checkedAt: string;
  appVersion: string;
  proxyMode: ProxyMode;
  ytmCatalog: ServiceCheckResult;
  ytmStream: ServiceCheckResult;
  customHifi?: ServiceCheckResult;
  logs: string[];
}

/**
 * Платформенный мост (Desktop Electron / Android Capacitor / Web).
 * Ядро и UI используют только этот интерфейс, не привязываясь к Electron напрямую.
 */
export interface PlatformBridge {
  readonly platform: 'desktop' | 'android' | 'web';
  httpRequest<T = unknown>(url: string, options?: HttpRequestOptions): Promise<HttpResponse<T>>;
  resolveAudioWithEngine?(req: StreamResolveRequest): Promise<StreamResolveResponse>;
  toPlayableUrl?(streamUrl: string): string;
  getSettings?(): Promise<AppSettings>;
  saveSettings?(settings: AppSettings): Promise<AppSettings>;
  clearAudioCache?(): Promise<void>;
  runDiagnostics?(): Promise<DiagnosticsReport>;
  getSecretStatus?(): Promise<SecretStatus>;
  setSecret?(key: SecretKeyName, value: string): Promise<SecretStatus>;
  clearSecret?(key: SecretKeyName): Promise<SecretStatus>;
  testHiFiConnections?(params?: {
    hifiApiUrl?: string;
    hifiApiToken?: string;
  }): Promise<HiFiConnectionTestReport>;
  openExternal(url: string): Promise<void>;
  getAppVersion(): Promise<string>;
  onMediaKey?(handler: (action: MediaKeyAction) => void): () => void;
}
