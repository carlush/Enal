import type { SoundCloudResolveRequest, SoundCloudResolveResponse } from '../src/core/types';
import { electronFetch, formatNetworkError } from './net-fetch';

const SOUNDCLOUD_API_BASE = 'https://api-v2.soundcloud.com';
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

let cachedClientId: string | null = null;
let clientIdPromise: Promise<string> | null = null;

export function resetSoundCloudSession(): void {
  cachedClientId = null;
  clientIdPromise = null;
}

async function fetchFreshClientId(): Promise<string> {
  const htmlRes = await electronFetch('https://soundcloud.com', {
    headers: { 'User-Agent': CHROME_UA }
  });
  if (!htmlRes.ok) {
    throw new Error(`SoundCloud вернул HTTP ${htmlRes.status}`);
  }
  const html = await htmlRes.text();
  const scriptUrls = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js/g)].map(
    (m) => m[0]
  );

  // Обычно client_id находится в одном из последних бандлов
  for (const scriptUrl of scriptUrls.reverse()) {
    try {
      const jsRes = await electronFetch(scriptUrl, { headers: { 'User-Agent': CHROME_UA } });
      if (!jsRes.ok) continue;
      const js = await jsRes.text();
      const match =
        js.match(/client_id\s*:\s*"([a-zA-Z0-9]{20,40})"/) ??
        js.match(/client_id=([a-zA-Z0-9]{20,40})/);
      if (match?.[1]) {
        cachedClientId = match[1];
        return match[1];
      }
    } catch {
      // Пробуем следующий бандл
    }
  }

  throw new Error('Не удалось извлечь публичный client_id SoundCloud');
}

async function getClientId(forceRefresh = false): Promise<string> {
  if (forceRefresh) {
    cachedClientId = null;
    clientIdPromise = null;
  }
  if (cachedClientId) return cachedClientId;
  if (!clientIdPromise) {
    clientIdPromise = fetchFreshClientId().finally(() => {
      clientIdPromise = null;
    });
  }
  return clientIdPromise;
}

interface ScTranscoding {
  url: string;
  preset?: string;
  snipped?: boolean;
  format?: {
    protocol?: 'progressive' | 'hls' | string;
    mime_type?: string;
  };
}

interface ScTrackRaw {
  id: number;
  title?: string;
  duration?: number;
  full_duration?: number;
  policy?: string;
  snipped?: boolean;
  streamable?: boolean;
  user?: {
    username?: string;
  };
  media?: {
    transcodings?: ScTranscoding[];
  };
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(feat\.?|ft\.?|featuring)\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripParentheticals(value: string): string {
  return value
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const tokensA = new Set(normalizeText(a).split(' ').filter(Boolean));
  const tokensB = new Set(normalizeText(b).split(' ').filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let matches = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) matches += 1;
  }
  return matches / Math.max(tokensA.size, tokensB.size);
}

const UNWANTED_KEYWORDS = [
  'karaoke',
  'ringtone',
  'cover',
  '8d',
  'sped up',
  'slowed',
  'reverb',
  'nightcore',
  'instrumental',
  'remix',
  'live',
  'mashup'
];

function scoreSoundCloudCandidate(track: ScTrackRaw, req: SoundCloudResolveRequest): number {
  const title = track.title ?? '';
  const uploader = track.user?.username ?? '';
  const durSec = Math.round((track.duration ?? 0) / 1000);

  const targetTitle = normalizeText(req.title);
  const targetTitleBase = normalizeText(stripParentheticals(req.title));
  const targetArtist = normalizeText(req.artist);
  const candTitle = normalizeText(title);
  const candTitleBase = normalizeText(stripParentheticals(title));
  const candArtist = normalizeText(uploader);

  let score = 0;

  // Проверяем вхождение названия и артиста (на SoundCloud заголовок часто вида "Artist - Title")
  const combinedTarget = `${targetArtist} ${targetTitleBase}`.trim();
  if (candTitle === targetTitle || candTitle === combinedTarget) {
    score += 48;
  } else if (candTitleBase.includes(targetTitleBase) && targetTitleBase.length > 2) {
    score += 34;
  } else {
    score += Math.round(tokenOverlap(req.title, title) * 30);
  }

  if (targetArtist) {
    if (candArtist.includes(targetArtist) || candTitle.includes(targetArtist)) {
      score += 30;
    } else {
      score += Math.round(
        Math.max(tokenOverlap(req.artist, uploader), tokenOverlap(req.artist, title)) * 22
      );
    }
  }

  if (req.durationSec > 0 && durSec > 0) {
    const diff = Math.abs(req.durationSec - durSec);
    if (diff <= 3) score += 32;
    else if (diff <= 8) score += 22;
    else if (diff <= 15) score += 10;
    else if (diff <= 30) score -= 12;
    else score -= 45;
  }

  for (const kw of UNWANTED_KEYWORDS) {
    if (candTitle.includes(kw) && !targetTitle.includes(kw)) {
      score -= 28;
    }
  }

  return score;
}

function pickBestTranscoding(transcodings: ScTranscoding[]): ScTranscoding | null {
  const valid = transcodings.filter((t) => !t.snipped && Boolean(t.url));
  if (valid.length === 0) return null;

  // 1. Прогрессивный MP3 (нативная перемотка в <audio>)
  const progressiveMp3 = valid.find(
    (t) => t.format?.protocol === 'progressive' && t.format?.mime_type?.includes('audio/mpeg')
  );
  if (progressiveMp3) return progressiveMp3;

  // 2. Любой прогрессивный поток
  const anyProgressive = valid.find((t) => t.format?.protocol === 'progressive');
  if (anyProgressive) return anyProgressive;

  // 3. HLS AAC 160 kbps -> AAC 96 kbps -> MP3 HLS
  const hlsAac160 = valid.find(
    (t) => t.format?.protocol === 'hls' && t.preset?.includes('aac_160k')
  );
  if (hlsAac160) return hlsAac160;

  const hlsAac = valid.find(
    (t) => t.format?.protocol === 'hls' && t.format?.mime_type?.includes('audio/mp4')
  );
  if (hlsAac) return hlsAac;

  const hlsMp3 = valid.find(
    (t) => t.format?.protocol === 'hls' && t.format?.mime_type?.includes('audio/mpeg')
  );
  if (hlsMp3) return hlsMp3;

  return valid[0];
}

async function searchSoundCloudWithRetry(query: string): Promise<{ tracks: ScTrackRaw[]; clientId: string }> {
  let clientId = await getClientId(false);
  const buildUrl = (cid: string) =>
    `${SOUNDCLOUD_API_BASE}/search/tracks?q=${encodeURIComponent(query)}&client_id=${encodeURIComponent(cid)}&limit=15`;

  let res = await electronFetch(buildUrl(clientId), {
    headers: { Accept: 'application/json', 'User-Agent': CHROME_UA }
  });

  if (res.status === 401 || res.status === 403) {
    clientId = await getClientId(true);
    res = await electronFetch(buildUrl(clientId), {
      headers: { Accept: 'application/json', 'User-Agent': CHROME_UA }
    });
  }

  if (!res.ok) {
    throw new Error(`SoundCloud search HTTP ${res.status}`);
  }

  const data = (await res.json()) as { collection?: ScTrackRaw[] };
  return { tracks: data.collection ?? [], clientId };
}

export async function resolveSoundCloudStream(
  req: SoundCloudResolveRequest
): Promise<SoundCloudResolveResponse> {
  try {
    const cleanArtist = stripParentheticals(req.artist);
    const cleanTitle = stripParentheticals(req.title);
    const query = `${cleanArtist} ${cleanTitle}`.trim();

    const { tracks, clientId } = await searchSoundCloudWithRetry(query);

    // Исключаем 30-секундные SNIP-превью, если оригинальный трек длиннее 45 секунд
    const candidates = tracks.filter((track) => {
      if (!track.id || track.streamable === false) return false;
      if (track.policy === 'BLOCK') return false;
      const transcodings = track.media?.transcodings ?? [];
      if (transcodings.length === 0) return false;
      const durSec = Math.round((track.duration ?? 0) / 1000);
      if (req.durationSec > 45 && (track.policy === 'SNIP' || track.snipped || durSec <= 35)) {
        return false;
      }
      return true;
    });

    if (candidates.length === 0) {
      throw new Error(`В SoundCloud не найдено полных совпадений для «${req.artist} — ${req.title}»`);
    }

    const ranked = candidates
      .map((track) => ({ track, score: scoreSoundCloudCandidate(track, req) }))
      .sort((a, b) => b.score - a.score);

    const best = ranked[0];
    if (best.score < 20) {
      throw new Error(`В SoundCloud нет релевантного совпадения для «${req.artist} — ${req.title}»`);
    }

    for (const { track, score } of ranked.slice(0, 3)) {
      const transcoding = pickBestTranscoding(track.media?.transcodings ?? []);
      if (!transcoding) continue;

      const resolveUrl = `${transcoding.url}?client_id=${encodeURIComponent(clientId)}`;
      const mediaRes = await electronFetch(resolveUrl, {
        headers: { Accept: 'application/json', 'User-Agent': CHROME_UA }
      });
      if (!mediaRes.ok) continue;

      const mediaJson = (await mediaRes.json()) as { url?: string };
      if (!mediaJson.url) continue;

      const isHls = transcoding.format?.protocol === 'hls' || mediaJson.url.includes('.m3u8');
      const bitrateKbps = transcoding.preset?.includes('160k')
        ? 160
        : transcoding.preset?.includes('96k')
          ? 96
          : 128;

      return {
        streamUrl: mediaJson.url,
        mimeType: isHls
          ? 'application/vnd.apple.mpegurl'
          : transcoding.format?.mime_type ?? 'audio/mpeg',
        bitrateKbps,
        isHls,
        sourceId: String(track.id),
        matchedTitle: track.title ?? req.title,
        matchedArtist: track.user?.username ?? req.artist,
        matchedDurationSec: Math.round((track.duration ?? 0) / 1000) || req.durationSec,
        matchScore: score,
        matchLabel: isHls ? 'SoundCloud · HLS Fallback' : 'SoundCloud · Fallback',
        expiresAt: Date.now() + 2 * 60 * 60 * 1000
      };
    }

    throw new Error('SoundCloud не вернул воспроизводимый поток');
  } catch (err) {
    throw new Error(formatNetworkError(err), { cause: err });
  }
}
