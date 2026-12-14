import { getPlatformBridge } from './platform';
import type { Album, Artist, Playlist, Track } from './types';

const ULTRA_CACHE_KEY = 'enal:ultra-artwork:v1';
const MAX_ULTRA_CACHE = 200;

/**
 * Автоматически повышает разрешение обложки Deezer CDN до 1800x1800 (без потери качества).
 */
export function upgradeDeezerArtworkUrl(url: string | undefined, size = 1800): string | undefined {
  if (!url) return undefined;
  if (url.includes('dzcdn.net/images/')) {
    return url.replace(
      /\/\d+x\d+-\d+-\d+-\d+-\d+\.(jpg|png|webp)$/i,
      `/${size}x${size}-000000-100-0-0.jpg`
    );
  }
  return url;
}

export function getTrackThumbUrl(track: Pick<Track, 'artwork' | 'coverMedium' | 'coverLarge' | 'coverSmall'>): string | undefined {
  return track.artwork?.thumb ?? track.coverMedium ?? track.coverLarge ?? track.coverSmall;
}

export function getTrackHqUrl(track: Pick<Track, 'artwork' | 'coverXl' | 'coverLarge' | 'coverMedium'>): string | undefined {
  return (
    track.artwork?.hq ??
    upgradeDeezerArtworkUrl(track.coverXl ?? track.coverLarge, 1800) ??
    track.coverXl ??
    track.coverLarge ??
    track.coverMedium
  );
}

export function getAlbumHqUrl(album: Pick<Album, 'artwork' | 'coverXl' | 'coverLarge' | 'coverMedium'>): string | undefined {
  return (
    album.artwork?.hq ??
    upgradeDeezerArtworkUrl(album.coverXl ?? album.coverLarge, 1800) ??
    album.coverXl ??
    album.coverLarge ??
    album.coverMedium
  );
}

export function getArtistHqUrl(artist: Pick<Artist, 'pictureXl' | 'pictureLarge' | 'pictureMedium'>): string | undefined {
  return (
    upgradeDeezerArtworkUrl(artist.pictureXl ?? artist.pictureLarge, 1800) ??
    artist.pictureXl ??
    artist.pictureLarge ??
    artist.pictureMedium
  );
}

export function getPlaylistHqUrl(playlist: Pick<Playlist, 'coverXl' | 'coverLarge' | 'coverMedium'>): string | undefined {
  return (
    upgradeDeezerArtworkUrl(playlist.coverXl ?? playlist.coverLarge, 1800) ??
    playlist.coverXl ??
    playlist.coverLarge ??
    playlist.coverMedium
  );
}

interface ItunesSearchResult {
  results?: Array<{
    trackName?: string;
    artistName?: string;
    collectionName?: string;
    artworkUrl100?: string;
  }>;
}

function normalizeStr(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export class ArtworkResolver {
  private readonly cache = new Map<string, string>();
  private readonly inFlight = new Map<string, Promise<string | undefined>>();

  constructor() {
    this.loadCache();
  }

  /**
   * Лениво запрашивает 3K–4K обложку через бесплатный Apple iTunes Search API (через IPC)
   * для текущего играющего трека. При отсутствии совпадения возвращает hq (1800px).
   */
  async resolveUltraArtwork(track: Track): Promise<string | undefined> {
    if (track.artwork?.ultra) return track.artwork.ultra;

    const cached = this.cache.get(track.id);
    if (cached) return cached;

    const existing = this.inFlight.get(track.id);
    if (existing) return existing;

    const promise = this.fetchUltraFromItunes(track)
      .then((url) => {
        if (url) {
          this.cache.set(track.id, url);
          this.persistCache();
          return url;
        }
        return getTrackHqUrl(track);
      })
      .catch(() => getTrackHqUrl(track))
      .finally(() => {
        if (this.inFlight.get(track.id) === promise) {
          this.inFlight.delete(track.id);
        }
      });

    this.inFlight.set(track.id, promise);
    return promise;
  }

  private async fetchUltraFromItunes(track: Track): Promise<string | undefined> {
    const cleanArtist = normalizeStr(track.artist);
    const cleanTitle = normalizeStr(track.title);
    const term = `${cleanArtist} ${cleanTitle}`.trim();
    if (!term) return undefined;

    const bridge = getPlatformBridge();
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=5`;
    const res = await bridge.httpRequest<ItunesSearchResult>(url, { timeoutMs: 8000 });
    if (!res.ok || !res.data?.results?.length) return undefined;

    const match =
      res.data.results.find((item) => {
        const itTitle = normalizeStr(item.trackName ?? '');
        const itArtist = normalizeStr(item.artistName ?? '');
        return (
          (itTitle.includes(cleanTitle) || cleanTitle.includes(itTitle)) &&
          (itArtist.includes(cleanArtist) || cleanArtist.includes(itArtist))
        );
      }) ?? res.data.results[0];

    const art100 = match?.artworkUrl100;
    if (!art100) return undefined;

    // 3000x3000bb.jpg — сверхчёткая 3K-обложка mzstatic.com без тяжеловесного PNG-декодирования
    return art100.replace(/100x100bb/gi, '3000x3000bb');
  }

  private loadCache(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(ULTRA_CACHE_KEY);
      if (!raw) return;
      const entries = JSON.parse(raw) as Record<string, string>;
      for (const [k, v] of Object.entries(entries)) {
        if (typeof v === 'string' && v.startsWith('https://')) {
          this.cache.set(k, v);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  private persistCache(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const entries = Array.from(this.cache.entries()).slice(-MAX_ULTRA_CACHE);
      localStorage.setItem(ULTRA_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Ignore storage errors
    }
  }
}
