import {
  getPlatformBridge,
  rankArtistsByPopularity,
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
import type { YtmBrowseResponse, YtmNextResponse, YtmSearchResponse } from './types';
import {
  extractBrowseShelves,
  formatYtmId,
  parseAlbumBrowseResponse,
  parseAlbumListItem,
  parseArtistBrowseResponse,
  parseArtistListItem,
  parseDiscographyBrowseResponse,
  parseGenrePlaylistsResponse,
  parseGenresResponse,
  parseNextRadioResponse,
  parsePlaylistBrowseResponse,
  parsePlaylistListItem,
  parseSearchShelfItems,
  parseTrackListItem,
  stripYtmPrefix,
  type ParsedArtistPage
} from './ytm-parser';

const YTM_API_BASE = 'https://music.youtube.com/youtubei/v1';
const CACHE_TTL_MS = 5 * 60 * 1000;

const YTM_SEARCH_PARAMS = {
  songs: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV',
  artists: 'EgWKAQIgAWoMEAMQBBAJEAoQBRAV',
  albums: 'EgWKAQIYAWoMEAMQBBAJEAoQBRAV',
  playlists: 'EgeKAQQoAEABagwQAxAEEAkQChAFEBU='
} as const;

const WEB_REMIX_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const YTM_CATALOG_MANIFEST: PluginManifest = {
  id: 'com.enal.provider.ytm-catalog',
  name: 'YouTube Music Catalog (Innertube)',
  version: '0.2.0',
  description:
    'Прямой каталог YouTube Music (Innertube WEB_REMIX): Главная, Поиск, артисты, альбомы, жанры и радио с точным videoId 1-в-1.',
  author: 'Enal Core',
  capabilities: ['metadata'],
  platforms: ['desktop', 'android', 'web'],
  priority: 100,
  builtin: true,
  homepage: 'https://music.youtube.com'
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export class YouTubeMusicMetadataProvider implements MetadataProvider {
  readonly id = YTM_CATALOG_MANIFEST.id;
  readonly manifest = YTM_CATALOG_MANIFEST;

  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly inFlightArtist = new Map<string, Promise<ParsedArtistPage>>();
  private visitorData: string | undefined;

  private async postInnertube<T>(
    endpoint: 'browse' | 'search' | 'next',
    payload: Record<string, unknown>,
    cacheKey?: string
  ): Promise<T> {
    if (cacheKey) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.value as T;
      }
    }

    const bridge = getPlatformBridge();
    const url = `${YTM_API_BASE}/${endpoint}?prettyPrint=false`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      'User-Agent': WEB_REMIX_UA,
      Origin: 'https://music.youtube.com',
      Referer: 'https://music.youtube.com/'
    };
    if (this.visitorData) {
      headers['X-Goog-Visitor-Id'] = this.visitorData;
    }

    const response = await bridge.httpRequest<T & { responseContext?: { visitorData?: string } }>(
      url,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB_REMIX',
              clientVersion: '1.20241218.01.00',
              hl: 'en',
              gl: 'US',
              ...(this.visitorData ? { visitorData: this.visitorData } : {})
            }
          },
          ...payload
        }),
        credentials: 'omit',
        timeoutMs: 12000
      }
    );

    if (!response.ok) {
      throw new Error(`YouTube Music Innertube HTTP ${response.status} (${endpoint})`);
    }

    const data = response.data;
    const nextVisitorData = data?.responseContext?.visitorData;
    if (nextVisitorData && (!this.visitorData || nextVisitorData.length > this.visitorData.length)) {
      this.visitorData = nextVisitorData;
    }

    if (
      cacheKey &&
      data &&
      typeof data === 'object' &&
      ('contents' in data || 'header' in data)
    ) {
      this.cache.set(cacheKey, {
        value: data,
        expiresAt: Date.now() + CACHE_TTL_MS
      });
    }

    return data;
  }

  async searchTracks(query: string, limit = 25): Promise<Track[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.postInnertube<YtmSearchResponse>(
      'search',
      { query: clean, params: YTM_SEARCH_PARAMS.songs },
      `search:songs:${clean}:${limit}`
    );
    const items = parseSearchShelfItems(data);
    const tracks: Track[] = [];
    for (const item of items) {
      const parsed = parseTrackListItem(item, this.id, { mode: 'search' });
      if (parsed) tracks.push(parsed);
      if (tracks.length >= limit) break;
    }
    return tracks;
  }

  async searchArtists(query: string, limit = 15): Promise<Artist[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.postInnertube<YtmSearchResponse>(
      'search',
      { query: clean, params: YTM_SEARCH_PARAMS.artists },
      `search:artists:${clean}:${limit}`
    );
    const items = parseSearchShelfItems(data);
    const mapped: Artist[] = [];
    for (const item of items) {
      const parsed = parseArtistListItem(item, this.id);
      if (parsed) mapped.push(parsed);
      if (mapped.length >= limit) break;
    }
    return rankArtistsByPopularity(clean, mapped);
  }

  async searchAlbums(query: string, limit = 15): Promise<Album[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.postInnertube<YtmSearchResponse>(
      'search',
      { query: clean, params: YTM_SEARCH_PARAMS.albums },
      `search:albums:${clean}:${limit}`
    );
    const items = parseSearchShelfItems(data);
    const mapped: Album[] = [];
    for (const item of items) {
      const parsed = parseAlbumListItem(item, this.id);
      if (parsed) mapped.push(parsed);
      if (mapped.length >= limit) break;
    }
    return mapped;
  }

  async searchPlaylists(query: string, limit = 10): Promise<Playlist[]> {
    const clean = query.trim();
    if (!clean) return [];
    const data = await this.postInnertube<YtmSearchResponse>(
      'search',
      { query: clean, params: YTM_SEARCH_PARAMS.playlists },
      `search:playlists:${clean}:${limit}`
    );
    const items = parseSearchShelfItems(data);
    const mapped: Playlist[] = [];
    for (const item of items) {
      const parsed = parsePlaylistListItem(item, this.id);
      if (parsed) mapped.push(parsed);
      if (mapped.length >= limit) break;
    }
    return mapped;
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
    const cacheKey = `charts:${limit}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as ChartData;
    }

    const [homeRes, exploreRes, chartsRes] = await Promise.allSettled([
      this.postInnertube<YtmBrowseResponse>('browse', { browseId: 'FEmusic_home' }, 'browse:FEmusic_home'),
      this.postInnertube<YtmBrowseResponse>('browse', { browseId: 'FEmusic_explore' }, 'browse:FEmusic_explore'),
      this.postInnertube<YtmBrowseResponse>('browse', { browseId: 'FEmusic_charts' }, 'browse:FEmusic_charts')
    ]);

    const homeShelves =
      homeRes.status === 'fulfilled'
        ? extractBrowseShelves(homeRes.value, this.id)
        : { albums: [], artists: [], playlists: [], tracks: [] };
    const exploreShelves =
      exploreRes.status === 'fulfilled'
        ? extractBrowseShelves(exploreRes.value, this.id)
        : { albums: [], artists: [], playlists: [], tracks: [] };
    const chartsShelves =
      chartsRes.status === 'fulfilled'
        ? extractBrowseShelves(chartsRes.value, this.id)
        : { albums: [], artists: [], playlists: [], tracks: [] };

    let playlists = dedupeById([
      ...homeShelves.playlists,
      ...chartsShelves.playlists,
      ...exploreShelves.playlists
    ]).slice(0, limit);

    let albums = dedupeById([
      ...exploreShelves.albums,
      ...homeShelves.albums,
      ...chartsShelves.albums
    ]).slice(0, limit);

    let artists = dedupeById([
      ...chartsShelves.artists,
      ...exploreShelves.artists,
      ...homeShelves.artists
    ]).slice(0, limit);

    let tracks = dedupeById([
      ...chartsShelves.tracks,
      ...exploreShelves.tracks,
      ...homeShelves.tracks
    ]).slice(0, limit);

    if (playlists.length === 0) {
      playlists = await this.searchPlaylists('top hits', Math.min(limit, 12)).catch(() => []);
    }
    if (albums.length === 0) {
      albums = await this.searchAlbums('top albums', Math.min(limit, 12)).catch(() => []);
    }

    if (tracks.length < Math.min(10, limit) && playlists.length > 0) {
      const seedChartPlaylist = chartsShelves.playlists[0] ?? playlists[0];
      if (seedChartPlaylist) {
        try {
          const fullChartPl = await this.getPlaylist(seedChartPlaylist.id);
          tracks = dedupeById([...tracks, ...(fullChartPl.tracks ?? [])]).slice(0, limit);
        } catch {
          // Фолбэк ниже
        }
      }
    }

    if (tracks.length === 0) {
      tracks = await this.searchTracks('top hits', limit).catch(() => []);
    }

    if (artists.length === 0) {
      const derived = new Map<string, Artist>();
      for (const t of tracks) {
        if (t.artistId && t.artist && !derived.has(t.artistId)) {
          derived.set(t.artistId, {
            id: t.artistId,
            sourceId: stripYtmPrefix(t.artistId),
            providerId: this.id,
            name: t.artist
          });
        }
      }
      artists =
        derived.size > 0
          ? Array.from(derived.values()).slice(0, limit)
          : await this.searchArtists('popular', Math.min(limit, 10)).catch(() => []);
    }

    const result: ChartData = {
      tracks,
      albums,
      artists,
      playlists
    };

    if (tracks.length > 0 || playlists.length > 0 || albums.length > 0 || artists.length > 0) {
      this.cache.set(cacheKey, {
        value: result,
        expiresAt: Date.now() + CACHE_TTL_MS
      });
    }
    return result;
  }

  async getAlbum(albumId: string): Promise<Album> {
    const browseId = stripYtmPrefix(albumId);
    const cacheKey = `album:${browseId}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as Album;
    }

    const data = await this.postInnertube<YtmBrowseResponse>('browse', { browseId });
    const parsed = parseAlbumBrowseResponse(data, browseId, this.id);

    this.cache.set(cacheKey, {
      value: parsed,
      expiresAt: Date.now() + CACHE_TTL_MS
    });
    return parsed;
  }

  private async getArtistBundle(artistId: string): Promise<ParsedArtistPage> {
    const browseId = stripYtmPrefix(artistId);
    const cacheKey = `artist-bundle:${browseId}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as ParsedArtistPage;
    }

    const pending = this.inFlightArtist.get(browseId);
    if (pending) return pending;

    const task = this.postInnertube<YtmBrowseResponse>('browse', { browseId })
      .then((data) => {
        const parsed = parseArtistBrowseResponse(data, browseId, this.id);
        this.cache.set(cacheKey, {
          value: parsed,
          expiresAt: Date.now() + CACHE_TTL_MS
        });
        return parsed;
      })
      .finally(() => {
        if (this.inFlightArtist.get(browseId) === task) {
          this.inFlightArtist.delete(browseId);
        }
      });

    this.inFlightArtist.set(browseId, task);
    return task;
  }

  async getArtist(artistId: string): Promise<Artist> {
    const bundle = await this.getArtistBundle(artistId);
    return bundle.artist;
  }

  async getArtistTopTracks(artistId: string, limit = 25): Promise<Track[]> {
    const bundle = await this.getArtistBundle(artistId);
    if (limit > bundle.topTracks.length && bundle.topSongsBrowseId) {
      try {
        const fullTop = await this.getPlaylist(formatYtmId(bundle.topSongsBrowseId));
        if (fullTop.tracks && fullTop.tracks.length > 0) {
          return dedupeById([...fullTop.tracks, ...bundle.topTracks]).slice(0, limit);
        }
      } catch {
        // Оставляем базовые топ-треки со страницы артиста
      }
    }
    return bundle.topTracks.slice(0, limit);
  }

  async getArtistAlbums(artistId: string, limit = 500): Promise<Album[]> {
    const browseId = stripYtmPrefix(artistId);
    const cacheKey = `artist-albums-full:${browseId}:${limit}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as Album[];
    }

    const bundle = await this.getArtistBundle(artistId);
    let collected = [...bundle.albums];

    if (bundle.discographyEndpoints.length > 0 && collected.length < limit) {
      const extraBatches = await Promise.all(
        bundle.discographyEndpoints.map(async (ep) => {
          try {
            const raw = await this.postInnertube<YtmBrowseResponse>(
              'browse',
              {
                browseId: ep.browseId,
                ...(ep.params ? { params: ep.params } : {})
              },
              `discog:${ep.browseId}:${ep.params ?? ''}`
            );
            return parseDiscographyBrowseResponse(
              raw,
              this.id,
              { id: bundle.artist.id, name: bundle.artist.name },
              ep.recordType
            );
          } catch {
            return [];
          }
        })
      );

      // Полный список релизов идёт первым, затем дополняем каруселями со страницы артиста
      collected = dedupeById([...extraBatches.flat(), ...collected]);
    } else {
      collected = dedupeById(collected);
    }

    const sliced = collected.slice(0, limit);
    this.cache.set(cacheKey, {
      value: sliced,
      expiresAt: Date.now() + CACHE_TTL_MS
    });
    return sliced;
  }

  async getArtistRelated(artistId: string, limit = 12): Promise<Artist[]> {
    const bundle = await this.getArtistBundle(artistId);
    return dedupeById(bundle.relatedArtists).slice(0, limit);
  }

  async getArtistRadio(artistId: string, limit = 20): Promise<Track[]> {
    const browseId = stripYtmPrefix(artistId);
    const cacheKey = `artist-radio:${browseId}:${limit}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as Track[];
    }

    const bundle = await this.getArtistBundle(artistId);
    let tracks: Track[] = [];

    if (bundle.radioEndpoint && (bundle.radioEndpoint.playlistId || bundle.radioEndpoint.videoId)) {
      try {
        const nextRes = await this.postInnertube<YtmNextResponse>('next', {
          ...(bundle.radioEndpoint.videoId ? { videoId: bundle.radioEndpoint.videoId } : {}),
          ...(bundle.radioEndpoint.playlistId ? { playlistId: bundle.radioEndpoint.playlistId } : {}),
          ...(bundle.radioEndpoint.params ? { params: bundle.radioEndpoint.params } : {})
        });
        tracks = parseNextRadioResponse(nextRes, this.id);
      } catch {
        tracks = [];
      }
    }

    if (tracks.length === 0) {
      tracks = bundle.topTracks;
    }

    const sliced = dedupeById(tracks).slice(0, limit);
    this.cache.set(cacheKey, {
      value: sliced,
      expiresAt: Date.now() + CACHE_TTL_MS
    });
    return sliced;
  }

  async getGenres(): Promise<Genre[]> {
    const cacheKey = 'genres:all';
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as Genre[];
    }

    const data = await this.postInnertube<YtmBrowseResponse>('browse', {
      browseId: 'FEmusic_moods_and_genres'
    });
    const genres = parseGenresResponse(data);

    this.cache.set(cacheKey, {
      value: genres,
      expiresAt: Date.now() + CACHE_TTL_MS
    });
    return genres;
  }

  async getGenrePlaylists(genreId: string, genreName?: string): Promise<Playlist[]> {
    const cacheKey = `genre-playlists:${genreId}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as Playlist[];
    }

    let playlists: Playlist[] = [];
    if (genreId.startsWith('ytmcat::')) {
      const parts = genreId.split('::');
      const browseId = parts[1];
      const params = parts[2];
      if (browseId) {
        try {
          const data = await this.postInnertube<YtmBrowseResponse>('browse', {
            browseId,
            ...(params ? { params } : {})
          });
          playlists = parseGenrePlaylistsResponse(data, this.id);
        } catch {
          playlists = [];
        }
      }
    }

    if (playlists.length === 0) {
      const fallbackQuery = `${genreName?.trim() || 'top'} music`;
      playlists = await this.searchPlaylists(fallbackQuery, 15).catch(() => []);
    }

    this.cache.set(cacheKey, {
      value: playlists,
      expiresAt: Date.now() + CACHE_TTL_MS
    });
    return playlists;
  }

  async getPlaylist(playlistId: string): Promise<Playlist> {
    const rawId = stripYtmPrefix(playlistId);
    const browseId = rawId.startsWith('VL') ? rawId : `VL${rawId}`;
    const cacheKey = `playlist:${browseId}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as Playlist;
    }

    const data = await this.postInnertube<YtmBrowseResponse>('browse', { browseId });
    const parsed = parsePlaylistBrowseResponse(data, browseId, this.id);

    this.cache.set(cacheKey, {
      value: parsed,
      expiresAt: Date.now() + CACHE_TTL_MS
    });
    return parsed;
  }
}
