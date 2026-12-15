import {
  getPlatformBridge,
  normalizeSearchText,
  rankArtistsByPopularity,
  upgradeDeezerArtworkUrl,
  type Album,
  type Artist,
  type ChartData,
  type Genre,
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
  version: '0.1.1',
  description:
    'Поиск треков, альбомов, артистов, чартов, жанров, радиостанций и обложек до 1000px через публичный Deezer API.',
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

interface DeezerGenreRaw {
  id: number;
  name: string;
  picture_small?: string;
  picture_medium?: string;
  picture_big?: string;
  picture_xl?: string;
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
    const mapped = (data.data ?? []).map((item) => this.mapArtist(item));
    return rankArtistsByPopularity(clean, mapped);
  }

  async searchAlbums(query: string, limit = 15): Promise<Album[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.requestJson<DeezerListResponse<DeezerAlbumRaw>>(
      `/search/album?q=${encodeURIComponent(clean)}&limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapAlbum(item));
  }

  async searchPlaylists(query: string, limit = 10): Promise<Playlist[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.requestJson<DeezerListResponse<DeezerPlaylistRaw>>(
      `/search/playlist?q=${encodeURIComponent(clean)}&limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapPlaylist(item));
  }

  async searchAll(query: string, limit = 18): Promise<SearchResults> {
    const clean = query.trim();
    if (!clean) return { tracks: [], artists: [], albums: [], playlists: [] };

    const [tracks, artists, albums, playlists] = await Promise.all([
      this.searchTracks(clean, limit),
      this.searchArtists(clean, Math.min(limit, 12)),
      this.searchAlbums(clean, Math.min(limit, 12)),
      this.searchPlaylists(clean, 8).catch(() => [])
    ]);

    return { tracks, artists, albums, playlists };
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
    mapped.tracks = (data.tracks?.data ?? []).map((track, idx) => ({
      ...this.mapTrack(track),
      album: mapped.title,
      albumId: mapped.id,
      trackNumber: track.track_position ?? idx + 1,
      artwork: mapped.artwork,
      coverSmall: mapped.coverSmall,
      coverMedium: mapped.coverMedium,
      coverLarge: mapped.coverLarge,
      coverXl: mapped.coverXl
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

  async getArtistAlbums(artistId: string, limit = 500): Promise<Album[]> {
    const rawId = this.stripPrefix(artistId);
    const cacheKey = `artist-albums-full:${rawId}:${limit}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as Album[];
    }

    const collected: Album[] = [];
    const seenIds = new Set<string>();
    const pageLimit = Math.min(100, Math.max(25, limit));
    let nextEndpoint: string | null = `/artist/${encodeURIComponent(rawId)}/albums?limit=${pageLimit}`;
    let pageCount = 0;

    while (nextEndpoint && collected.length < limit && pageCount < 8) {
      const data: DeezerListResponse<DeezerAlbumRaw> =
        await this.requestJson<DeezerListResponse<DeezerAlbumRaw>>(nextEndpoint);
      pageCount += 1;

      for (const item of data.data ?? []) {
        const mapped = this.mapAlbum(item);
        if (!seenIds.has(mapped.id)) {
          seenIds.add(mapped.id);
          collected.push(mapped);
          if (collected.length >= limit) break;
        }
      }

      if (data.next && collected.length < limit) {
        try {
          const parsedNext: URL = new URL(data.next);
          nextEndpoint = `${parsedNext.pathname}${parsedNext.search}`;
        } catch {
          nextEndpoint = null;
        }
      } else {
        nextEndpoint = null;
      }
    }

    this.cache.set(cacheKey, {
      value: collected,
      expiresAt: Date.now() + CACHE_TTL_MS
    });

    return collected;
  }

  async getArtistRelated(artistId: string, limit = 12): Promise<Artist[]> {
    const rawId = this.stripPrefix(artistId);
    const data = await this.requestJson<DeezerListResponse<DeezerArtistRaw>>(
      `/artist/${encodeURIComponent(rawId)}/related?limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapArtist(item));
  }

  async getArtistRadio(artistId: string, limit = 20): Promise<Track[]> {
    const rawId = this.stripPrefix(artistId);
    const data = await this.requestJson<DeezerListResponse<DeezerTrackRaw>>(
      `/artist/${encodeURIComponent(rawId)}/radio?limit=${limit}`
    );
    return (data.data ?? []).map((item) => this.mapTrack(item));
  }

  async getGenres(): Promise<Genre[]> {
    const data = await this.requestJson<DeezerListResponse<DeezerGenreRaw>>('/genre');
    return (data.data ?? [])
      .filter((g) => g.id !== 0) // Исключаем служебный "All"
      .map((g) => ({
        id: String(g.id),
        name: g.name,
        pictureSmall: g.picture_small,
        pictureMedium: g.picture_medium,
        pictureLarge: g.picture_big,
        pictureXl: upgradeDeezerArtworkUrl(g.picture_xl ?? g.picture_big, 1000, 85)
      }));
  }

  async getGenrePlaylists(genreId: string, genreName?: string): Promise<Playlist[]> {
    const rawId = this.stripPrefix(genreId);
    let curated: Playlist[] = [];

    if (rawId) {
      try {
        const chartData = await this.requestJson<DeezerListResponse<DeezerPlaylistRaw>>(
          `/chart/${encodeURIComponent(rawId)}/playlists?limit=20`
        );
        curated = this.curateGenrePlaylists(chartData.data ?? []);
      } catch {
        curated = [];
      }
    }

    if (curated.length === 0) {
      const query = `${genreName?.trim() || 'top'} hits`;
      const searchData = await this.requestJson<DeezerListResponse<DeezerPlaylistRaw>>(
        `/search/playlist?q=${encodeURIComponent(query)}&limit=25`
      );
      curated = this.curateGenrePlaylists(searchData.data ?? []);
    }

    return curated;
  }

  private curateGenrePlaylists(rawList: DeezerPlaylistRaw[]): Playlist[] {
    const filtered = rawList.filter((item) => (item.nb_tracks ?? 0) >= 15);
    const sorted = [...filtered].sort((a, b) => {
      const aOfficial = (a.user?.name ?? '').toLowerCase().includes('deezer') ? 1 : 0;
      const bOfficial = (b.user?.name ?? '').toLowerCase().includes('deezer') ? 1 : 0;
      if (aOfficial !== bOfficial) return bOfficial - aOfficial;
      return (b.nb_tracks ?? 0) - (a.nb_tracks ?? 0);
    });

    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const result: Playlist[] = [];

    for (const raw of sorted) {
      const mapped = this.mapPlaylist(raw);
      const titleKey = normalizeSearchText(mapped.title) || mapped.id;
      if (seenIds.has(mapped.id) || seenTitles.has(titleKey)) continue;
      seenIds.add(mapped.id);
      seenTitles.add(titleKey);
      result.push(mapped);
    }

    return result;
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

  private buildCoverFromMd5(md5: string | undefined, size: number, quality = 85): string | undefined {
    if (!md5) return undefined;
    return `https://e-cdns-images.dzcdn.net/images/cover/${md5}/${size}x${size}-000000-${quality}-0-0.jpg`;
  }

  private mapTrack(raw: DeezerTrackRaw): Track {
    const sourceId = String(raw.id);
    const md5 = raw.album?.md5_image ?? raw.md5_image;
    const contributors = raw.contributors?.length
      ? raw.contributors.map((c) => ({ id: `deezer:${c.id}`, name: c.name }))
      : raw.artist
        ? [{ id: `deezer:${raw.artist.id}`, name: raw.artist.name }]
        : [];

    const coverSmall = raw.album?.cover_small ?? this.buildCoverFromMd5(md5, 56, 80);
    const coverMedium = raw.album?.cover_medium ?? this.buildCoverFromMd5(md5, 250, 80);
    const coverLarge = raw.album?.cover_big ?? this.buildCoverFromMd5(md5, 500, 85);
    const hq = upgradeDeezerArtworkUrl(coverLarge, 500, 85) ?? coverLarge;
    const coverXl =
      upgradeDeezerArtworkUrl(raw.album?.cover_xl ?? coverLarge, 1000, 85) ??
      this.buildCoverFromMd5(md5, 1000, 85);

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
      artwork: {
        thumb: coverMedium ?? coverLarge ?? coverSmall,
        hq: hq ?? coverMedium
      },
      coverSmall,
      coverMedium,
      coverLarge,
      coverXl: coverXl ?? raw.album?.cover_xl,
      explicit: raw.explicit_lyrics,
      rank: raw.rank,
      trackNumber: raw.track_position,
      isrc: raw.isrc,
      previewUrl: raw.preview,
      externalUrl: raw.link
    };
  }

  private mapAlbum(raw: DeezerAlbumRaw): Album {
    const sourceId = String(raw.id);
    const coverSmall = raw.cover_small ?? this.buildCoverFromMd5(raw.md5_image, 56, 80);
    const coverMedium = raw.cover_medium ?? this.buildCoverFromMd5(raw.md5_image, 250, 80);
    const coverLarge = raw.cover_big ?? this.buildCoverFromMd5(raw.md5_image, 500, 85);
    const hq = upgradeDeezerArtworkUrl(coverLarge, 500, 85) ?? coverLarge;
    const coverXl =
      upgradeDeezerArtworkUrl(raw.cover_xl ?? coverLarge, 1000, 85) ??
      this.buildCoverFromMd5(raw.md5_image, 1000, 85);

    return {
      id: `deezer:${sourceId}`,
      sourceId,
      providerId: this.id,
      title: raw.title,
      artist: raw.artist?.name ?? 'Various Artists',
      artistId: raw.artist?.id ? `deezer:${raw.artist.id}` : undefined,
      artwork: {
        thumb: coverMedium ?? coverLarge ?? coverSmall,
        hq: hq ?? coverMedium
      },
      coverSmall,
      coverMedium,
      coverLarge,
      coverXl: coverXl ?? raw.cover_xl,
      releaseDate: raw.release_date,
      recordType: raw.record_type,
      explicit: raw.explicit_lyrics,
      trackCount: raw.nb_tracks,
      durationSec: raw.duration,
      genre: raw.genres?.data?.[0]?.name,
      fans: raw.fans
    };
  }

  private mapArtist(raw: DeezerArtistRaw): Artist {
    const sourceId = String(raw.id);
    const pictureLarge =
      raw.picture_big ?? upgradeDeezerArtworkUrl(raw.picture_xl ?? raw.picture_medium, 500, 85);
    const pictureXl = upgradeDeezerArtworkUrl(raw.picture_xl ?? raw.picture_big, 1000, 85);
    return {
      id: `deezer:${sourceId}`,
      sourceId,
      providerId: this.id,
      name: raw.name,
      pictureSmall: raw.picture_small,
      pictureMedium: raw.picture_medium,
      pictureLarge,
      pictureXl: pictureXl ?? raw.picture_xl,
      fans: raw.nb_fan,
      albumCount: raw.nb_album
    };
  }

  private mapPlaylist(raw: DeezerPlaylistRaw): Playlist {
    const sourceId = String(raw.id);
    const coverLarge =
      raw.picture_big ?? upgradeDeezerArtworkUrl(raw.picture_xl ?? raw.picture_medium, 500, 85);
    const coverXl = upgradeDeezerArtworkUrl(raw.picture_xl ?? raw.picture_big, 1000, 85);
    return {
      id: `deezer:${sourceId}`,
      sourceId,
      providerId: this.id,
      title: raw.title,
      description: raw.description,
      creator: raw.user?.name,
      coverSmall: raw.picture_small,
      coverMedium: raw.picture_medium,
      coverLarge,
      coverXl: coverXl ?? raw.picture_xl,
      trackCount: raw.nb_tracks
    };
  }
}
