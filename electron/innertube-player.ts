/**
 * Нативный 1-в-1 резолвер аудиопотоков YouTube Music через прямой InnerTube API.
 * При наличии videoId идёт напрямую в /youtubei/v1/player без текстового поиска и без yt-dlp.
 */
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AudioQualityMode,
  StreamResolveRequest,
  StreamResolveResponse
} from '../src/core/types';
import { electronFetch, formatNetworkError } from './net-fetch';
import type { StreamRegistrationPayload } from './stream-proxy';

const YTM_HOME_URL = 'https://music.youtube.com/';
const YTM_SEARCH_URL = 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false';
const YT_SEARCH_URL = 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false';
const YT_PLAYER_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';
const YTM_SONGS_FILTER_PARAMS = 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV';
const TRACK_MATCHES_MAX_ENTRIES = 2000;
const VISITOR_DATA_TTL_MS = 30 * 60 * 1000;
const VALID_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export interface TrackMatchRecord {
  videoId: string;
  title: string;
  channel: string;
  album?: string;
  durationSec: number;
  score?: number;
  updatedAt: number;
}

export interface YtmSongCandidate {
  id: string;
  title: string;
  artist: string;
  channel: string;
  album?: string;
  durationSec: number;
  isTopic: boolean;
  isYtmSong: boolean;
}

interface InnerTubeAdaptiveFormat {
  itag?: number;
  url?: string;
  mimeType?: string;
  bitrate?: number;
  averageBitrate?: number;
  audioSampleRate?: string;
}

interface InnerTubePlayerResponse {
  playabilityStatus?: {
    status?: string;
    reason?: string;
  };
  streamingData?: {
    adaptiveFormats?: InnerTubeAdaptiveFormat[];
  };
}

interface PlayerClientProfile {
  name: string;
  userAgent: string;
  client: Record<string, unknown>;
}

const PLAYER_CLIENTS: PlayerClientProfile[] = [
  {
    name: 'ANDROID_VR',
    userAgent:
      'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    client: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.60.19',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12',
      hl: 'en',
      gl: 'US'
    }
  },
  {
    name: 'IOS',
    userAgent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X)',
    client: {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl: 'en',
      gl: 'US'
    }
  },
  {
    name: 'ANDROID',
    userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 13) gzip',
    client: {
      clientName: 'ANDROID',
      clientVersion: '20.10.38',
      androidSdkVersion: 33,
      osName: 'Android',
      osVersion: '13',
      hl: 'en',
      gl: 'US'
    }
  }
];

export const ANTI_STUDIO_KEYWORDS = [
  'live',
  'concert',
  'tour',
  'unplugged',
  'acoustic',
  'session',
  'mtv',
  'remix',
  'cover',
  'karaoke',
  'instrumental',
  'slowed',
  'sped up',
  'full album',
  'full lp',
  'album stream',
  'compilation',
  'megamix',
  '1 hour'
];

export interface InnerTubeStage1Result {
  candidate: YtmSongCandidate;
  score: number;
  visitorData?: string;
  searchMs: number;
  fromMatchCache: boolean;
}

export interface InnerTubeResolveOutput {
  response: StreamResolveResponse;
  candidate: YtmSongCandidate;
  directMatch: boolean;
  searchMs: number;
  resolveMs: number;
  totalMs: number;
}

export class InnerTubeAudioPlayer {
  private matchCache: Map<string, TrackMatchRecord> | null = null;
  private cachedVisitorData: string | undefined;
  private visitorDataFetchedAt = 0;

  private getMatchCachePath(): string {
    return path.join(app.getPath('userData'), 'track-matches.json');
  }

  private ensureMatchCacheLoaded(): Map<string, TrackMatchRecord> {
    if (this.matchCache) return this.matchCache;
    const map = new Map<string, TrackMatchRecord>();
    try {
      const filePath = this.getMatchCachePath();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as Record<string, TrackMatchRecord>;
        for (const [trackId, record] of Object.entries(parsed)) {
          if (record?.videoId) {
            map.set(trackId, record);
          }
        }
      }
    } catch {
      // Повреждённый кэш игнорируем
    }
    this.matchCache = map;
    return map;
  }

  private persistMatchCache(): void {
    const cache = this.ensureMatchCacheLoaded();
    try {
      const filePath = this.getMatchCachePath();
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const entries = Array.from(cache.entries())
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .slice(0, TRACK_MATCHES_MAX_ENTRIES);
      const tmpPath = `${filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(Object.fromEntries(entries), null, 2), 'utf8');
      fs.renameSync(tmpPath, filePath);
    } catch {
      // Ошибка записи кэша не должна ломать воспроизведение
    }
  }

  getCachedMatch(trackId: string): TrackMatchRecord | undefined {
    return this.ensureMatchCacheLoaded().get(trackId);
  }

  saveMatch(trackId: string, candidate: YtmSongCandidate, score?: number): void {
    const cache = this.ensureMatchCacheLoaded();
    cache.set(trackId, {
      videoId: candidate.id,
      title: candidate.title,
      channel: candidate.channel,
      album: candidate.album,
      durationSec: candidate.durationSec,
      score,
      updatedAt: Date.now()
    });
    this.persistMatchCache();
  }

  deleteMatch(trackId: string): void {
    const cache = this.ensureMatchCacheLoaded();
    if (cache.delete(trackId)) {
      this.persistMatchCache();
    }
  }

  clearMatchCache(): void {
    this.matchCache = new Map();
    try {
      const filePath = this.getMatchCachePath();
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  private async ensureVisitorData(force = false): Promise<string | undefined> {
    if (
      !force &&
      this.cachedVisitorData &&
      this.cachedVisitorData.length > 80 &&
      Date.now() - this.visitorDataFetchedAt < VISITOR_DATA_TTL_MS
    ) {
      return this.cachedVisitorData;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await electronFetch(YTM_HOME_URL, {
        method: 'GET',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        },
        signal: controller.signal
      });
      if (res.ok) {
        const html = await res.text();
        const vd = html.split('"VISITOR_DATA":"')[1]?.split('"')[0];
        if (vd && vd.length > 20) {
          this.cachedVisitorData = vd;
          this.visitorDataFetchedAt = Date.now();
        }
      }
    } catch {
      // Отсутствие visitorData не фатально — продолжаем без него
    } finally {
      clearTimeout(timer);
    }

    return this.cachedVisitorData;
  }

  async resolveFastAudio(params: {
    req: StreamResolveRequest;
    quality: AudioQualityMode;
    registerStream: (payload: StreamRegistrationPayload) => string;
    onLog?: (line: string) => void;
  }): Promise<InnerTubeResolveOutput> {
    const { req, quality, registerStream, onLog } = params;
    const totalStart = Date.now();
    const excludeSet = new Set(req.excludeVideoIds ?? []);

    const directVideoId =
      req.videoId && VALID_VIDEO_ID_RE.test(req.videoId.trim()) && !excludeSet.has(req.videoId.trim())
        ? req.videoId.trim()
        : undefined;

    let candidate: YtmSongCandidate;
    let searchMs = 0;
    let score = 1000;
    let directMatch = false;
    let playerRes: {
      streamUrl: string;
      userAgent: string;
      mimeType: string;
      codec: string;
      codecLabel: string;
      bitrateKbps: number;
      sampleRateHz: number;
      ext: string;
    };

    if (directVideoId) {
      // Прямой 1-в-1 резолв потока по точному videoId из каталога YTM (без поиска и угадывания)
      directMatch = true;
      candidate = {
        id: directVideoId,
        title: req.title,
        artist: req.artist,
        channel: req.artist,
        album: req.album,
        durationSec: req.durationSec,
        isTopic: true,
        isYtmSong: true
      };
      const visitorData = await this.ensureVisitorData();
      const stage2Start = Date.now();
      playerRes = await this.resolvePlayerStreamWithProbe(directVideoId, quality, visitorData);
      const resolveMs = Date.now() - stage2Start;
      const totalMs = Date.now() - totalStart;

      return this.buildResolveOutput({
        req,
        candidate,
        directMatch,
        score,
        searchMs: 0,
        resolveMs,
        totalMs,
        playerRes,
        registerStream
      });
    }

    // Запасной путь только для старых сохранённых треков без videoId (например, миграция с v0.1.x)
    const stage1 = await this.resolveStudioCandidate(req, excludeSet);
    candidate = stage1.candidate;
    searchMs = stage1.searchMs;
    score = stage1.score;

    const stage2Start = Date.now();
    try {
      const visitorData = await this.ensureVisitorData();
      playerRes = await this.resolvePlayerStreamWithProbe(
        candidate.id,
        quality,
        visitorData ?? stage1.visitorData
      );
    } catch (firstErr) {
      if (stage1.fromMatchCache) {
        onLog?.(
          `[InnerTube] Кэшированный videoId=${candidate.id} недоступен (${formatNetworkError(firstErr)}), перепоиск...`
        );
        excludeSet.add(candidate.id);
        this.deleteMatch(req.trackId);
        const reSearch = await this.resolveStudioCandidate(
          { ...req, forceRefresh: true },
          excludeSet
        );
        candidate = reSearch.candidate;
        searchMs += reSearch.searchMs;
        score = reSearch.score;
        playerRes = await this.resolvePlayerStreamWithProbe(
          candidate.id,
          quality,
          reSearch.visitorData ?? this.cachedVisitorData
        );
      } else {
        throw firstErr;
      }
    }

    const resolveMs = Date.now() - stage2Start;
    const totalMs = Date.now() - totalStart;

    return this.buildResolveOutput({
      req,
      candidate,
      directMatch: false,
      score,
      searchMs,
      resolveMs,
      totalMs,
      playerRes,
      registerStream
    });
  }

  private buildResolveOutput(params: {
    req: StreamResolveRequest;
    candidate: YtmSongCandidate;
    directMatch: boolean;
    score: number;
    searchMs: number;
    resolveMs: number;
    totalMs: number;
    playerRes: {
      streamUrl: string;
      userAgent: string;
      mimeType: string;
      codec: string;
      codecLabel: string;
      bitrateKbps: number;
      sampleRateHz: number;
      ext: string;
    };
    registerStream: (payload: StreamRegistrationPayload) => string;
  }): InnerTubeResolveOutput {
    const {
      req,
      candidate,
      directMatch,
      score,
      searchMs,
      resolveMs,
      totalMs,
      playerRes,
      registerStream
    } = params;

    const webpageUrl = `https://music.youtube.com/watch?v=${candidate.id}`;
    const proxyUrl = registerStream({
      trackKey: `youtube:${req.trackId}:${candidate.id}`,
      sourceUrl: playerRes.streamUrl,
      webpageUrl,
      httpHeaders: {
        'User-Agent': playerRes.userAgent
      },
      mimeType: playerRes.mimeType,
      ext: playerRes.ext,
      isHls: false
    });

    const response: StreamResolveResponse = {
      streamUrl: proxyUrl,
      mimeType: playerRes.mimeType,
      isHls: false,
      codec: playerRes.codec,
      codecLabel: playerRes.codecLabel,
      bitrateKbps: playerRes.bitrateKbps,
      sampleRateHz: playerRes.sampleRateHz,
      lossless: false,
      sourceProvider: 'YouTube Music',
      cacheMode: 'stream',
      engine: 'innertube',
      sourceId: candidate.id,
      matchedTitle: candidate.title,
      matchedArtist: candidate.artist || candidate.channel || req.artist,
      matchedDurationSec: candidate.durationSec || req.durationSec,
      matchScore: score,
      matchLabel: directMatch ? 'YouTube Music · 1:1' : 'YouTube Music',
      expiresAt: parseExpireTimestampMs(playerRes.streamUrl),
      timings: {
        searchMs,
        resolveMs,
        totalMs
      }
    };

    return {
      response,
      candidate,
      directMatch,
      searchMs,
      resolveMs,
      totalMs
    };
  }

  async resolveStudioCandidate(
    req: StreamResolveRequest,
    excludeSet: Set<string>
  ): Promise<InnerTubeStage1Result> {
    const cached = !req.forceRefresh ? this.getCachedMatch(req.trackId) : undefined;
    if (cached && !excludeSet.has(cached.videoId)) {
      if (isDurationMismatch(req.durationSec, cached.durationSec)) {
        this.deleteMatch(req.trackId);
        excludeSet.add(cached.videoId);
      } else {
        return {
          candidate: {
            id: cached.videoId,
            title: cached.title,
            artist: cached.channel,
            channel: cached.channel,
            album: cached.album,
            durationSec: cached.durationSec,
            isTopic: cached.channel.toLowerCase().includes('topic'),
            isYtmSong: true
          },
          score: cached.score ?? 120,
          visitorData: this.cachedVisitorData,
          searchMs: 0,
          fromMatchCache: true
        };
      }
    }

    const searchStart = Date.now();
    const cleanArtist = stripParentheticals(req.artist);
    const cleanTitle = stripParentheticals(req.title);
    const cleanAlbum = req.album ? sanitizeAlbumHint(req.album) : '';
    const baseQuery = `${cleanArtist} ${cleanTitle}`.trim();
    const primaryQuery = cleanAlbum ? `${baseQuery} ${cleanAlbum}` : baseQuery;

    let ytmSearch = await this.searchYtmSongs(primaryQuery, YTM_SONGS_FILTER_PARAMS);
    let ranked = rankCandidates(ytmSearch.candidates, req, excludeSet);

    if (cleanAlbum && (ranked.length === 0 || ranked[0].score < 45)) {
      const noAlbumSearch = await this.searchYtmSongs(baseQuery, YTM_SONGS_FILTER_PARAMS);
      if (noAlbumSearch.visitorData) ytmSearch.visitorData = noAlbumSearch.visitorData;
      const noAlbumRanked = rankCandidates(noAlbumSearch.candidates, req, excludeSet);
      if (
        noAlbumRanked.length > 0 &&
        (ranked.length === 0 || noAlbumRanked[0].score > ranked[0].score)
      ) {
        ranked = noAlbumRanked;
      }
    }

    if (ranked.length === 0 || ranked[0].score <= -500) {
      try {
        const unfilteredYtm = await this.searchYtmSongs(baseQuery, undefined);
        if (unfilteredYtm.visitorData) ytmSearch.visitorData = unfilteredYtm.visitorData;
        const unfilteredRanked = rankCandidates(unfilteredYtm.candidates, req, excludeSet);
        if (
          unfilteredRanked.length > 0 &&
          (ranked.length === 0 || unfilteredRanked[0].score > ranked[0].score)
        ) {
          ranked = unfilteredRanked;
        }
      } catch {
        // Пробуем общий поиск YouTube ниже
      }
    }

    if (ranked.length === 0 || ranked[0].score <= -500) {
      try {
        const ytGeneral = await this.searchYoutubeGeneral(baseQuery);
        if (ytGeneral.visitorData && !ytmSearch.visitorData) {
          ytmSearch.visitorData = ytGeneral.visitorData;
        }
        const ytRanked = rankCandidates(ytGeneral.candidates, req, excludeSet);
        if (ytRanked.length > 0 && (ranked.length === 0 || ytRanked[0].score > ranked[0].score)) {
          ranked = ytRanked;
        }
      } catch {
        // Ошибку вернём единым исключением ниже
      }
    }

    const searchMs = Date.now() - searchStart;

    if (ranked.length === 0 || ranked[0].score <= -500) {
      throw new Error(
        `YouTube Music не нашёл подходящую версию для «${req.artist} — ${req.title}»`
      );
    }

    const best = ranked[0];
    if (req.trackId && req.trackId !== 'diag') {
      this.saveMatch(req.trackId, best.candidate, best.score);
    }

    return {
      candidate: best.candidate,
      score: best.score,
      visitorData: ytmSearch.visitorData,
      searchMs,
      fromMatchCache: false
    };
  }

  private async searchYtmSongs(
    query: string,
    params: string | undefined = YTM_SONGS_FILTER_PARAMS
  ): Promise<{ candidates: YtmSongCandidate[]; visitorData?: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await electronFetch(YTM_SEARCH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Origin: 'https://music.youtube.com',
          Referer: 'https://music.youtube.com/'
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB_REMIX',
              clientVersion: '1.20241218.01.00',
              hl: 'en',
              gl: 'US'
            }
          },
          query,
          ...(params ? { params } : {})
        }),
        signal: controller.signal
      });

      if (!res.ok) {
        throw new Error(`YTM search HTTP ${res.status}`);
      }

      const json = (await res.json()) as {
        responseContext?: { visitorData?: string };
      };

      const visitorData = json?.responseContext?.visitorData;
      if (visitorData && (!this.cachedVisitorData || visitorData.length > this.cachedVisitorData.length)) {
        this.cachedVisitorData = visitorData;
      }

      const candidates = extractSearchCandidates(json, Boolean(params));
      return { candidates, visitorData };
    } catch (err) {
      throw new Error(`InnerTube /search ошибка: ${formatNetworkError(err)}`, { cause: err });
    } finally {
      clearTimeout(timer);
    }
  }

  private async searchYoutubeGeneral(
    query: string
  ): Promise<{ candidates: YtmSongCandidate[]; visitorData?: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await electronFetch(YT_SEARCH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Origin: 'https://www.youtube.com',
          Referer: 'https://www.youtube.com/'
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20241218.01.00',
              hl: 'en',
              gl: 'US'
            }
          },
          query
        }),
        signal: controller.signal
      });

      if (!res.ok) {
        throw new Error(`YT search HTTP ${res.status}`);
      }

      const json = (await res.json()) as {
        responseContext?: { visitorData?: string };
      };

      const visitorData = json?.responseContext?.visitorData;
      const candidates = extractSearchCandidates(json, false);
      return { candidates, visitorData };
    } catch (err) {
      throw new Error(`YouTube /search ошибка: ${formatNetworkError(err)}`, { cause: err });
    } finally {
      clearTimeout(timer);
    }
  }

  private async resolvePlayerStreamWithProbe(
    videoId: string,
    quality: AudioQualityMode,
    visitorData?: string
  ): Promise<{
    streamUrl: string;
    userAgent: string;
    mimeType: string;
    codec: string;
    codecLabel: string;
    bitrateKbps: number;
    sampleRateHz: number;
    ext: string;
  }> {
    let lastError = 'Прямой аудиопоток InnerTube недоступен';

    for (const profile of PLAYER_CLIENTS) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const clientPayload = {
          ...profile.client,
          ...(visitorData ? { visitorData } : {})
        };

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': profile.userAgent
        };
        if (visitorData) {
          headers['X-Goog-Visitor-Id'] = visitorData;
        }

        const res = await electronFetch(YT_PLAYER_URL, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            context: {
              client: clientPayload
            },
            videoId,
            contentCheckOk: true,
            racyCheckOk: true
          }),
          signal: controller.signal
        });

        if (!res.ok) {
          lastError = `${profile.name}: HTTP ${res.status}`;
          continue;
        }

        const data = (await res.json()) as InnerTubePlayerResponse;
        const playStatus = data.playabilityStatus?.status;
        if (playStatus !== 'OK') {
          lastError = `${profile.name}: ${playStatus ?? 'UNKNOWN'} ${data.playabilityStatus?.reason ?? ''}`.trim();
          continue;
        }

        const formats = (data.streamingData?.adaptiveFormats ?? []).filter(
          (f) => Boolean(f.url) && Boolean(f.mimeType?.toLowerCase().startsWith('audio/'))
        );

        const selected = selectBestAudioFormat(formats, quality);
        if (!selected || !selected.url) {
          lastError = `${profile.name}: нет прямого аудиоформата`;
          continue;
        }

        // Быстрый проверочный Range-запрос (bytes=0-1023), чтобы гарантировать отсутствие 403 на CDN
        await probeStreamRange(selected.url, profile.userAgent);

        const parsedMeta = parseFormatMetadata(selected);
        return {
          streamUrl: selected.url,
          userAgent: profile.userAgent,
          ...parsedMeta
        };
      } catch (err) {
        lastError = `${profile.name}: ${formatNetworkError(err)}`;
      } finally {
        clearTimeout(timer);
      }
    }

    throw new Error(lastError);
  }
}

async function probeStreamRange(streamUrl: string, userAgent: string): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await electronFetch(streamUrl, {
      method: 'GET',
      headers: {
        'User-Agent': userAgent,
        Range: 'bytes=0-1023'
      },
      signal: controller.signal
    });
    await res.body?.cancel().catch(() => undefined);
    if (res.status !== 206 && res.status !== 200) {
      throw new Error(`CDN Range HTTP ${res.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

function selectBestAudioFormat(
  formats: InnerTubeAdaptiveFormat[],
  _quality: AudioQualityMode
): InnerTubeAdaptiveFormat | undefined {
  if (formats.length === 0) return undefined;

  const byBitrateDesc = (a: InnerTubeAdaptiveFormat, b: InnerTubeAdaptiveFormat) =>
    (b.averageBitrate ?? b.bitrate ?? 0) - (a.averageBitrate ?? a.bitrate ?? 0);

  const highOpus = formats
    .filter((f) => f.itag === 774 || f.itag === 251)
    .sort(byBitrateDesc);
  if (highOpus.length > 0) return highOpus[0];

  const opusFormats = formats
    .filter((f) => {
      const m = (f.mimeType ?? '').toLowerCase();
      return m.includes('opus') || m.includes('audio/webm');
    })
    .sort(byBitrateDesc);
  if (opusFormats.length > 0) return opusFormats[0];

  const itag140 = formats.find((f) => f.itag === 140);
  if (itag140) return itag140;

  return [...formats].sort(byBitrateDesc)[0];
}

function parseFormatMetadata(format: InnerTubeAdaptiveFormat): {
  mimeType: string;
  codec: string;
  codecLabel: string;
  bitrateKbps: number;
  sampleRateHz: number;
  ext: string;
} {
  const rawMime = (format.mimeType ?? '').toLowerCase();
  const isOpus = rawMime.includes('opus') || rawMime.includes('webm');
  const rawBitrate = format.averageBitrate ?? format.bitrate ?? (isOpus ? 135000 : 128000);
  const bitrateKbps = Math.max(32, Math.round(rawBitrate / 1000));
  const parsedSr = format.audioSampleRate ? Number(format.audioSampleRate) : NaN;
  const sampleRateHz =
    Number.isFinite(parsedSr) && parsedSr > 0 ? parsedSr : isOpus ? 48000 : 44100;

  if (isOpus) {
    return {
      mimeType: 'audio/webm; codecs="opus"',
      codec: 'opus',
      codecLabel: 'OPUS',
      bitrateKbps,
      sampleRateHz,
      ext: 'webm'
    };
  }

  return {
    mimeType: 'audio/mp4; codecs="mp4a.40.2"',
    codec: 'mp4a.40.2',
    codecLabel: 'AAC',
    bitrateKbps,
    sampleRateHz,
    ext: 'm4a'
  };
}

function extractSearchCandidates(root: unknown, isYtmSongsTab = true): YtmSongCandidate[] {
  const results: YtmSongCandidate[] = [];
  const seenIds = new Set<string>();

  function walk(node: unknown): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    const obj = node as Record<string, unknown>;
    const renderer = obj.musicResponsiveListItemRenderer as
      | {
          playlistItemData?: { videoId?: string };
          overlay?: {
            musicItemThumbnailOverlayRenderer?: {
              content?: {
                musicPlayButtonRenderer?: {
                  playNavigationEndpoint?: { watchEndpoint?: { videoId?: string } };
                };
              };
            };
          };
          flexColumns?: Array<{
            musicResponsiveListItemFlexColumnRenderer?: {
              text?: {
                runs?: Array<{ text?: string }>;
              };
            };
          }>;
        }
      | undefined;

    if (renderer) {
      const videoId =
        renderer.playlistItemData?.videoId ??
        renderer.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
          ?.playNavigationEndpoint?.watchEndpoint?.videoId;

      if (videoId && !seenIds.has(videoId)) {
        const cols = (renderer.flexColumns ?? []).map((c) =>
          (c.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [])
            .map((r) => r.text ?? '')
            .join('')
            .trim()
        );
        const title = cols[0] ?? '';
        const metaLine = cols[1] ?? '';
        const metaParts = metaLine
          .split(/\s*[•·]\s*/)
          .map((p) => p.trim())
          .filter(Boolean);

        let durationSec = 0;
        const durationIdx = metaParts.findIndex((p) => /^\d{1,2}:\d{2}(?::\d{2})?$/.test(p));
        if (durationIdx >= 0) {
          durationSec = parseDurationText(metaParts[durationIdx]);
        }

        const nonDurParts = metaParts.filter((_, idx) => idx !== durationIdx);
        let isExplicitSong = isYtmSongsTab;
        if (nonDurParts.length > 1 && /^(song|песня|video|видео)$/i.test(nonDurParts[0])) {
          isExplicitSong = /^(song|песня)$/i.test(nonDurParts[0]);
          nonDurParts.shift();
        }

        const artist = nonDurParts[0] ?? '';
        const album = nonDurParts.length > 1 ? nonDurParts.slice(1).join(' • ') : undefined;

        if (title) {
          seenIds.add(videoId);
          results.push({
            id: videoId,
            title,
            artist,
            channel: isExplicitSong && artist ? `${artist} - Topic` : artist,
            album,
            durationSec,
            isTopic: isExplicitSong || artist.toLowerCase().includes('topic'),
            isYtmSong: isExplicitSong
          });
        }
      }
    }

    const videoRenderer = obj.videoRenderer as
      | {
          videoId?: string;
          title?: { runs?: Array<{ text?: string }>; simpleText?: string };
          ownerText?: { runs?: Array<{ text?: string }> };
          longBylineText?: { runs?: Array<{ text?: string }> };
          lengthText?: { simpleText?: string };
        }
      | undefined;

    if (videoRenderer?.videoId && !seenIds.has(videoRenderer.videoId)) {
      const title =
        (videoRenderer.title?.runs ?? []).map((r) => r.text ?? '').join('').trim() ||
        videoRenderer.title?.simpleText?.trim() ||
        '';
      const channel = (
        videoRenderer.ownerText?.runs ??
        videoRenderer.longBylineText?.runs ??
        []
      )
        .map((r) => r.text ?? '')
        .join('')
        .trim();
      const durationSec = videoRenderer.lengthText?.simpleText
        ? parseDurationText(videoRenderer.lengthText.simpleText)
        : 0;

      if (title) {
        seenIds.add(videoRenderer.videoId);
        results.push({
          id: videoRenderer.videoId,
          title,
          artist: channel,
          channel,
          durationSec,
          isTopic: channel.toLowerCase().includes('topic'),
          isYtmSong: false
        });
      }
    }

    for (const val of Object.values(obj)) {
      walk(val);
    }
  }

  walk(root);
  return results;
}

export function rankCandidates(
  candidates: YtmSongCandidate[],
  req: StreamResolveRequest,
  excludeSet?: Set<string>
): Array<{ candidate: YtmSongCandidate; score: number }> {
  return candidates
    .filter((c) => Boolean(c.id) && (!excludeSet || !excludeSet.has(c.id)))
    .map((candidate) => ({
      candidate,
      score: scoreStudioCandidate(candidate, req)
    }))
    .sort((a, b) => b.score - a.score);
}

export function extractTitleCore(value: string): string {
  return normalizeText(
    stripParentheticals(value).replace(
      /\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|single\s+version|radio\s+edit|album\s+version|edit|mono|stereo)\b.*$/i,
      ''
    )
  );
}

export function isDurationMismatch(
  reqDurationSec: number,
  candidateDurationSec: number
): boolean {
  if (reqDurationSec <= 0 || candidateDurationSec <= 0) return false;
  const maxAllowedDiff = Math.max(30, reqDurationSec * 0.35);
  return Math.abs(reqDurationSec - candidateDurationSec) > maxAllowedDiff;
}

/**
 * Жёсткий анти-концертный скоринг студийных версий, защита ядра названия и гейт длительности.
 */
export function scoreStudioCandidate(
  candidate: YtmSongCandidate,
  req: StreamResolveRequest
): number {
  if (isDurationMismatch(req.durationSec, candidate.durationSec)) {
    return -10000;
  }

  const reqTitleNorm = normalizeText(req.title);
  const reqTitleCore = extractTitleCore(req.title);
  const reqArtistNorm = normalizeText(req.artist);
  const reqAlbumNorm = normalizeText(stripParentheticals(req.album ?? ''));

  const candTitleNorm = normalizeText(candidate.title);
  const candTitleCore = extractTitleCore(candidate.title);
  const candChannelNorm = normalizeText(candidate.channel);
  const candArtistNorm = normalizeText(candidate.artist);
  const candAlbumNorm = normalizeText(stripParentheticals(candidate.album ?? ''));

  const candTitleWithoutArtist =
    reqArtistNorm && candTitleCore.includes(reqArtistNorm)
      ? candTitleCore.replace(reqArtistNorm, ' ').replace(/\s+/g, ' ').trim()
      : '';

  let score = 0;

  const coreOverlap = Math.max(
    tokenOverlap(reqTitleCore, candTitleCore),
    candTitleWithoutArtist ? tokenOverlap(reqTitleCore, candTitleWithoutArtist) : 0
  );
  if (reqTitleCore && coreOverlap < 0.6) {
    score -= 2000;
  }

  if (candidate.isYtmSong) score += 60;
  if (candidate.isTopic || candChannelNorm.includes('topic')) score += 35;

  const effectiveCandTitle = candTitleWithoutArtist || candTitleCore;
  if (
    candTitleNorm === reqTitleNorm ||
    (reqTitleCore && (candTitleCore === reqTitleCore || effectiveCandTitle === reqTitleCore))
  ) {
    score += 55;
  } else if (
    reqTitleCore.length > 2 &&
    (candTitleCore.includes(reqTitleCore) || effectiveCandTitle.includes(reqTitleCore))
  ) {
    score += 36;
  } else {
    score += Math.round(coreOverlap * 32);
  }

  const reqFullText = `${reqTitleNorm} ${reqAlbumNorm}`.trim();
  const candFullText = `${candTitleNorm} ${candAlbumNorm}`.trim();
  const hasEditInReq = /\b(?:radio\s+edit|single\s+version|edit)\b/i.test(reqFullText);
  const hasEditInCand = /\b(?:radio\s+edit|single\s+version|edit)\b/i.test(candFullText);
  if (!hasEditInReq && hasEditInCand) {
    score -= 150;
  }

  if (reqArtistNorm) {
    if (
      candArtistNorm.includes(reqArtistNorm) ||
      reqArtistNorm.includes(candArtistNorm) ||
      candChannelNorm.includes(reqArtistNorm) ||
      candTitleNorm.includes(reqArtistNorm)
    ) {
      score += 40;
    } else {
      const overlap = Math.max(
        tokenOverlap(req.artist, candidate.artist),
        tokenOverlap(req.artist, candidate.channel),
        tokenOverlap(req.artist, candidate.title)
      );
      score += Math.round(overlap * 30);
    }
  }

  if (reqAlbumNorm && candAlbumNorm) {
    if (candAlbumNorm === reqAlbumNorm || candAlbumNorm.includes(reqAlbumNorm)) {
      score += 24;
    } else if (tokenOverlap(reqAlbumNorm, candAlbumNorm) >= 0.5) {
      score += 12;
    }
  }

  if (req.durationSec > 0 && candidate.durationSec > 0) {
    const diff = Math.abs(req.durationSec - candidate.durationSec);
    if (diff <= 2) score += 70;
    else if (diff <= 5) score += 55;
    else if (diff <= 12) score += 15;
    else if (diff <= 20) score -= 120;
    else score -= 260;
  }

  const titleAndChannel = `${candTitleNorm} ${candChannelNorm}`.trim();

  for (const kw of ANTI_STUDIO_KEYWORDS) {
    const kwRe = new RegExp(`\\b${escapeRegExp(kw)}\\b`, 'i');
    if (!kwRe.test(reqFullText)) {
      if (kwRe.test(titleAndChannel)) {
        score -= 1000;
      } else if (candAlbumNorm && kwRe.test(candAlbumNorm)) {
        score -= 800;
      }
    }
  }

  return score;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDurationText(raw: string): number {
  const parts = raw.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function sanitizeAlbumHint(album: string): string {
  return stripParentheticals(album)
    .replace(/\b(deluxe|edition|remastered|remaster|anniversary|expanded|special|bonus)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(feat\.?|ft\.?|featuring)\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripParentheticals(value: string): string {
  return value
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenOverlap(a: string, b: string): number {
  const tokensA = new Set(normalizeText(a).split(' ').filter(Boolean));
  const tokensB = new Set(normalizeText(b).split(' ').filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let matches = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) matches += 1;
  }
  return matches / Math.max(tokensA.size, tokensB.size);
}

function parseExpireTimestampMs(streamUrl: string): number {
  try {
    const parsed = new URL(streamUrl);
    const exp = parsed.searchParams.get('expire');
    if (exp) {
      const sec = Number(exp);
      if (Number.isFinite(sec) && sec > 0) return sec * 1000;
    }
  } catch {
    // Ignore invalid URL
  }
  return Date.now() + 4 * 60 * 60 * 1000;
}
