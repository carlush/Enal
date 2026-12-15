/**
 * Deezer Hi-Fi аудиодвижок (FLAC / MP3 320 / MP3 128) по точному Deezer trackId.
 * Получает session/license_token через gw-light.php и медиа-URL с media.deezer.com/v1/get_url строго через electronFetch.
 */
import type {
  AudioQualityMode,
  ServiceCheckResult,
  YtDlpResolveRequest,
  YtDlpResolveResponse
} from '../src/core/types';
import { computeDeezerBlowfishKey } from './blowfish';
import { electronFetch, formatNetworkError } from './net-fetch';
import { secretStore } from './secret-store';
import type { StreamRegistrationPayload } from './ytdlp-engine';

const DEEZER_GW_URL = 'https://www.deezer.com/ajax/gw-light.php';
const DEEZER_MEDIA_URL = 'https://media.deezer.com/v1/get_url';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SESSION_TTL_MS = 20 * 60 * 1000;

interface DeezerSession {
  arl: string;
  sid: string;
  apiToken: string;
  licenseToken: string;
  canLossless: boolean;
  canHq: boolean;
  expiresAt: number;
}

interface DeezerSongData {
  SNG_ID?: string | number;
  SNG_TITLE?: string;
  ART_NAME?: string;
  ALB_TITLE?: string;
  DURATION?: string | number;
  ISRC?: string;
  TRACK_TOKEN?: string;
  FILESIZE_FLAC?: string | number;
  FILESIZE_MP3_320?: string | number;
  FILESIZE_MP3_128?: string | number;
  FALLBACK?: DeezerSongData;
}

type DeezerMediaFormat = 'FLAC' | 'MP3_320' | 'MP3_128';

interface DeezerGetUrlResponse {
  data?: Array<{
    media?: Array<{
      media_type?: string;
      format?: string;
      cipher?: { type?: string };
      sources?: Array<{ url?: string; provider?: string }>;
    }>;
    errors?: Array<{ code?: number; message?: string }>;
  }>;
}

function extractNumericDeezerId(rawTrackId: string): string | null {
  const cleaned = rawTrackId.startsWith('deezer:') ? rawTrackId.slice(7) : rawTrackId;
  return /^\d+$/.test(cleaned) ? cleaned : null;
}

function extractSidFromCookies(headers: Headers): string | null {
  const maybeGetSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const cookieLines =
    typeof maybeGetSetCookie === 'function'
      ? maybeGetSetCookie.call(headers)
      : [headers.get('set-cookie') ?? ''].filter(Boolean);

  for (const line of cookieLines) {
    const m = line.match(/\bsid=([^;]+)/i);
    if (m && m[1]) return m[1];
  }
  return null;
}

export class DeezerHiFiStreamEngine {
  private session: DeezerSession | null = null;

  invalidateSession(): void {
    this.session = null;
  }

  private async getSession(arl: string, forceNew = false): Promise<DeezerSession> {
    if (
      !forceNew &&
      this.session &&
      this.session.arl === arl &&
      Date.now() < this.session.expiresAt
    ) {
      return this.session;
    }

    const url = `${DEEZER_GW_URL}?method=deezer.getUserData&input=3&api_version=1.0&api_token=null`;
    const res = await electronFetch(url, {
      method: 'POST',
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: `arl=${arl}`,
        Origin: 'https://www.deezer.com',
        Referer: 'https://www.deezer.com/'
      },
      body: '{}'
    });

    if (!res.ok) {
      throw new Error(`Deezer gw-light HTTP ${res.status}`);
    }

    const sid = extractSidFromCookies(res.headers) ?? '';
    const json = (await res.json()) as {
      results?: {
        checkForm?: string;
        USER?: {
          USER_ID?: number;
          OPTIONS?: {
            license_token?: string;
            web_lossless?: boolean;
            mobile_lossless?: boolean;
            web_hq?: boolean;
            mobile_hq?: boolean;
          };
        };
      };
    };

    const userId = json?.results?.USER?.USER_ID ?? 0;
    const apiToken = json?.results?.checkForm ?? '';
    const opts = json?.results?.USER?.OPTIONS;
    const licenseToken = opts?.license_token ?? '';

    if (!userId || userId === 0 || !apiToken || !licenseToken) {
      throw new Error('Deezer ARL недействителен или истёк (USER_ID=0)');
    }

    const session: DeezerSession = {
      arl,
      sid,
      apiToken,
      licenseToken,
      canLossless: Boolean(opts?.web_lossless || opts?.mobile_lossless),
      canHq: Boolean(opts?.web_hq || opts?.mobile_hq),
      expiresAt: Date.now() + SESSION_TTL_MS
    };

    this.session = session;
    return session;
  }

  private async fetchSongData(session: DeezerSession, numericId: string): Promise<DeezerSongData> {
    const url = `${DEEZER_GW_URL}?method=song.getData&input=3&api_version=1.0&api_token=${encodeURIComponent(
      session.apiToken
    )}`;

    const cookieHeader = session.sid ? `arl=${session.arl}; sid=${session.sid}` : `arl=${session.arl}`;
    const res = await electronFetch(url, {
      method: 'POST',
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: cookieHeader,
        Origin: 'https://www.deezer.com',
        Referer: 'https://www.deezer.com/'
      },
      body: JSON.stringify({ sng_id: numericId })
    });

    if (!res.ok) {
      throw new Error(`Deezer song.getData HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      error?: unknown;
      results?: DeezerSongData;
    };

    const song = json.results;
    if (!song) {
      throw new Error(`Deezer song.getData не вернул метаданные трека #${numericId}`);
    }
    if (!song.TRACK_TOKEN && song.FALLBACK?.TRACK_TOKEN) {
      return song.FALLBACK;
    }
    return song;
  }

  private buildFormatCascade(quality: AudioQualityMode, song: DeezerSongData): DeezerMediaFormat[] {
    const sizeFlac = Number(song.FILESIZE_FLAC ?? 0);
    const size320 = Number(song.FILESIZE_MP3_320 ?? 0);
    const size128 = Number(song.FILESIZE_MP3_128 ?? 0);

    const desired: DeezerMediaFormat[] =
      quality === 'lossless'
        ? ['FLAC', 'MP3_320', 'MP3_128']
        : quality === 'high'
          ? ['MP3_320', 'MP3_128']
          : ['MP3_128'];

    const available = desired.filter((fmt) => {
      if (fmt === 'FLAC') return sizeFlac > 0;
      if (fmt === 'MP3_320') return size320 > 0;
      return size128 > 0 || (sizeFlac === 0 && size320 === 0);
    });

    return available.length > 0 ? available : desired;
  }

  private async requestMediaUrl(
    session: DeezerSession,
    trackToken: string,
    formats: DeezerMediaFormat[]
  ): Promise<{ streamUrl: string; format: string; isEncrypted: boolean }> {
    const res = await electronFetch(DEEZER_MEDIA_URL, {
      method: 'POST',
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        license_token: session.licenseToken,
        media: [
          {
            type: 'FULL',
            formats: formats.map((format) => ({
              cipher: 'BF_CBC_STRIPE',
              format
            }))
          }
        ],
        track_tokens: [trackToken]
      })
    });

    if (!res.ok) {
      throw new Error(`Deezer media/v1/get_url HTTP ${res.status}`);
    }

    const json = (await res.json()) as DeezerGetUrlResponse;
    const first = json.data?.[0];
    if (first?.errors && first.errors.length > 0 && (!first.media || first.media.length === 0)) {
      throw new Error(first.errors[0].message ?? `Deezer media error #${first.errors[0].code ?? '?'}`);
    }

    const mediaItem = first?.media?.find((m) => Boolean(m.sources?.some((s) => Boolean(s.url))));
    const streamUrl = mediaItem?.sources?.find((s) => Boolean(s.url))?.url;
    if (!mediaItem || !streamUrl) {
      throw new Error('Deezer media API не вернул воспроизводимый URL потока');
    }

    const cipherType = mediaItem.cipher?.type?.toUpperCase() ?? 'BF_CBC_STRIPE';
    return {
      streamUrl,
      format: mediaItem.format ?? formats[0],
      isEncrypted: cipherType.includes('BF_CBC')
    };
  }

  async resolveStream(params: {
    req: YtDlpResolveRequest;
    quality: AudioQualityMode;
    registerStream: (payload: StreamRegistrationPayload) => string;
  }): Promise<YtDlpResolveResponse> {
    const startedAt = Date.now();
    const numericId = extractNumericDeezerId(params.req.trackId);
    if (!numericId) {
      throw new Error('Deezer Hi-Fi работает только с треками из каталога Deezer');
    }

    const arl = await secretStore.getSecret('deezerArl');
    if (!arl) {
      throw new Error('Deezer ARL не настроен в безопасном хранилище');
    }

    let session = await this.getSession(arl, false);
    let song: DeezerSongData;
    try {
      song = await this.fetchSongData(session, numericId);
    } catch {
      session = await this.getSession(arl, true);
      song = await this.fetchSongData(session, numericId);
    }

    if (!song.TRACK_TOKEN) {
      throw new Error('Deezer не выдал track_token для этого трека');
    }

    const actualSongId = String(song.SNG_ID ?? numericId);
    const formats = this.buildFormatCascade(params.quality, song);

    let media: { streamUrl: string; format: string; isEncrypted: boolean };
    try {
      media = await this.requestMediaUrl(session, song.TRACK_TOKEN, formats);
    } catch {
      // Переавторизация на случай протухшей сессии/license_token
      session = await this.getSession(arl, true);
      song = await this.fetchSongData(session, numericId);
      if (!song.TRACK_TOKEN) throw new Error('Deezer не выдал track_token после обновления сессии');
      media = await this.requestMediaUrl(session, song.TRACK_TOKEN, formats);
    }

    // Проверка CDN Range (0..2047), чтобы заранее отловить 403 до передачи в HTMLAudioElement
    const probeController = new AbortController();
    const probeTimer = setTimeout(() => probeController.abort(), 5000);
    let totalBytes: number | undefined;
    try {
      const probeRes = await electronFetch(media.streamUrl, {
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Range: 'bytes=0-2047'
        },
        signal: probeController.signal
      });
      await probeRes.body?.cancel().catch(() => undefined);
      if (!probeRes.ok && probeRes.status !== 206) {
        throw new Error(`Deezer CDN вернул HTTP ${probeRes.status}`);
      }
      const cr = probeRes.headers.get('content-range');
      const totalMatch = cr?.match(/\/(\d+)$/);
      if (totalMatch) {
        totalBytes = Number(totalMatch[1]);
      }
    } finally {
      clearTimeout(probeTimer);
    }

    const fmtUpper = media.format.toUpperCase();
    const isFlac = fmtUpper.includes('FLAC');
    const is320 = fmtUpper.includes('320');
    const durationSec = Math.max(1, Number(song.DURATION ?? params.req.durationSec ?? 0));
    const flacBytes = Number(song.FILESIZE_FLAC ?? totalBytes ?? 0);
    const bitrateKbps = isFlac
      ? flacBytes > 0 && durationSec > 0
        ? Math.max(500, Math.round((flacBytes * 8) / (durationSec * 1000)))
        : 1411
      : is320
        ? 320
        : 128;

    const mimeType = isFlac ? 'audio/flac' : 'audio/mpeg';
    const ext = isFlac ? 'flac' : 'mp3';
    const codec = isFlac ? 'flac' : 'mp3';
    const codecLabel = isFlac ? 'FLAC' : 'MP3';

    const blowfishKey = media.isEncrypted ? computeDeezerBlowfishKey(actualSongId) : undefined;
    const proxyUrl = params.registerStream({
      trackKey: `deezer-hifi:${actualSongId}:${fmtUpper}`,
      sourceUrl: media.streamUrl,
      webpageUrl: '',
      httpHeaders: {
        'User-Agent': BROWSER_USER_AGENT
      },
      mimeType,
      ext,
      formatSelector: fmtUpper,
      isHls: false,
      deezerBlowfishKey: blowfishKey,
      knownContentLength: totalBytes
    });

    const totalMs = Date.now() - startedAt;
    const logLine = `[AudioEngine] ${song.ART_NAME ?? params.req.artist} — ${
      song.SNG_TITLE ?? params.req.title
    } | engine=deezer-hifi | format=${fmtUpper} | total=${totalMs}ms`;
    console.log(logLine);

    return {
      streamUrl: proxyUrl,
      mimeType,
      isHls: false,
      codec,
      codecLabel,
      bitrateKbps,
      sampleRateHz: 44100,
      ...(isFlac ? { bitDepth: 16 } : {}),
      lossless: isFlac,
      sourceProvider: 'Deezer Hi-Fi',
      cacheMode: 'stream',
      engine: 'deezer-hifi',
      sourceId: actualSongId,
      matchedTitle: song.SNG_TITLE ?? params.req.title,
      matchedArtist: song.ART_NAME ?? params.req.artist,
      matchedDurationSec: durationSec || params.req.durationSec,
      matchScore: 1000,
      matchLabel: 'Deezer Hi-Fi',
      expiresAt: Date.now() + 2 * 60 * 60 * 1000,
      timings: {
        searchMs: 0,
        resolveMs: totalMs,
        totalMs
      }
    };
  }

  async testConnection(arlOverride?: string): Promise<ServiceCheckResult> {
    const t0 = Date.now();
    try {
      const arl = arlOverride?.trim() || (await secretStore.getSecret('deezerArl'));
      if (!arl) {
        return {
          ok: false,
          latencyMs: 0,
          statusText: 'Deezer ARL не задан',
          detail: 'Введите cookie arl для проверки'
        };
      }

      const sess = await this.getSession(arl, true);
      const tier = sess.canLossless ? 'Lossless FLAC' : sess.canHq ? 'High 320 kbps' : 'Standard 128 kbps';
      return {
        ok: true,
        latencyMs: Date.now() - t0,
        statusText: `Deezer ARL активен (${tier})`,
        detail: `Сессия получена · ${tier}`
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        statusText: 'Ошибка проверки Deezer ARL',
        detail: formatNetworkError(err)
      };
    }
  }
}

export const deezerHiFiEngine = new DeezerHiFiStreamEngine();
