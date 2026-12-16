import { getPlatformBridge } from './platform';
import type { Album, Artist, Playlist, Track } from './types';

const ULTRA_CACHE_KEY = 'enal:ultra-artwork:v1';
const MAX_ULTRA_CACHE = 200;

/**
 * Нормализует URL обложки YouTube Music / Google CDN (googleusercontent.com, ggpht.com) к заданному квадратному размеру
 * без размытых превью =w60-h60. По умолчанию используется сбалансированный размер 500x500.
 */
export function normalizeYtmArtworkUrl(
  url: string | undefined,
  size = 500
): string | undefined {
  if (!url) return undefined;
  const normalizedProtocol = url.startsWith('//') ? `https:${url}` : url;
  if (
    normalizedProtocol.includes('googleusercontent.com') ||
    normalizedProtocol.includes('ggpht.com')
  ) {
    if (/=w\d+-h\d+/i.test(normalizedProtocol)) {
      return normalizedProtocol.replace(
        /=w\d+-h\d+(-p)?[^/]*$/i,
        (_, portrait) => `=w${size}-h${size}${portrait ?? ''}-l90-rj`
      );
    }
    if (/=s\d+[^/]*$/i.test(normalizedProtocol)) {
      return normalizedProtocol.replace(/=s\d+[^/]*$/i, `=s${size}`);
    }
  }
  return normalizedProtocol;
}

export function getTrackThumbUrl(track: Pick<Track, 'artwork' | 'coverMedium' | 'coverLarge' | 'coverSmall'>): string | undefined {
  return (
    track.artwork?.thumb ??
    normalizeYtmArtworkUrl(track.coverMedium ?? track.coverLarge ?? track.coverSmall, 300)
  );
}

export function getTrackHqUrl(track: Pick<Track, 'artwork' | 'coverXl' | 'coverLarge' | 'coverMedium'>): string | undefined {
  return (
    track.artwork?.hq ??
    normalizeYtmArtworkUrl(track.coverLarge, 500) ??
    normalizeYtmArtworkUrl(track.coverXl, 500) ??
    normalizeYtmArtworkUrl(track.coverMedium, 500)
  );
}

export function getAlbumHqUrl(album: Pick<Album, 'artwork' | 'coverXl' | 'coverLarge' | 'coverMedium'>): string | undefined {
  return (
    album.artwork?.hq ??
    normalizeYtmArtworkUrl(album.coverLarge, 500) ??
    normalizeYtmArtworkUrl(album.coverXl, 500) ??
    normalizeYtmArtworkUrl(album.coverMedium, 500)
  );
}

export function getArtistHqUrl(artist: Pick<Artist, 'pictureXl' | 'pictureLarge' | 'pictureMedium'>): string | undefined {
  return (
    normalizeYtmArtworkUrl(artist.pictureLarge, 500) ??
    normalizeYtmArtworkUrl(artist.pictureXl, 500) ??
    normalizeYtmArtworkUrl(artist.pictureMedium, 500)
  );
}

export function getPlaylistHqUrl(playlist: Pick<Playlist, 'coverXl' | 'coverLarge' | 'coverMedium'>): string | undefined {
  return (
    normalizeYtmArtworkUrl(playlist.coverLarge, 500) ??
    normalizeYtmArtworkUrl(playlist.coverXl, 500) ??
    normalizeYtmArtworkUrl(playlist.coverMedium, 500)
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
   * Лениво запрашивает 3K обложку через бесплатный Apple iTunes Search API (через IPC)
   * для открытого Cinema Mode. При отсутствии совпадения возвращает coverXl (1000px) или hq (500px).
   */
  async resolveUltraArtwork(track: Track): Promise<string | undefined> {
    if (track.artwork?.ultra) return track.artwork.ultra;

    const cached = this.cache.get(track.id);
    if (cached) return cached;

    const existing = this.inFlight.get(track.id);
    if (existing) return existing;

    const fallbackArtwork =
      normalizeYtmArtworkUrl(track.coverXl ?? getTrackHqUrl(track), 1200) ??
      getTrackHqUrl(track);
    const promise = this.fetchUltraFromItunes(track)
      .then((url) => {
        if (url) {
          this.cache.set(track.id, url);
          this.persistCache();
          return url;
        }
        return fallbackArtwork;
      })
      .catch(() => fallbackArtwork)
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
