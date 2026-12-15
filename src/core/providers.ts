import type {
  Album,
  Artist,
  AudioQualityMode,
  ChartData,
  Genre,
  Playlist,
  ResolvedStream,
  SearchResults,
  Track
} from './types';

export type PluginCapability = 'metadata' | 'audio-stream' | 'dsp' | 'integration' | 'lyrics';

export type PluginTargetPlatform = 'desktop' | 'android' | 'web';

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  capabilities: PluginCapability[];
  platforms: PluginTargetPlatform[];
  /** Чем выше приоритет, тем раньше провайдер участвует в водопаде резолвинга. */
  priority?: number;
  builtin?: boolean;
  homepage?: string;
}

export interface StreamResolveOptions {
  forceRefresh?: boolean;
  preferredVideoId?: string;
  excludeVideoIds?: string[];
  audioQuality?: AudioQualityMode;
}

export interface MetadataProvider {
  readonly id: string;
  readonly manifest: PluginManifest;
  searchTracks(query: string, limit?: number): Promise<Track[]>;
  searchArtists(query: string, limit?: number): Promise<Artist[]>;
  searchAlbums(query: string, limit?: number): Promise<Album[]>;
  searchAll(query: string, limit?: number): Promise<SearchResults>;
  getCharts(limit?: number): Promise<ChartData>;
  getAlbum(albumId: string): Promise<Album>;
  getArtist(artistId: string): Promise<Artist>;
  getArtistTopTracks(artistId: string, limit?: number): Promise<Track[]>;
  getArtistAlbums(artistId: string, limit?: number): Promise<Album[]>;
  getArtistRelated(artistId: string, limit?: number): Promise<Artist[]>;
  getArtistRadio(artistId: string, limit?: number): Promise<Track[]>;
  getGenres(): Promise<Genre[]>;
  getGenrePlaylists(genreId: string, genreName?: string): Promise<Playlist[]>;
  getPlaylist(playlistId: string): Promise<Playlist>;
}

export interface AudioStreamProvider {
  readonly id: string;
  readonly manifest: PluginManifest;
  readonly priority: number;
  readonly isHiFi?: boolean;
  canResolve(track: Track): boolean;
  resolveStream(track: Track, options?: StreamResolveOptions): Promise<ResolvedStream>;
}

export interface DspPlugin {
  readonly id: string;
  readonly manifest: PluginManifest;
  readonly parameters: Array<{
    key: string;
    label: string;
    min: number;
    max: number;
    step: number;
    defaultValue: number;
    unit?: string;
  }>;
  createNode?(context: AudioContext): AudioNode;
}

export interface IntegrationPlugin {
  readonly id: string;
  readonly manifest: PluginManifest;
}
