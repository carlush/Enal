/**
 * Провайдер пользовательского Hi-Fi API (инстанс задаётся пользователем в настройках, без захардкоженных доменов).
 * Поддерживает поиск по ISRC (с ленивым добором ISRC из Deezer /track/{id}) и оба формата ответов: BTS-манифест или прямой аудиопоток.
 */
import type {
  AudioQualityMode,
  ServiceCheckResult,
  YtDlpResolveRequest,
  YtDlpResolveResponse
} from '../src/core/types';
import { normalizeText, stripParentheticals, tokenOverlap } from './innertube-player';
import { electronFetch, formatNetworkError } from './net-fetch';
import { loadAppSettings } from './proxy-manager';
import { secretStore } from './secret-store';
import type { StreamRegistrationPayload } from './ytdlp-engine';

interface CustomTrackCandidate {
  id: string;
  title: string;
  artist: string;
  isrc?: string;
  durationSec?: number;
  directUrl?: string;
}

interface BtsManifest {
  mimeType?: string;
  codecs?: string;
  urls?: string[];
}

function sanitizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('URL инстанса Custom Hi-Fi API не задан в настройках');
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Неподдерживаемый протокол Custom Hi-Fi API: ${parsed.protocol}`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

function buildAuthHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json, audio/*',
    'User-Agent': 'Enal/0.1.3 (Desktop)'
  };
  if (token) {
    headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  }
  return headers;
}

export class CustomHiFiStreamEngine {
  private readonly isrcCache = new Map<string, string | null>();

  async lookupDeezerIsrc(trackId: string): Promise<string | undefined> {
    const cleaned = trackId.startsWith('deezer:') ? trackId.slice(7) : trackId;
    if (!/^\d+$/.test(cleaned)) return undefined;

    if (this.isrcCache.has(cleaned)) {
      return this.isrcCache.get(cleaned) ?? undefined;
    }

    try {
      const res = await electronFetch(`https://api.deezer.com/track/${cleaned}`, {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'Enal/0.1.3 (Desktop)' }
      });
      if (!res.ok) {
        this.isrcCache.set(cleaned, null);
        return undefined;
      }
      const data = (await res.json()) as { isrc?: string };
      const isrc = typeof data.isrc === 'string' && data.isrc.trim() ? data.isrc.trim().toUpperCase() : null;
      this.isrcCache.set(cleaned, isrc);
      return isrc ?? undefined;
    } catch {
      return undefined;
    }
  }

  private extractCandidatesFromPayload(payload: unknown): CustomTrackCandidate[] {
    if (!payload || typeof payload !== 'object') return [];
    const obj = payload as Record<string, unknown>;
    const dataObj = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<
      string,
      unknown
    >;

    const rawList: unknown[] = Array.isArray(payload)
      ? payload
      : Array.isArray(dataObj.items)
        ? dataObj.items
        : Array.isArray((dataObj.tracks as { items?: unknown[] } | undefined)?.items)
          ? ((dataObj.tracks as { items?: unknown[] }).items ?? [])
          : Array.isArray(obj.tracks)
            ? obj.tracks
            : Array.isArray(obj.items)
              ? obj.items
              : [];

    const out: CustomTrackCandidate[] = [];
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const idVal = r.id ?? r.trackId;
      if (idVal === undefined || idVal === null) continue;

      const title = String(r.title ?? r.name ?? '');
      const artistObj = r.artist as { name?: string } | undefined;
      const artistsArr = Array.isArray(r.artists)
        ? (r.artists as Array<{ name?: string }>).map((a) => a.name).filter(Boolean).join(', ')
        : '';
      const artist = String(artistObj?.name ?? (artistsArr || (r.artistName ?? r.artist ?? '')));
      const isrc = typeof r.isrc === 'string' ? r.isrc.trim().toUpperCase() : undefined;
      const durationSec = Number(r.duration ?? r.durationSec ?? 0);
      const directUrl =
        typeof r.streamUrl === 'string'
          ? r.streamUrl
          : typeof r.url === 'string'
            ? r.url
            : undefined;

      if (title) {
        out.push({
          id: String(idVal),
          title,
          artist,
          isrc,
          durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : undefined,
          directUrl
        });
      }
    }

    return out;
  }

  private pickBestCandidate(
    candidates: CustomTrackCandidate[],
    req: YtDlpResolveRequest,
    targetIsrc?: string
  ): CustomTrackCandidate | null {
    if (candidates.length === 0) return null;

    if (targetIsrc) {
      const normalizedIsrc = targetIsrc.trim().toUpperCase();
      const exactIsrc = candidates.find((c) => c.isrc?.toUpperCase() === normalizedIsrc);
      if (exactIsrc) return exactIsrc;
    }

    const reqTitleCore = normalizeText(stripParentheticals(req.title));
    const reqArtistNorm = normalizeText(req.artist);

    const scored = candidates
      .map((c) => {
        const candTitleCore = normalizeText(stripParentheticals(c.title));
        const candArtistNorm = normalizeText(c.artist);
        let score = 0;

        const titleOverlap = tokenOverlap(reqTitleCore, candTitleCore);
        if (titleOverlap < 0.6) score -= 2000;
        else score += Math.round(titleOverlap * 100);

        if (candArtistNorm.includes(reqArtistNorm) || reqArtistNorm.includes(candArtistNorm)) {
          score += 50;
        } else {
          score += Math.round(tokenOverlap(reqArtistNorm, candArtistNorm) * 40);
        }

        if (c.durationSec && req.durationSec > 0) {
          const diff = Math.abs(c.durationSec - req.durationSec);
          if (diff <= 5) score += 30;
          else if (diff > 15) score -= 50;
        }
        return { c, score };
      })
      .sort((a, b) => b.score - a.score);

    return scored[0] && scored[0].score > 0 ? scored[0].c : null;
  }

  private async searchTracks(
    baseUrl: string,
    query: string,
    headers: Record<string, string>
  ): Promise<{ candidates: CustomTrackCandidate[]; mode: 'classic' | 'direct' }> {
    // Пробуем классический hifi-api (/search/?s=), затем прямой (/search/tracks?q=)
    const endpoints: Array<{ url: string; mode: 'classic' | 'direct' }> = [
      { url: `${baseUrl}/search/?s=${encodeURIComponent(query)}`, mode: 'classic' },
      { url: `${baseUrl}/search/tracks?q=${encodeURIComponent(query)}`, mode: 'direct' }
    ];

    let lastErr = 'Custom Hi-Fi API не вернул результатов';
    for (const ep of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await electronFetch(ep.url, {
          method: 'GET',
          headers,
          signal: controller.signal
        });
        if (!res.ok) {
          lastErr = `HTTP ${res.status} (${ep.mode})`;
          continue;
        }
        const json = await res.json();
        const candidates = this.extractCandidatesFromPayload(json);
        if (candidates.length > 0) {
          return { candidates, mode: ep.mode };
        }
      } catch (err) {
        lastErr = formatNetworkError(err);
      } finally {
        clearTimeout(timer);
      }
    }

    throw new Error(lastErr);
  }

  async resolveStream(params: {
    req: YtDlpResolveRequest;
    quality: AudioQualityMode;
    registerStream: (payload: StreamRegistrationPayload) => string;
  }): Promise<YtDlpResolveResponse> {
    const startedAt = Date.now();
    const settings = loadAppSettings();
    const baseUrl = sanitizeBaseUrl(settings.hifiApiUrl);
    const token = await secretStore.getSecret('hifiApiToken');
    const headers = buildAuthHeaders(token);

    // Если ISRC не пришёл в списке/плейлисте Deezer — подтягиваем из Deezer /track/{id} с кэшированием
    const targetIsrc = params.req.isrc || (await this.lookupDeezerIsrc(params.req.trackId));
    const searchStart = Date.now();
    const cleanQuery = `${stripParentheticals(params.req.artist)} ${stripParentheticals(params.req.title)}`.trim();

    let searchHit: { candidates: CustomTrackCandidate[]; mode: 'classic' | 'direct' } | null = null;
    if (targetIsrc) {
      try {
        searchHit = await this.searchTracks(baseUrl, targetIsrc, headers);
      } catch {
        // Fallback to artist + title below
      }
    }

    if (!searchHit || !this.pickBestCandidate(searchHit.candidates, params.req, targetIsrc)) {
      searchHit = await this.searchTracks(baseUrl, cleanQuery, headers);
    }

    const searchMs = Date.now() - searchStart;
    const matched = this.pickBestCandidate(searchHit.candidates, params.req, targetIsrc);
    if (!matched) {
      throw new Error(`Custom Hi-Fi API не нашёл студийное совпадение для «${cleanQuery}»`);
    }

    const resolveStart = Date.now();
    const qualityParam = params.quality === 'lossless' ? 'LOSSLESS' : 'HIGH';

    // Вариант А: /track/?id={id}&quality=... (классический hifi-api с base64 BTS или прямым потоком audio/*)
    const candidateTrackUrls = [
      matched.directUrl,
      `${baseUrl}/track/?id=${encodeURIComponent(matched.id)}&quality=${qualityParam}`,
      `${baseUrl}/track/${encodeURIComponent(matched.id)}?quality=${qualityParam}`
    ].filter((u): u is string => Boolean(u));

    let streamUrl = '';
    let mimeType = 'audio/flac';
    let codec = 'flac';
    let codecLabel = 'FLAC';
    let bitrateKbps = params.quality === 'lossless' ? 1411 : 320;
    let sampleRateHz = 44100;
    let bitDepth: number | undefined = params.quality === 'lossless' ? 16 : undefined;
    let lossless = params.quality === 'lossless';

    let resolvedOk = false;
    let lastErr = 'Не удалось получить аудиопоток Custom Hi-Fi';

    for (const trackUrl of candidateTrackUrls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const res = await electronFetch(trackUrl, {
          method: 'GET',
          headers,
          signal: controller.signal
        });

        if (!res.ok) {
          await res.body?.cancel().catch(() => undefined);
          lastErr = `Custom Hi-Fi HTTP ${res.status}`;
          continue;
        }

        const cType = (res.headers.get('content-type') ?? '').toLowerCase();
        if (cType.startsWith('audio/')) {
          await res.body?.cancel().catch(() => undefined);
          streamUrl = trackUrl;
          mimeType = cType.split(';')[0].trim();
          const isFlac = mimeType.includes('flac');
          codec = isFlac ? 'flac' : mimeType.includes('mpeg') ? 'mp3' : 'mp4a.40.2';
          codecLabel = isFlac ? 'FLAC' : mimeType.includes('mpeg') ? 'MP3' : 'AAC';
          lossless = isFlac;
          bitDepth = isFlac ? 16 : undefined;
          bitrateKbps = isFlac ? 1411 : 320;
          resolvedOk = true;
          break;
        }

        const json = (await res.json()) as {
          manifest?: string;
          manifestMimeType?: string;
          bitDepth?: number;
          sampleRate?: number;
          OriginalTrackUrl?: string;
          url?: string;
          streamUrl?: string;
          data?: {
            manifest?: string;
            manifestMimeType?: string;
            bitDepth?: number;
            sampleRate?: number;
            OriginalTrackUrl?: string;
            url?: string;
          };
        };

        const payload = json.data ?? json;
        if (payload.manifest) {
          const decoded = Buffer.from(payload.manifest, 'base64').toString('utf8');
          const bts = JSON.parse(decoded) as BtsManifest;
          const btsUrl = bts.urls?.[0];
          if (btsUrl) {
            streamUrl = btsUrl;
            mimeType = bts.mimeType || 'audio/flac';
            const lowerMime = `${mimeType} ${bts.codecs ?? ''}`.toLowerCase();
            const isFlac = lowerMime.includes('flac');
            codec = bts.codecs || (isFlac ? 'flac' : 'mp4a.40.2');
            codecLabel = isFlac ? 'FLAC' : 'AAC';
            lossless = isFlac;
            sampleRateHz = payload.sampleRate ?? 44100;
            bitDepth = isFlac ? (payload.bitDepth ?? 16) : undefined;
            bitrateKbps = isFlac
              ? Math.round((sampleRateHz * (bitDepth ?? 16) * 2) / 1000 * 0.65)
              : 320;
            resolvedOk = true;
            break;
          }
        }

        const directFieldUrl = payload.OriginalTrackUrl ?? payload.url ?? json.streamUrl;
        if (directFieldUrl) {
          streamUrl = directFieldUrl;
          lossless = params.quality === 'lossless';
          mimeType = lossless ? 'audio/flac' : 'audio/mp4';
          codec = lossless ? 'flac' : 'mp4a.40.2';
          codecLabel = lossless ? 'FLAC' : 'AAC';
          bitDepth = lossless ? (payload.bitDepth ?? 16) : undefined;
          sampleRateHz = payload.sampleRate ?? 44100;
          bitrateKbps = lossless ? 1411 : 320;
          resolvedOk = true;
          break;
        }
      } catch (err) {
        lastErr = formatNetworkError(err);
      } finally {
        clearTimeout(timer);
      }
    }

    if (!resolvedOk || !streamUrl) {
      throw new Error(lastErr);
    }

    // Проверка CDN Range (bytes=0-1023)
    const rangeCtrl = new AbortController();
    const rangeTimer = setTimeout(() => rangeCtrl.abort(), 5000);
    try {
      const rangeHeaders: Record<string, string> = {
        Range: 'bytes=0-1023'
      };
      if (token && streamUrl.startsWith(baseUrl)) {
        rangeHeaders.Authorization = headers.Authorization;
      }
      const probe = await electronFetch(streamUrl, {
        method: 'GET',
        headers: rangeHeaders,
        signal: rangeCtrl.signal
      });
      await probe.body?.cancel().catch(() => undefined);
      if (!probe.ok && probe.status !== 206) {
        throw new Error(`Custom Hi-Fi Range HTTP ${probe.status}`);
      }
    } finally {
      clearTimeout(rangeTimer);
    }

    const proxyHeaders: Record<string, string> = {
      'User-Agent': 'Enal/0.1.3 (Desktop)'
    };
    if (token && streamUrl.startsWith(baseUrl)) {
      proxyHeaders.Authorization = headers.Authorization;
    }

    const proxyUrl = params.registerStream({
      trackKey: `custom-hifi:${matched.id}:${codecLabel}`,
      sourceUrl: streamUrl,
      webpageUrl: '',
      httpHeaders: proxyHeaders,
      mimeType,
      ext: lossless ? 'flac' : 'm4a',
      formatSelector: qualityParam,
      isHls: false
    });

    const resolveMs = Date.now() - resolveStart;
    const totalMs = Date.now() - startedAt;

    return {
      streamUrl: proxyUrl,
      mimeType,
      isHls: false,
      codec,
      codecLabel,
      bitrateKbps,
      sampleRateHz,
      ...(bitDepth ? { bitDepth } : {}),
      lossless,
      sourceProvider: 'Custom Hi-Fi API',
      cacheMode: 'stream',
      engine: 'custom-hifi',
      sourceId: matched.id,
      matchedTitle: matched.title,
      matchedArtist: matched.artist || params.req.artist,
      matchedDurationSec: matched.durationSec ?? params.req.durationSec,
      matchScore: 950,
      matchLabel: 'Custom Hi-Fi',
      expiresAt: Date.now() + 2 * 60 * 60 * 1000,
      timings: {
        searchMs,
        resolveMs,
        totalMs
      }
    };
  }

  async testConnection(baseUrlOverride?: string, tokenOverride?: string): Promise<ServiceCheckResult> {
    const t0 = Date.now();
    try {
      const settings = loadAppSettings();
      const rawUrl = baseUrlOverride ?? settings.hifiApiUrl;
      const baseUrl = sanitizeBaseUrl(rawUrl);
      const token =
        tokenOverride !== undefined
          ? tokenOverride.trim() || null
          : await secretStore.getSecret('hifiApiToken');
      const headers = buildAuthHeaders(token);

      const hit = await this.searchTracks(baseUrl, 'Daft Punk Get Lucky', headers);
      return {
        ok: true,
        latencyMs: Date.now() - t0,
        statusText: `Custom Hi-Fi доступен (${hit.mode})`,
        detail: `Найдено ${hit.candidates.length} совпадений по тестовому запросу`
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        statusText: 'Custom Hi-Fi API недоступен',
        detail: formatNetworkError(err)
      };
    }
  }
}

export const customHiFiEngine = new CustomHiFiStreamEngine();
