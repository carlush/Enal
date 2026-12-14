import { Innertube, Log, Platform, UniversalCache } from 'youtubei.js';
import type { ProxyTestResult, YtmResolveRequest, YtmResolveResponse } from '../src/core/types';
import { electronFetch, formatNetworkError } from './net-fetch';

Log.setLevel(Log.Level.ERROR);

let cacheDirectory: string | undefined;
export function configureYtmCacheDir(dirPath: string): void {
  cacheDirectory = dirPath;
}

let shimInstalled = false;
function ensureEvalShim(): void {
  if (shimInstalled) return;
  shimInstalled = true;
  Platform.shim.eval = async (data, env) => {
    const properties: string[] = [];
    if (env.n) properties.push(`n: exportedVars.nFunction("${env.n}")`);
    if (env.sig) properties.push(`sig: exportedVars.sigFunction("${env.sig}")`);
    const code = `${data.output}\nreturn { ${properties.join(', ')} }`;
    return new Function(code)();
  };
}

let innertubePromise: Promise<Innertube> | null = null;

export function resetYoutubeMusicSession(): void {
  innertubePromise = null;
}

async function getInnertube(reset = false): Promise<Innertube> {
  ensureEvalShim();
  if (reset) {
    innertubePromise = null;
  }
  if (!innertubePromise) {
    innertubePromise = Innertube.create({
      fetch: electronFetch as unknown as typeof fetch,
      generate_session_locally: false,
      ...(cacheDirectory ? { cache: new UniversalCache(true, cacheDirectory) } : {})
    }).catch((err) => {
      innertubePromise = null;
      throw new Error(formatNetworkError(err), { cause: err });
    });
  }
  return innertubePromise;
}

interface CandidateItem {
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  isSong: boolean;
  isTopic: boolean;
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

function tokenOverlapScore(a: string, b: string): number {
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
  'marimba',
  'cover',
  '8d audio',
  'sped up',
  'slowed',
  'reverb',
  'nightcore',
  'instrumental',
  'reaction',
  'tutorial',
  'parody'
];

const VARIANT_KEYWORDS = ['live', 'remix', 'acoustic', 'unplugged', 'demo', 'radio edit'];

function scoreCandidate(candidate: CandidateItem, req: YtmResolveRequest): { score: number; label: string } {
  let score = 0;

  const targetTitle = normalizeText(req.title);
  const targetTitleBase = normalizeText(stripParentheticals(req.title));
  const candTitle = normalizeText(candidate.title);
  const candTitleBase = normalizeText(stripParentheticals(candidate.title));

  if (candTitle === targetTitle && targetTitle.length > 0) {
    score += 48;
  } else if (candTitleBase === targetTitleBase && targetTitleBase.length > 0) {
    score += 38;
  } else if (candTitle.includes(targetTitleBase) || targetTitleBase.includes(candTitleBase)) {
    score += 26;
  } else {
    score += Math.round(tokenOverlapScore(req.title, candidate.title) * 28);
  }

  const targetArtist = normalizeText(req.artist);
  const candArtist = normalizeText(candidate.artist);
  if (targetArtist && candArtist) {
    if (candArtist === targetArtist || candArtist.includes(targetArtist) || targetArtist.includes(candArtist)) {
      score += 36;
    } else {
      score += Math.round(tokenOverlapScore(req.artist, candidate.artist) * 26);
    }
  } else if (targetArtist && candTitle.includes(targetArtist)) {
    score += 22;
  }

  if (req.durationSec > 0 && candidate.durationSec > 0) {
    const diff = Math.abs(req.durationSec - candidate.durationSec);
    if (diff <= 2) score += 32;
    else if (diff <= 5) score += 24;
    else if (diff <= 10) score += 14;
    else if (diff <= 20) score += 4;
    else if (diff <= 35) score -= 22;
    else score -= 55;
  }

  if (candidate.isSong) {
    score += 16;
  }
  if (candidate.isTopic) {
    score += 12;
  }
  if (req.album && candidate.album) {
    const albumOverlap = tokenOverlapScore(req.album, candidate.album);
    if (albumOverlap >= 0.7) score += 10;
  }

  // Штрафуем нежелательные версии (каверы, рингтоны, караоке), если их нет в названии оригинального трека
  for (const kw of UNWANTED_KEYWORDS) {
    if (candTitle.includes(kw) && !targetTitle.includes(kw)) {
      score -= 45;
    }
  }
  for (const kw of VARIANT_KEYWORDS) {
    if (candTitle.includes(kw) && !targetTitle.includes(kw)) {
      score -= 18;
    }
  }

  let label = 'YouTube Music';
  if (candidate.isTopic) {
    label = 'YouTube Music · Topic';
  } else if (candidate.isSong) {
    label = 'YouTube Music · Official Audio';
  }

  return { score, label };
}

function parseCandidatesFromSongSearch(rawItems: unknown[]): CandidateItem[] {
  const candidates: CandidateItem[] = [];
  for (const raw of rawItems) {
    const item = raw as Record<string, unknown>;
    const videoId = typeof item.id === 'string' ? item.id : undefined;
    if (!videoId) continue;

    const title = typeof item.title === 'string' ? item.title : '';
    const artistsArr = Array.isArray(item.artists) ? (item.artists as Array<{ name?: string }>) : [];
    const authorsArr = Array.isArray(item.authors) ? (item.authors as Array<{ name?: string }>) : [];
    const artistNames = [...artistsArr, ...authorsArr]
      .map((a) => a?.name)
      .filter((n): n is string => Boolean(n));
    const artist = artistNames.join(', ');
    const durationObj = item.duration as { seconds?: number } | undefined;
    const durationSec = typeof durationObj?.seconds === 'number' ? durationObj.seconds : 0;
    const albumObj = item.album as { name?: string } | undefined;
    const isTopic = artist.toLowerCase().includes('topic');

    candidates.push({
      videoId,
      title,
      artist,
      album: albumObj?.name,
      durationSec,
      isSong: item.item_type === 'song' || item.item_type === undefined,
      isTopic
    });
  }
  return candidates;
}

function parseCandidatesFromVideoSearch(rawItems: unknown[]): CandidateItem[] {
  const candidates: CandidateItem[] = [];
  for (const raw of rawItems) {
    const item = raw as Record<string, unknown>;
    const videoId = typeof item.id === 'string' ? item.id : undefined;
    if (!videoId) continue;

    const title = typeof item.title === 'string' ? item.title : '';
    const artistsArr = Array.isArray(item.artists) ? (item.artists as Array<{ name?: string }>) : [];
    const authorsArr = Array.isArray(item.authors) ? (item.authors as Array<{ name?: string }>) : [];
    const authorObj = item.author as { name?: string } | undefined;
    const artistNames = [
      ...artistsArr.map((a) => a?.name),
      ...authorsArr.map((a) => a?.name),
      authorObj?.name
    ].filter((n): n is string => Boolean(n));

    const artist = [...new Set(artistNames)].join(', ');
    const durationObj = item.duration as { seconds?: number } | undefined;
    const durationSec = typeof durationObj?.seconds === 'number' ? durationObj.seconds : 0;
    const lowerTitle = title.toLowerCase();
    const isOfficialAudio = lowerTitle.includes('official audio') || lowerTitle.includes('audio');
    const isTopic = artist.toLowerCase().includes('- topic') || artist.toLowerCase().endsWith('topic');

    candidates.push({
      videoId,
      title,
      artist,
      durationSec,
      isSong: isOfficialAudio || isTopic,
      isTopic
    });
  }
  return candidates;
}

function parseExpireTimestampMs(streamUrl: string): number {
  try {
    const urlObj = new URL(streamUrl);
    const expireParam = urlObj.searchParams.get('expire');
    if (expireParam) {
      const expireSec = Number(expireParam);
      if (Number.isFinite(expireSec) && expireSec > 0) {
        return expireSec * 1000;
      }
    }
  } catch {
    // Fallback below
  }
  return Date.now() + 4 * 60 * 60 * 1000;
}

const EXTRACTION_CLIENTS = ['YTMUSIC', 'IOS', 'ANDROID'] as const;

async function extractPlayableAudio(
  yt: Innertube,
  videoId: string
): Promise<{ streamUrl: string; mimeType: string; bitrateKbps?: number; codec?: string; expiresAt: number }> {
  let lastError = 'No playable audio format found';

  for (const client of EXTRACTION_CLIENTS) {
    try {
      const info = await yt.getBasicInfo(videoId, { client });
      const status = info.playability_status?.status;
      if (status && status !== 'OK') {
        lastError = `${client}: ${status} (${info.playability_status?.reason ?? 'unavailable'})`;
        continue;
      }

      const progressiveFormats = (info.streaming_data?.formats ?? []).filter((f) => f.has_audio);
      const adaptiveAudioFormats = (info.streaming_data?.adaptive_formats ?? [])
        .filter((f) => f.has_audio && !f.has_video)
        .sort((a, b) => {
          const aIsMp4 = a.mime_type.includes('audio/mp4') ? 1 : 0;
          const bIsMp4 = b.mime_type.includes('audio/mp4') ? 1 : 0;
          if (aIsMp4 !== bIsMp4) return bIsMp4 - aIsMp4;
          return (b.bitrate ?? 0) - (a.bitrate ?? 0);
        });

      // Прогрессивный формат (например itag=18 MP4/AAC) стабильно отдаёт весь трек до конца через Range без 1MB-отсечки
      const chosen =
        progressiveFormats[0] ??
        adaptiveAudioFormats[0] ??
        info.chooseFormat({ type: 'audio', quality: 'best' });
      if (!chosen) {
        lastError = `${client}: empty audio formats`;
        continue;
      }

      let streamUrl: string | undefined;
      try {
        streamUrl = await chosen.decipher(yt.session.player);
      } catch {
        streamUrl = chosen.url;
      }

      if (!streamUrl) {
        lastError = `${client}: failed to decipher URL`;
        continue;
      }

      const rawMime = chosen.mime_type || 'audio/mp4';
      const codecMatch = rawMime.match(/codecs="([^"]+)"/);
      const isProgressiveMp4 = chosen.has_video && rawMime.includes('video/mp4');
      const mimeType = isProgressiveMp4 ? 'audio/mp4' : rawMime.split(';')[0].trim();
      const bitrateKbps = isProgressiveMp4
        ? 128
        : chosen.bitrate
          ? Math.round(chosen.bitrate / 1000)
          : undefined;

      return {
        streamUrl,
        mimeType,
        bitrateKbps,
        codec: isProgressiveMp4 ? 'mp4a.40.2' : codecMatch?.[1],
        expiresAt: parseExpireTimestampMs(streamUrl)
      };
    } catch (err) {
      lastError = `${client}: ${formatNetworkError(err)}`;
    }
  }

  if (lastError.includes('LOGIN_REQUIRED') || lastError.toLowerCase().includes('not a bot')) {
    throw new Error(
      'YouTube временно ограничил выдачу потока для текущего IP (проверка «not a bot»). Смените прокси/VPN или используйте фолбэк SoundCloud.'
    );
  }

  throw new Error(lastError);
}

export async function testYoutubeMusicConnection(): Promise<ProxyTestResult> {
  const startedAt = Date.now();
  try {
    const yt = await getInnertube(true);
    const search = await yt.music.search('Daft Punk Get Lucky', { type: 'song' });
    const count = search.songs?.contents?.length ?? 0;
    const firstId = (search.songs?.contents?.[0] as { id?: string } | undefined)?.id;

    let streamDetail = `Поиск InnerTube: найдено ${count} треков`;
    if (firstId) {
      try {
        const info = await yt.getBasicInfo(firstId, { client: 'YTMUSIC' });
        const status = info.playability_status?.status ?? 'UNKNOWN';
        if (status === 'OK') {
          return {
            ok: true,
            latencyMs: Date.now() - startedAt,
            statusText: 'Подключение к YouTube Music активно',
            detail: `${streamDetail} · Плеер: OK`
          };
        }
        return {
          ok: false,
          latencyMs: Date.now() - startedAt,
          statusText: `YouTube Music доступен, но поток ограничен (${status})`,
          detail: info.playability_status?.reason ?? streamDetail
        };
      } catch (infoErr) {
        return {
          ok: false,
          latencyMs: Date.now() - startedAt,
          statusText: 'Поиск работает, но запрос потока отклонил YouTube',
          detail: formatNetworkError(infoErr)
        };
      }
    }

    return {
      ok: count > 0,
      latencyMs: Date.now() - startedAt,
      statusText: count > 0 ? 'Подключение к YouTube Music активно' : 'Пустой ответ от YouTube Music',
      detail: streamDetail
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      statusText: 'Ошибка подключения к YouTube Music',
      detail: formatNetworkError(err)
    };
  }
}

export async function resolveYoutubeMusicStream(req: YtmResolveRequest): Promise<YtmResolveResponse> {
  let yt = await getInnertube();

  // Если передан preferredVideoId (например, повторное обновление протухшего URL), сначала пробуем его напрямую
  if (req.preferredVideoId && !req.forceRefresh) {
    try {
      const extracted = await extractPlayableAudio(yt, req.preferredVideoId);
      return {
        ...extracted,
        videoId: req.preferredVideoId,
        matchedTitle: req.title,
        matchedArtist: req.artist,
        matchedDurationSec: req.durationSec,
        matchScore: 100,
        matchLabel: 'YouTube Music · Cached Match'
      };
    } catch {
      // Переходим к полноценному поиску
    }
  }

  const cleanArtist = stripParentheticals(req.artist);
  const cleanTitle = stripParentheticals(req.title);
  const primaryQuery = `${cleanArtist} - ${cleanTitle}`.trim();

  let candidates: CandidateItem[] = [];

  try {
    const songRes = await yt.music.search(primaryQuery, { type: 'song' });
    candidates = parseCandidatesFromSongSearch(songRes.songs?.contents ?? []);
  } catch {
    try {
      // При сбое сессии пересоздаём Innertube один раз
      yt = await getInnertube(true);
      const songRes = await yt.music.search(primaryQuery, { type: 'song' });
      candidates = parseCandidatesFromSongSearch(songRes.songs?.contents ?? []);
    } catch (searchErr) {
      throw new Error(formatNetworkError(searchErr), { cause: searchErr });
    }
  }

  let ranked = candidates
    .map((candidate) => {
      const { score, label } = scoreCandidate(candidate, req);
      return { candidate, score, label };
    })
    .sort((a, b) => b.score - a.score);

  // Если среди песен нет уверенного совпадения, расширяем поиск на видео YouTube Music ("Topic" / "Official Audio")
  if (ranked.length === 0 || ranked[0].score < 45) {
    try {
      const videoRes = await yt.music.search(`${cleanArtist} ${cleanTitle} official audio`, { type: 'video' });
      const videoCandidates = parseCandidatesFromVideoSearch(videoRes.videos?.contents ?? []);
      const rankedVideos = videoCandidates.map((candidate) => {
        const { score, label } = scoreCandidate(candidate, req);
        return { candidate, score, label };
      });
      ranked = [...ranked, ...rankedVideos].sort((a, b) => b.score - a.score);
    } catch {
      // Игнорируем ошибку fallback-поиска
    }
  }

  if (ranked.length === 0) {
    throw new Error(`В YouTube Music не найдено совпадений для «${req.artist} — ${req.title}»`);
  }

  // Пробуем топ-3 кандидата на случай региональной блокировки конкретного видео
  const topCandidates = ranked.slice(0, 3);
  let lastExtractError = 'Не удалось извлечь аудиопоток';

  for (const item of topCandidates) {
    try {
      const extracted = await extractPlayableAudio(yt, item.candidate.videoId);
      return {
        ...extracted,
        videoId: item.candidate.videoId,
        matchedTitle: item.candidate.title || req.title,
        matchedArtist: item.candidate.artist || req.artist,
        matchedDurationSec: item.candidate.durationSec || req.durationSec,
        matchScore: item.score,
        matchLabel: item.label
      };
    } catch (err) {
      lastExtractError = formatNetworkError(err);
    }
  }

  throw new Error(lastExtractError);
}
