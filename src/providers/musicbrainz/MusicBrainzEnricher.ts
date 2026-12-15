/**
 * Фоновый обогатитель дискографии через MusicBrainz WS2 API.
 * Все запросы идут строго через getPlatformBridge().httpRequest с User-Agent Enal/0.1.4,
 * глобальным rate-limiter (>= 1100 мс между запросами) и кэшированием (in-memory + localStorage).
 */
import {
  classifyAlbumCategory,
  getPlatformBridge,
  normalizeAlbumGroupKey,
  normalizeSearchText,
  parseYearFromDate,
  sortAlbumsByReleaseYear,
  type Album,
  type MusicBrainzReleaseMeta
} from '@core';

const MB_BASE = 'https://musicbrainz.org/ws/2';
const MB_HEADERS = {
  'User-Agent': 'Enal/0.1.4 (https://github.com/carlush/Enal)',
  Accept: 'application/json'
};
const MIN_INTERVAL_MS = 1100;
const STORAGE_KEY = 'enal:musicbrainz:artist-rg:v1';
const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_CACHED_ARTISTS = 120;

interface CachedArtistReleaseGroups {
  mbid: string;
  artistName: string;
  groups: MusicBrainzReleaseMeta[];
  updatedAt: number;
}

interface MbArtistSearchRaw {
  artists?: Array<{
    id?: string;
    name?: string;
    score?: number;
    type?: string;
  }>;
}

interface MbReleaseGroupRaw {
  id?: string;
  title?: string;
  'first-release-date'?: string;
  'primary-type'?: string;
  'secondary-types'?: string[];
}

interface MbReleaseGroupResponseRaw {
  'release-group-count'?: number;
  'release-groups'?: MbReleaseGroupRaw[];
}

export class MusicBrainzEnricher {
  private readonly memoryCache = new Map<string, CachedArtistReleaseGroups>();
  private readonly inFlight = new Map<string, Promise<CachedArtistReleaseGroups | null>>();
  private queueTail: Promise<void> = Promise.resolve();
  private lastRequestAtMs = 0;

  constructor() {
    this.loadPersistedCache();
  }

  private normalizeArtistKey(artistName: string): string {
    return normalizeSearchText(artistName);
  }

  private enqueueHttp<T>(url: string, timeoutMs = 10000): Promise<T> {
    const task = this.queueTail.then(async () => {
      const bridge = getPlatformBridge();

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const waitMs = Math.max(0, MIN_INTERVAL_MS - (Date.now() - this.lastRequestAtMs));
        if (waitMs > 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
        }

        this.lastRequestAtMs = Date.now();
        const res = await bridge.httpRequest<T>(url, {
          method: 'GET',
          headers: MB_HEADERS,
          timeoutMs
        });

        if (res.status === 503 || res.status === 429) {
          // MusicBrainz временно перегружен — ждём следующий слот и повторяем
          continue;
        }

        if (!res.ok) {
          throw new Error(`MusicBrainz HTTP ${res.status}`);
        }
        return res.data;
      }

      throw new Error('MusicBrainz rate-limit / 503');
    });

    this.queueTail = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  private async fetchArtistMbid(artistName: string): Promise<string | null> {
    const query = `artist:"${artistName.replace(/"/g, ' ').trim()}"`;
    const url = `${MB_BASE}/artist?query=${encodeURIComponent(query)}&fmt=json`;
    const data = await this.enqueueHttp<MbArtistSearchRaw>(url);
    const candidates = data.artists ?? [];
    if (candidates.length === 0) return null;

    const targetNorm = this.normalizeArtistKey(artistName);
    const ranked = [...candidates].sort((a, b) => {
      const aExact = this.normalizeArtistKey(a.name ?? '') === targetNorm ? 1 : 0;
      const bExact = this.normalizeArtistKey(b.name ?? '') === targetNorm ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return (b.score ?? 0) - (a.score ?? 0);
    });

    return ranked[0]?.id ?? null;
  }

  private async fetchReleaseGroupsForMbid(mbid: string): Promise<MusicBrainzReleaseMeta[]> {
    const allGroups: MusicBrainzReleaseMeta[] = [];
    const maxPages = 2;

    for (let page = 0; page < maxPages; page += 1) {
      const offset = page * 100;
      const url = `${MB_BASE}/release-group?artist=${encodeURIComponent(
        mbid
      )}&limit=100${offset > 0 ? `&offset=${offset}` : ''}&fmt=json`;
      const data = await this.enqueueHttp<MbReleaseGroupResponseRaw>(url);
      const batch = data['release-groups'] ?? [];

      for (const rg of batch) {
        if (!rg.title) continue;
        const firstDate = rg['first-release-date']?.trim() || undefined;
        const year = parseYearFromDate(firstDate);
        allGroups.push({
          title: rg.title,
          normalizedKey: normalizeAlbumGroupKey(rg.title),
          originalReleaseYear: year,
          firstReleaseDate: firstDate,
          primaryType: rg['primary-type'],
          secondaryTypes: rg['secondary-types'] ?? []
        });
      }

      const total = data['release-group-count'] ?? batch.length;
      if (offset + batch.length >= total || batch.length < 100) {
        break;
      }
    }

    return allGroups;
  }

  private async getOrFetchArtistReleaseGroups(
    artistName: string
  ): Promise<CachedArtistReleaseGroups | null> {
    const key = this.normalizeArtistKey(artistName);
    if (!key) return null;

    const cached = this.memoryCache.get(key);
    if (cached && Date.now() - cached.updatedAt < CACHE_TTL_MS && cached.groups.length > 0) {
      return cached;
    }

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    let promise: Promise<CachedArtistReleaseGroups | null> | null = null;
    promise = (async (): Promise<CachedArtistReleaseGroups | null> => {
      try {
        const mbid = await this.fetchArtistMbid(artistName);
        if (!mbid) return null;
        const groups = await this.fetchReleaseGroupsForMbid(mbid);
        if (groups.length === 0) return null;

        const record: CachedArtistReleaseGroups = {
          mbid,
          artistName,
          groups,
          updatedAt: Date.now()
        };
        this.memoryCache.set(key, record);
        this.persistCache();
        return record;
      } catch {
        // Фоновое обогащение безопасно деградирует без ошибок в UI
        return null;
      } finally {
        if (promise && this.inFlight.get(key) === promise) {
          this.inFlight.delete(key);
        }
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  /**
   * Обогащает дискографию артиста оригинальными годами (first-release-date) и secondary-types из MusicBrainz.
   */
  async enrichArtistDiscography(artistName: string, albums: Album[]): Promise<Album[]> {
    if (!artistName.trim() || albums.length === 0) return albums;

    const mbData = await this.getOrFetchArtistReleaseGroups(artistName);
    if (!mbData || mbData.groups.length === 0) return albums;

    // Индексируем release-groups по каноническому ключу, выбирая самый ранний оригинальный год
    const byKey = new Map<string, MusicBrainzReleaseMeta>();
    for (const rg of mbData.groups) {
      if (!rg.normalizedKey) continue;
      const existing = byKey.get(rg.normalizedKey);
      if (!existing) {
        byKey.set(rg.normalizedKey, rg);
        continue;
      }
      const existingHasSecondary = (existing.secondaryTypes?.length ?? 0) > 0;
      const currentHasSecondary = (rg.secondaryTypes?.length ?? 0) > 0;
      const existingYear = existing.originalReleaseYear ?? 9999;
      const currentYear = rg.originalReleaseYear ?? 9999;

      if (
        (existingHasSecondary && !currentHasSecondary) ||
        (existingHasSecondary === currentHasSecondary && currentYear < existingYear)
      ) {
        byKey.set(rg.normalizedKey, rg);
      }
    }

    const enriched = albums.map((album) => {
      const groupKey = album.canonicalGroupTitle || normalizeAlbumGroupKey(album.title);
      const mbMatch = byKey.get(groupKey);
      if (!mbMatch) return album;

      const updatedYear = mbMatch.originalReleaseYear ?? album.originalReleaseYear;
      const updatedEditions = album.editions?.map((ed) => {
        const edMatch = byKey.get(normalizeAlbumGroupKey(ed.title)) ?? mbMatch;
        return {
          ...ed,
          originalReleaseYear: edMatch.originalReleaseYear ?? ed.originalReleaseYear
        };
      });

      const candidate: Album = {
        ...album,
        originalReleaseYear: updatedYear,
        ...(updatedEditions ? { editions: updatedEditions } : {})
      };
      candidate.category = classifyAlbumCategory(candidate, mbMatch);
      return candidate;
    });

    return sortAlbumsByReleaseYear(enriched);
  }

  private loadPersistedCache(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, CachedArtistReleaseGroups>;
      const now = Date.now();
      for (const [key, entry] of Object.entries(parsed)) {
        if (entry?.mbid && Array.isArray(entry.groups) && now - entry.updatedAt < CACHE_TTL_MS) {
          this.memoryCache.set(key, entry);
        }
      }
    } catch {
      // Повреждённый кэш игнорируем
    }
  }

  private persistCache(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const entries = Array.from(this.memoryCache.entries())
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .slice(0, MAX_CACHED_ARTISTS);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Игнорируем переполнение localStorage
    }
  }
}
