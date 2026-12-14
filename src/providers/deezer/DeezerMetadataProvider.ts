import {
  getPlatformBridge,
  type Album,
  type Artist,
  type ChartData,
  type MetadataProvider,
  type Playlist,
  type PluginManifest,
  type SearchResults,
  type Track
} from '@core';
import type {
  DeezerAlbumRaw,
  DeezerArtistRaw,
  DeezerChartResponse,
  DeezerErrorPayload,
  DeezerListResponse,
  DeezerPlaylistRaw,
  DeezerTrackRaw
} from './types';

const DEEZER_API_BASE = 'https://api.deezer.com';
const CACHE_TTL_MS = 5 * 60 * 1000;

export const DEEZER_MANIFEST: PluginManifest = {
  id: 'com.enal.provider.deezer',
  name: 'Deezer Metadata',
  version: '0.1.0',
  description: 'Поиск треков, альбомов, артистов, чартов и обложек высокого разрешения через публичный Deezer API.',
  author: 'Enal Core',
  capabilities: ['metadata'],
  platforms: ['desktop', 'android', 'web'],
  priority: 100,
  builtin: true,
  homepage: 'https://developers.deezer.com/api'
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class DeezerMetadataProvider implements MetadataProvider {
  readonly id = DEEZER_MANIFEST.id;
  readonly manifest = DEEZER_MANIFEST;
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  private async requestJson<T>(endpoint: string): Promise<T> {
    const cached = this.cache.get(endpoint);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T;
    }

    const bridge = getPlatformBridge();
    const url = `${DEEZER_API_BASE}${endpoint}`;
    const response = await bridge.httpRequest<T & { error?: DeezerErrorPayload }>(url, {
      method: 'GET',
      timeoutMs: 12000
    });

    if (!response.ok) {
      throw new Error(`Deezer API вернул статус HTTP ${response.status}`);
    }

    const payload = response.data;
    if (payload && typeof payload === 'object' && 'error' in payload && payload.error) {
      throw new Error(`Deezer API: ${payload.error.message ?? 'неизвестная ошибка'}`);
    }

    this.cache.set(endpoint, {
      value: payload,
      expiresAt: Date.now() + CACHE_TTL_MS
    });

    return payload;
  }

  async searchTracks(query: string, limit = 25): Promise<Track[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.requestJson<DeezerListResponse<DeezerTrackRaw>>(
      `/search/track?q=${encodeURIComponent(clean)}&limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapTrack(item));
  }

  async searchArtists(query: string, limit = 15): Promise<Artist[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.requestJson<DeezerListResponse<DeezerArtistRaw>>(
      `/search/artist?q=${encodeURIComponent(clean)}&limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapArtist(item));
  }

  async searchAlbums(query: string, limit = 15): Promise<Album[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.requestJson<DeezerListResponse<DeezerAlbumRaw>>(
      `/search/album?q=${encodeURIComponent(clean)}&limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapAlbum(item));
  }

  async searchAll(query: string, limit = 18): Promise<SearchResults> {
    const clean = query.trim();
    if (!clean) return { tracks: [], artists: [], albums: [] };

    const [tracks, artists, albums] = await Promise.all([
      this.searchTracks(clean, limit),
      this.searchArtists(clean, Math.min(limit, 10)),
      this.searchAlbums(clean, Math.min(limit, 12))
    ]);

    return { tracks, artists, albums };
  }

  async getCharts(limit = 20): Promise<ChartData> {
    const data = await this.requestJson<DeezerChartResponse>(`/chart/0?limit=${limit}`);
    return {
      tracks: (data.tracks?.data ?? []).map((item) => this.mapTrack(item)),
      albums: (data.albums?.data ?? []).map((item) => this.mapAlbum(item)),
      artists: (data.artists?.data ?? []).map((item) => this.mapArtist(item)),
      playlists: (data.playlists?.data ?? []).map((item) => this.mapPlaylist(item))
    };
  }

  async getAlbum(albumId: string): Promise<Album> {
    const rawId = this.stripPrefix(albumId);
    const data = await this.requestJson<DeezerAlbumRaw>(`/album/${encodeURIComponent(rawId)}`);
    const mapped = this.mapAlbum(data);
    const albumCovers = {
      coverSmall: mapped.coverSmall,
      coverMedium: mapped.coverMedium,
      coverLarge: mapped.coverLarge,
      coverXl: mapped.coverXl
    };
    mapped.tracks = (data.tracks?.data ?? []).map((track, idx) => ({
      ...this.mapTrack(track),
      album: mapped.title,
      albumId: mapped.id,
      trackNumber: track.track_position ?? idx + 1,
      ...albumCovers
    }));
    return mapped;
  }

  async getArtist(artistId: string): Promise<Artist> {
    const rawId = this.stripPrefix(artistId);
    const data = await this.requestJson<DeezerArtistRaw>(`/artist/${encodeURIComponent(rawId)}`);
    return this.mapArtist(data);
  }

  async getArtistTopTracks(artistId: string, limit = 25): Promise<Track[]> {
    const rawId = this.stripPrefix(artistId);
    const data = await this.requestJson<DeezerListResponse<DeezerTrackRaw>>(
      `/artist/${encodeURIComponent(rawId)}/top?limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapTrack(item));
  }

  async getArtistAlbums(artistId: string, limit = 20): Promise<Album[]> {
    const rawId = this.stripPrefix(artistId);
    const data = await this.requestJson<DeezerListResponse<DeezerAlbumRaw>>(
      `/artist/${encodeURIComponent(rawId)}/albums?limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapAlbum(item));
  }

  async getPlaylist(playlistId: string): Promise<Playlist> {
    const rawId = this.stripPrefix(playlistId);
    const data = await this.requestJson<DeezerPlaylistRaw>(`/playlist/${encodeURIComponent(rawId)}`);
    const mapped = this.mapPlaylist(data);
    mapped.tracks = (data.tracks?.data ?? []).map((item) => this.mapTrack(item));
    return mapped;
  }

  private stripPrefix(id: string): string {
    return id.startsWith('deezer:') ? id.slice('deezer:'.length) : id;
  }

  private buildCoverFromMd5(md5: string | undefined, size: number): string | undefined {
    if (!md5) return undefined;
    return `https://e-cdns-images.dzcdn.net/images/cover/${md5}/${size}x${size}-000000-80-0-0.jpg`;
  }

  private mapTrack(raw: DeezerTrackRaw): Track {
    const sourceId = String(raw.id);
    const md5 = raw.album?.md5_image ?? raw.md5_image;
    const contributors = raw.contributors?.length
      ? raw.contributors.map((c) => ({ id: `deezer:${c.id}`, name: c.name }))
      : raw.artist
        ? [{ id: `deezer:${raw.artist.id}`, name: raw.artist.name }]
        : [];

    return {
      id: `deezer:${sourceId}`,
      sourceId,
      providerId: this.id,
      title: raw.title,
      artist: raw.artist?.name ?? 'Unknown Artist',
      artistId: raw.artist?.id ? `deezer:${raw.artist.id}` : undefined,
      artists: contributors,
      album: raw.album?.title,
      albumId: raw.album?.id ? `deezer:${raw.album.id}` : undefined,
      durationSec: Number(raw.duration ?? 0),
      coverSmall: raw.album?.cover_small ?? this.buildCoverFromMd5(md5, 56),
      coverMedium: raw.album?.cover_medium ?? this.buildCoverFromMd5(md5, 250),
      coverLarge: raw.album?.cover_big ?? this.buildCoverFromMd5(md5, 500),
      coverXl: raw.album?.cover_xl ?? this.buildCoverFromMd5(md5, 1000),
      explicit: raw.explicit_lyrics,
      rank: raw.rank,
      trackNumber: raw.track_position,
      previewUrl: raw.preview,
      externalUrl: raw.link
    };
  }

  private mapAlbum(raw: DeezerAlbumRaw): Album {
    const sourceId = String(raw.id);
    return {
      id: `deezer:${sourceId}`,
      sourceId,
      providerId: this.id,
      title: raw.title,
      artist: raw.artist?.name ?? 'Various Artists',
      artistId: raw.artist?.id ? `deezer:${raw.artist.id}` : undefined,
      coverSmall: raw.cover_small ?? this.buildCoverFromMd5(raw.md5_image, 56),
      coverMedium: raw.cover_medium ?? this.buildCoverFromMd5(raw.md5_image, 250),
      coverLarge: raw.cover_big ?? this.buildCoverFromMd5(raw.md5_image, 500),
      coverXl: raw.cover_xl ?? this.buildCoverFromMd5(raw.md5_image, 1000),
      releaseDate: raw.release_date,
      trackCount: raw.nb_tracks,
      durationSec: raw.duration,
      genre: raw.genres?.data?.[0]?.name,
      fans: raw.fans
    };
  }

  private mapArtist(raw: DeezerArtistRaw): Artist {
    const sourceId = String(raw.id);
    return {
      id: `deezer:${sourceId}`,
      sourceId,
      providerId: this.id,
      name: raw.name,
      pictureSmall: raw.picture_small,
      pictureMedium: raw.picture_medium,
      pictureLarge: raw.picture_big,
      pictureXl: raw.picture_xl,
      fans: raw.nb_fan,
      albumCount: raw.nb_album
    };
  }

  private mapPlaylist(raw: DeezerPlaylistRaw): Playlist {
    const sourceId = String(raw.id);
    return {
      id: `deezer:${sourceId}`,
      sourceId,
      providerId: this.id,
      title: raw.title,
      description: raw.description,
      creator: raw.user?.name,
      coverSmall: raw.picture_small,
      coverMedium: raw.picture_medium,
      coverLarge: raw.picture_big,
      coverXl: raw.picture_xl,
      trackCount: raw.nb_tracks
    };
  }
}
