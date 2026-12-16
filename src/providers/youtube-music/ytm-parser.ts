/**
 * Чистый парсер и нормализатор сущностей каталога YouTube Music Innertube (WEB_REMIX).
 * Сохраняет точный videoId, browseId артистов/альбомов, длительность и обложки высокого разрешения.
 */
import {
  normalizeYtmArtworkUrl,
  type Album,
  type Artist,
  type ArtistRef,
  type ArtworkSet,
  type Genre,
  type Playlist,
  type Track
} from '@core';
import type {
  YtmBadge,
  YtmBrowseEndpoint,
  YtmBrowseResponse,
  YtmHeaderRenderer,
  YtmNavigationEndpoint,
  YtmNextResponse,
  YtmPlaylistPanelVideoRenderer,
  YtmResponsiveListItemRenderer,
  YtmRun,
  YtmSearchResponse,
  YtmSectionContentItem,
  YtmText,
  YtmThumbnail,
  YtmThumbnailContainer,
  YtmTwoRowItemRenderer
} from './types';

const VALID_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const DURATION_PART_RE = /^\d{1,2}:\d{2}(?::\d{2})?$/;
const ANOMALOUS_TITLE_RE = /\b(?:full\s+album|full\s+lp|album\s+stream|1\s+hour|megamix)\b/i;

export const YTM_ID_PREFIX = 'ytm:';

export function isValidVideoId(value?: string): value is string {
  return typeof value === 'string' && VALID_VIDEO_ID_RE.test(value.trim());
}

export function stripYtmPrefix(id: string): string {
  return id.startsWith(YTM_ID_PREFIX) ? id.slice(YTM_ID_PREFIX.length) : id;
}

export function formatYtmId(rawId: string): string {
  return rawId.startsWith(YTM_ID_PREFIX) ? rawId : `${YTM_ID_PREFIX}${rawId}`;
}

export function runsToText(text?: YtmText): string {
  if (!text) return '';
  if (Array.isArray(text.runs)) {
    return text.runs
      .map((r) => r.text ?? '')
      .join('')
      .trim();
  }
  return text.simpleText?.trim() ?? '';
}

export function parseDurationText(raw?: string): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!DURATION_PART_RE.test(trimmed)) return 0;
  const parts = trimmed.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function parseHumanDurationPhrase(raw?: string): number {
  if (!raw) return 0;
  let total = 0;
  const hours = raw.match(/(\d+)\s*(?:hours?|hrs?|час(?:а|ов)?|ч(?![\p{L}\p{N}]))/iu);
  const mins = raw.match(/(\d+)\s*(?:minutes?|mins?|минут[аы]?|мин(?![\p{L}\p{N}]))/iu);
  const secs = raw.match(/(\d+)\s*(?:seconds?|secs?|секунд[аы]?|сек(?![\p{L}\p{N}]))/iu);
  if (hours) total += Number(hours[1]) * 3600;
  if (mins) total += Number(mins[1]) * 60;
  if (secs) total += Number(secs[1]);
  return total;
}

export function parseAudienceCount(raw?: string): number | undefined {
  if (!raw) return undefined;
  const m = raw.match(/(\d+(?:[.,]\d+)?)\s*(млрд|млн|тыс|[KMB])?(?![\p{L}\p{N}])/iu);
  if (!m) return undefined;
  const num = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const unit = (m[2] ?? '').toLowerCase();
  if (unit === 'b' || unit === 'млрд') return Math.round(num * 1_000_000_000);
  if (unit === 'm' || unit === 'млн') return Math.round(num * 1_000_000);
  if (unit === 'k' || unit === 'тыс') return Math.round(num * 1_000);
  return Math.round(num);
}

export function extractThumbnailArray(container?: YtmThumbnailContainer): YtmThumbnail[] {
  if (!container) return [];
  return (
    container.musicThumbnailRenderer?.thumbnail?.thumbnails ??
    container.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails ??
    container.thumbnail?.thumbnails ??
    container.thumbnails ??
    []
  );
}

function extractBestThumbnails(
  ...containers: Array<YtmThumbnailContainer | undefined>
): YtmThumbnail[] {
  for (const container of containers) {
    const thumbs = extractThumbnailArray(container);
    if (thumbs.length > 0) return thumbs;
  }
  return [];
}

export function buildNormalizedArtwork(thumbnails: YtmThumbnail[]): {
  artwork: ArtworkSet;
  coverSmall?: string;
  coverMedium?: string;
  coverLarge?: string;
  coverXl?: string;
} {
  if (!thumbnails.length) {
    return { artwork: {} };
  }

  const sorted = [...thumbnails]
    .filter((t) => Boolean(t.url))
    .sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  const bestUrl = sorted[0]?.url;
  if (!bestUrl) {
    return { artwork: {} };
  }

  const coverSmall = normalizeYtmArtworkUrl(bestUrl, 120);
  const coverMedium = normalizeYtmArtworkUrl(bestUrl, 300);
  const coverLarge = normalizeYtmArtworkUrl(bestUrl, 500);
  const coverXl = normalizeYtmArtworkUrl(bestUrl, 1200);

  return {
    artwork: {
      thumb: coverMedium ?? coverLarge ?? coverSmall,
      hq: coverLarge ?? coverXl ?? coverMedium
    },
    coverSmall,
    coverMedium,
    coverLarge,
    coverXl
  };
}

function hasExplicitBadge(badges?: YtmBadge[]): boolean {
  return Boolean(
    badges?.some(
      (b) => b.musicInlineBadgeRenderer?.icon?.iconType === 'MUSIC_EXPLICIT_BADGE'
    )
  );
}

function getBrowsePageType(ep?: YtmBrowseEndpoint): string {
  return ep?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType ?? '';
}

function isArtistEndpoint(ep?: YtmBrowseEndpoint): boolean {
  if (!ep?.browseId) return false;
  const pageType = getBrowsePageType(ep);
  if (pageType === 'MUSIC_PAGE_TYPE_ARTIST') return true;
  return ep.browseId.startsWith('UC') && pageType !== 'MUSIC_PAGE_TYPE_USER_CHANNEL';
}

function isAlbumEndpoint(ep?: YtmBrowseEndpoint): boolean {
  if (!ep?.browseId) return false;
  const pageType = getBrowsePageType(ep);
  if (pageType === 'MUSIC_PAGE_TYPE_ALBUM') return true;
  return ep.browseId.startsWith('MPREb_');
}

function isPlaylistEndpoint(ep?: YtmBrowseEndpoint): boolean {
  if (!ep?.browseId) return false;
  const pageType = getBrowsePageType(ep);
  if (pageType === 'MUSIC_PAGE_TYPE_PLAYLIST') return true;
  return (
    ep.browseId.startsWith('VL') ||
    ep.browseId.startsWith('RDCLAK') ||
    ep.browseId.startsWith('PL')
  );
}

function isDiscographyEndpoint(ep?: YtmBrowseEndpoint): boolean {
  if (!ep?.browseId) return false;
  const pageType = getBrowsePageType(ep);
  return (
    pageType === 'MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY' ||
    ep.browseId.startsWith('MPAD')
  );
}

function isSinglesDiscogParams(params?: string): boolean | undefined {
  if (!params) return undefined;
  try {
    const b64 = decodeURIComponent(params).replace(/-/g, '+').replace(/_/g, '/');
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const bytes = Array.from(bin, (ch) => ch.charCodeAt(0));
      // В Innertube MPAD params байты `[0x7a, 0x06, 0x08, 0x02]` кодируют Singles & EPs, `0x01` — Albums
      for (let i = 0; i <= bytes.length - 4; i += 1) {
        if (bytes[i] === 0x7a && bytes[i + 1] === 0x06 && bytes[i + 2] === 0x08) {
          if (bytes[i + 3] === 2) return true;
          if (bytes[i + 3] === 1) return false;
        }
      }
    }
  } catch {
    // Фолбэк на префикс ниже
  }
  if (params.startsWith('ggMIegYIAh')) return true;
  if (params.startsWith('ggMIegYIAR')) return false;
  return undefined;
}

function extractVideoIdFromNav(nav?: YtmNavigationEndpoint): string | undefined {
  const vid = nav?.watchEndpoint?.videoId;
  return isValidVideoId(vid) ? vid.trim() : undefined;
}

function isTrackUnavailable(item: YtmResponsiveListItemRenderer): boolean {
  return (
    item.musicItemRendererDisplayPolicy === 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT' ||
    item.musicItemRendererDisplayPolicy === 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_DIM'
  );
}

const RECORD_TYPE_WORD_RE =
  /^(?:album|ep|single|альбом|сингл|выпуск|мини-альбом)$/iu;

function isTypeBadgeWord(token: string): boolean {
  return /^(?:song|video|album|ep|single|playlist|artist|песня|видео|альбом|сингл|выпуск|мини-альбом|плейлист|исполнитель|артист|трек|аудиозапись)$/iu.test(
    token.trim()
  );
}

function isPlaysOrViewsToken(token: string): boolean {
  return /(?:\b(?:plays?|views?|listeners?|monthly|subscribers?)\b|прослушиван|просмотр|слушател|подписчик)/iu.test(
    token
  );
}

function mapRecordType(raw?: string): Album['recordType'] {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower === 'ep' || lower === 'выпуск' || lower === 'мини-альбом') return 'ep';
  if (lower === 'single' || lower === 'сингл') return 'single';
  if (lower === 'album' || lower === 'альбом') return 'album';
  return 'album';
}

function extractMetadataFromRuns(runs: YtmRun[]): {
  artists: ArtistRef[];
  album?: string;
  albumId?: string;
  durationSec: number;
  year?: string;
  recordType?: string;
  plays?: number;
} {
  const artists: ArtistRef[] = [];
  const seenArtistNames = new Set<string>();
  let album: string | undefined;
  let albumId: string | undefined;
  let durationSec = 0;
  let year: string | undefined;
  let recordType: string | undefined;
  let plays: number | undefined;

  for (const run of runs) {
    const text = (run.text ?? '').trim();
    if (!text || text === '•' || text === '·' || text === '&' || text === ',' || text === 'feat.') {
      continue;
    }

    const browseEp = run.navigationEndpoint?.browseEndpoint;
    if (browseEp && isArtistEndpoint(browseEp)) {
      const key = text.toLowerCase();
      if (!seenArtistNames.has(key)) {
        seenArtistNames.add(key);
        artists.push({
          id: formatYtmId(browseEp.browseId!),
          name: text
        });
      }
      continue;
    }

    if (browseEp && isAlbumEndpoint(browseEp)) {
      album = text;
      albumId = formatYtmId(browseEp.browseId!);
      continue;
    }

    if (DURATION_PART_RE.test(text)) {
      durationSec = parseDurationText(text);
      continue;
    }

    if (/^(?:19|20)\d{2}$/.test(text)) {
      year = text;
      continue;
    }

    if (RECORD_TYPE_WORD_RE.test(text)) {
      recordType = text;
      continue;
    }

    if (isPlaysOrViewsToken(text)) {
      plays = parseAudienceCount(text) ?? plays;
      continue;
    }
  }

  return { artists, album, albumId, durationSec, year, recordType, plays };
}

export function isAnomalousTrack(
  track: Pick<Track, 'title' | 'durationSec' | 'videoId'>,
  mode: 'search' | 'album' | 'playlist'
): boolean {
  if (!isValidVideoId(track.videoId) || !track.title.trim()) {
    return true;
  }
  const maxSec = mode === 'search' ? 1800 : 5400;
  if (track.durationSec > maxSec) {
    return true;
  }
  if (mode === 'search' && ANOMALOUS_TITLE_RE.test(track.title)) {
    return true;
  }
  return false;
}

export interface TrackParseFallback {
  artist?: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  artwork?: ArtworkSet;
  coverSmall?: string;
  coverMedium?: string;
  coverLarge?: string;
  coverXl?: string;
  mode?: 'search' | 'album' | 'playlist';
}

function extractVideoIdFromListItem(item: YtmResponsiveListItemRenderer): string | undefined {
  if (isValidVideoId(item.playlistItemData?.videoId)) {
    return item.playlistItemData!.videoId!.trim();
  }
  const overlayVid = extractVideoIdFromNav(
    item.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint
  );
  if (overlayVid) return overlayVid;

  const col0Runs = item.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
  for (const run of col0Runs) {
    const vid = extractVideoIdFromNav(run.navigationEndpoint);
    if (vid) return vid;
  }

  const navVid = extractVideoIdFromNav(item.navigationEndpoint) ?? extractVideoIdFromNav(item.doubleTapCommand);
  if (navVid) return navVid;

  const menuItems = item.menu?.menuRenderer?.items ?? [];
  for (const mi of menuItems) {
    const vid = extractVideoIdFromNav(mi.menuNavigationItemRenderer?.navigationEndpoint);
    if (vid) return vid;
  }

  return undefined;
}

function extractBrowseEndpointFromListItem(
  item: YtmResponsiveListItemRenderer,
  predicate: (ep?: YtmBrowseEndpoint) => boolean
): YtmBrowseEndpoint | undefined {
  if (item.navigationEndpoint?.browseEndpoint && predicate(item.navigationEndpoint.browseEndpoint)) {
    return item.navigationEndpoint.browseEndpoint;
  }
  const flexCols = item.flexColumns ?? [];
  for (const col of flexCols) {
    for (const run of col.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []) {
      const ep = run.navigationEndpoint?.browseEndpoint;
      if (ep && predicate(ep)) return ep;
    }
  }
  const menuItems = item.menu?.menuRenderer?.items ?? [];
  for (const mi of menuItems) {
    const ep = mi.menuNavigationItemRenderer?.navigationEndpoint?.browseEndpoint;
    if (ep && predicate(ep)) return ep;
  }
  return item.navigationEndpoint?.browseEndpoint;
}

export function parseTrackListItem(
  item: YtmResponsiveListItemRenderer,
  providerId: string,
  fallback?: TrackParseFallback
): Track | null {
  if (isTrackUnavailable(item)) return null;

  const flexCols = item.flexColumns ?? [];
  const videoId = extractVideoIdFromListItem(item);

  if (!isValidVideoId(videoId)) return null;

  const title = runsToText(flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
  if (!title) return null;

  const extraRuns: YtmRun[] = [];
  for (let i = 1; i < flexCols.length; i += 1) {
    const runs = flexCols[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
    extraRuns.push(...runs);
  }

  const parsedRuns = extractMetadataFromRuns(extraRuns);

  // Фиксированная колонка длительности (в альбомах и плейлистах)
  let durationSec = parsedRuns.durationSec;
  if (durationSec <= 0 && item.fixedColumns?.length) {
    const fixedText = runsToText(item.fixedColumns[0]?.musicResponsiveListItemFixedColumnRenderer?.text);
    durationSec = parseDurationText(fixedText);
  }

  // Fallback-разбор текста метаданных, если у артистов не было browseEndpoint (например, инди-ролик)
  let artists = parsedRuns.artists;
  let album = parsedRuns.album;
  if (artists.length === 0) {
    const col1Text = runsToText(flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
    const parts = col1Text
      .split(/\s*[•·]\s*/)
      .map((p) => p.trim())
      .filter((p) => p && !isTypeBadgeWord(p) && !DURATION_PART_RE.test(p) && !isPlaysOrViewsToken(p));

    if (parts[0]) {
      artists = [{ name: parts[0] }];
    }
    if (!album && parts.length > 1 && !/^(?:19|20)\d{2}$/.test(parts[1])) {
      album = parts[1];
    }
  }

  if (artists.length === 0 && fallback?.artist) {
    artists = [{ id: fallback.artistId, name: fallback.artist }];
  }

  const primaryArtist = artists.map((a) => a.name).join(', ') || fallback?.artist || 'Unknown Artist';
  const primaryArtistId = artists[0]?.id ?? fallback?.artistId;
  const resolvedAlbum = album ?? fallback?.album;
  const resolvedAlbumId = parsedRuns.albumId ?? fallback?.albumId;

  const thumbArray = extractThumbnailArray(item.thumbnail);
  const art =
    thumbArray.length > 0
      ? buildNormalizedArtwork(thumbArray)
      : fallback?.artwork
        ? {
            artwork: fallback.artwork,
            coverSmall: fallback.coverSmall,
            coverMedium: fallback.coverMedium,
            coverLarge: fallback.coverLarge,
            coverXl: fallback.coverXl
          }
        : { artwork: {} };

  const indexNum = Number(runsToText(item.index));
  const trackNumber = Number.isInteger(indexNum) && indexNum > 0 ? indexNum : undefined;

  const track: Track = {
    id: formatYtmId(videoId),
    sourceId: videoId,
    videoId,
    canonicalId: formatYtmId(videoId),
    providerId,
    title,
    artist: primaryArtist,
    artistId: primaryArtistId,
    artists: artists.length > 0 ? artists : undefined,
    album: resolvedAlbum,
    albumId: resolvedAlbumId,
    durationSec,
    artwork: art.artwork,
    coverSmall: art.coverSmall,
    coverMedium: art.coverMedium,
    coverLarge: art.coverLarge,
    coverXl: art.coverXl,
    explicit: hasExplicitBadge(item.badges),
    rank: parsedRuns.plays,
    trackNumber,
    externalUrl: `https://music.youtube.com/watch?v=${videoId}`
  };

  if (isAnomalousTrack(track, fallback?.mode ?? 'search')) {
    return null;
  }

  return track;
}

export function parseArtistListItem(
  item: YtmResponsiveListItemRenderer,
  providerId: string
): Artist | null {
  const browseEp = extractBrowseEndpointFromListItem(item, isArtistEndpoint);
  const browseId = browseEp?.browseId;
  if (!browseId) return null;

  const flexCols = item.flexColumns ?? [];
  const name = runsToText(flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
  if (!name) return null;

  const subText = runsToText(flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
  const fans = parseAudienceCount(subText);
  const art = buildNormalizedArtwork(extractThumbnailArray(item.thumbnail));

  return {
    id: formatYtmId(browseId),
    sourceId: browseId,
    providerId,
    name,
    pictureSmall: art.coverSmall,
    pictureMedium: art.coverMedium,
    pictureLarge: art.coverLarge,
    pictureXl: art.coverXl,
    fans
  };
}

export function parseAlbumListItem(
  item: YtmResponsiveListItemRenderer,
  providerId: string
): Album | null {
  const browseEp = extractBrowseEndpointFromListItem(item, isAlbumEndpoint);
  const browseId = browseEp?.browseId;
  if (!browseId) return null;

  const flexCols = item.flexColumns ?? [];
  const title = runsToText(flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
  if (!title) return null;

  const runs: YtmRun[] = [];
  for (let i = 1; i < flexCols.length; i += 1) {
    runs.push(...(flexCols[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []));
  }
  const meta = extractMetadataFromRuns(runs);
  let artistName = meta.artists.map((a) => a.name).join(', ');
  if (!artistName) {
    const subParts = runsToText(flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text)
      .split(/\s*[•·]\s*/)
      .map((p) => p.trim())
      .filter((p) => p && !isTypeBadgeWord(p) && !/^(?:19|20)\d{2}$/.test(p));
    artistName = subParts[0] ?? 'Various Artists';
  }

  const art = buildNormalizedArtwork(extractThumbnailArray(item.thumbnail));

  return {
    id: formatYtmId(browseId),
    sourceId: browseId,
    providerId,
    title,
    artist: artistName,
    artistId: meta.artists[0]?.id,
    artwork: art.artwork,
    coverSmall: art.coverSmall,
    coverMedium: art.coverMedium,
    coverLarge: art.coverLarge,
    coverXl: art.coverXl,
    releaseDate: meta.year,
    recordType: mapRecordType(meta.recordType),
    explicit: hasExplicitBadge(item.badges)
  };
}

export function parsePlaylistListItem(
  item: YtmResponsiveListItemRenderer,
  providerId: string
): Playlist | null {
  const browseEp = extractBrowseEndpointFromListItem(item, isPlaylistEndpoint);
  const browseId = browseEp?.browseId;
  if (!browseId) return null;

  const flexCols = item.flexColumns ?? [];
  const title = runsToText(flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
  if (!title) return null;

  const subText = runsToText(flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
  const subParts = subText
    .split(/\s*[•·]\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !isTypeBadgeWord(p));

  let trackCount: number | undefined;
  const creatorParts: string[] = [];
  for (const part of subParts) {
    const countMatch = part.match(/^(\d+)\s+(?:songs?|tracks?|трек|пес|композиц|видео)/iu);
    if (countMatch) {
      trackCount = Number(countMatch[1]);
    } else if (!isPlaysOrViewsToken(part)) {
      creatorParts.push(part);
    }
  }

  const art = buildNormalizedArtwork(extractThumbnailArray(item.thumbnail));

  return {
    id: formatYtmId(browseId),
    sourceId: browseId,
    providerId,
    title,
    creator: creatorParts[0] || undefined,
    coverSmall: art.coverSmall,
    coverMedium: art.coverMedium,
    coverLarge: art.coverLarge,
    coverXl: art.coverXl,
    trackCount
  };
}

export type ParsedTwoRowResult =
  | { kind: 'album'; item: Album }
  | { kind: 'artist'; item: Artist }
  | { kind: 'playlist'; item: Playlist }
  | { kind: 'track'; item: Track };

export function parseTwoRowItem(
  item: YtmTwoRowItemRenderer,
  providerId: string,
  artistFallback?: { id?: string; name?: string }
): ParsedTwoRowResult | null {
  const title = runsToText(item.title);
  if (!title) return null;

  const nav = item.navigationEndpoint;
  const browseEp = nav?.browseEndpoint;
  const art = buildNormalizedArtwork(extractThumbnailArray(item.thumbnailRenderer));
  const subtitleRuns = item.subtitle?.runs ?? [];
  const meta = extractMetadataFromRuns(subtitleRuns);
  const subtitleParts = runsToText(item.subtitle)
    .split(/\s*[•·]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (browseEp?.browseId) {
    const bid = browseEp.browseId;
    if (isAlbumEndpoint(browseEp)) {
      const nonTypeParts = subtitleParts.filter(
        (p) => !isTypeBadgeWord(p) && !/^(?:19|20)\d{2}$/.test(p)
      );
      const artistName =
        meta.artists.map((a) => a.name).join(', ') ||
        nonTypeParts[0] ||
        artistFallback?.name ||
        'Various Artists';
      const year = meta.year ?? subtitleParts.find((p) => /^(?:19|20)\d{2}$/.test(p));
      const recordType = mapRecordType(
        meta.recordType ?? subtitleParts.find((p) => isTypeBadgeWord(p))
      );

      return {
        kind: 'album',
        item: {
          id: formatYtmId(bid),
          sourceId: bid,
          providerId,
          title,
          artist: artistName,
          artistId: meta.artists[0]?.id ?? artistFallback?.id,
          artwork: art.artwork,
          coverSmall: art.coverSmall,
          coverMedium: art.coverMedium,
          coverLarge: art.coverLarge,
          coverXl: art.coverXl,
          releaseDate: year,
          recordType,
          explicit: hasExplicitBadge(item.subtitleBadges)
        }
      };
    }

    if (isArtistEndpoint(browseEp)) {
      const fans = parseAudienceCount(runsToText(item.subtitle));
      return {
        kind: 'artist',
        item: {
          id: formatYtmId(bid),
          sourceId: bid,
          providerId,
          name: title,
          pictureSmall: art.coverSmall,
          pictureMedium: art.coverMedium,
          pictureLarge: art.coverLarge,
          pictureXl: art.coverXl,
          fans
        }
      };
    }

    if (isPlaylistEndpoint(browseEp)) {
      return {
        kind: 'playlist',
        item: {
          id: formatYtmId(bid),
          sourceId: bid,
          providerId,
          title,
          creator: subtitleParts.find((p) => !isTypeBadgeWord(p)) || undefined,
          coverSmall: art.coverSmall,
          coverMedium: art.coverMedium,
          coverLarge: art.coverLarge,
          coverXl: art.coverXl
        }
      };
    }
  }

  const watchPlId =
    nav?.watchPlaylistEndpoint?.playlistId ??
    item.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchPlaylistEndpoint?.playlistId;
  if (watchPlId) {
    const browsePlId = watchPlId.startsWith('VL') ? watchPlId : `VL${watchPlId}`;
    return {
      kind: 'playlist',
      item: {
        id: formatYtmId(browsePlId),
        sourceId: browsePlId,
        providerId,
        title,
        creator: subtitleParts[0] || undefined,
        coverSmall: art.coverSmall,
        coverMedium: art.coverMedium,
        coverLarge: art.coverLarge,
        coverXl: art.coverXl
      }
    };
  }

  const videoId =
    extractVideoIdFromNav(nav) ??
    extractVideoIdFromNav(
      item.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
        ?.playNavigationEndpoint
    );

  if (isValidVideoId(videoId)) {
    const nonTypeParts = subtitleParts.filter(
      (p) => !isTypeBadgeWord(p) && !isPlaysOrViewsToken(p) && !DURATION_PART_RE.test(p)
    );
    const artistName =
      meta.artists.map((a) => a.name).join(', ') ||
      nonTypeParts[0] ||
      artistFallback?.name ||
      'Unknown Artist';

    return {
      kind: 'track',
      item: {
        id: formatYtmId(videoId),
        sourceId: videoId,
        videoId,
        canonicalId: formatYtmId(videoId),
        providerId,
        title,
        artist: artistName,
        artistId: meta.artists[0]?.id ?? artistFallback?.id,
        artists: meta.artists.length > 0 ? meta.artists : undefined,
        album: meta.album,
        albumId: meta.albumId,
        durationSec: meta.durationSec,
        artwork: art.artwork,
        coverSmall: art.coverSmall,
        coverMedium: art.coverMedium,
        coverLarge: art.coverLarge,
        coverXl: art.coverXl,
        explicit: hasExplicitBadge(item.subtitleBadges),
        externalUrl: `https://music.youtube.com/watch?v=${videoId}`
      }
    };
  }

  return null;
}

function unwrapSections(
  rawSections: Array<Record<string, unknown>>
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const sec of rawSections) {
    if (!sec || typeof sec !== 'object') continue;
    const itemSec = sec.itemSectionRenderer as
      | { contents?: Array<Record<string, unknown>> }
      | undefined;
    if (Array.isArray(itemSec?.contents)) {
      out.push(...unwrapSections(itemSec.contents));
    } else {
      out.push(sec);
    }
  }
  return out;
}

function pickTabSections(
  tabs?: Array<{
    tabRenderer?: {
      selected?: boolean;
      content?: {
        sectionListRenderer?: {
          contents?: Array<Record<string, unknown>>;
        };
      };
    };
  }>
): Array<Record<string, unknown>> {
  if (!Array.isArray(tabs) || tabs.length === 0) return [];
  const activeTab = tabs.find((t) => t.tabRenderer?.selected) ?? tabs[0];
  const raw = activeTab?.tabRenderer?.content?.sectionListRenderer?.contents ?? [];
  if (raw.length > 0) return unwrapSections(raw);
  for (const tab of tabs) {
    const fallbackRaw = tab.tabRenderer?.content?.sectionListRenderer?.contents ?? [];
    if (fallbackRaw.length > 0) return unwrapSections(fallbackRaw);
  }
  return [];
}

function extractBrowseSections(res: YtmBrowseResponse): {
  primarySections: Array<Record<string, unknown>>;
  secondarySections: Array<Record<string, unknown>>;
  allSections: Array<Record<string, unknown>>;
} {
  const twoCol = res.contents?.twoColumnBrowseResultsRenderer;
  const singleCol = res.contents?.singleColumnBrowseResultsRenderer;
  const primarySections =
    pickTabSections(twoCol?.tabs).length > 0
      ? pickTabSections(twoCol?.tabs)
      : pickTabSections(singleCol?.tabs).length > 0
        ? pickTabSections(singleCol?.tabs)
        : unwrapSections(res.contents?.sectionListRenderer?.contents ?? []);

  const secondarySections = unwrapSections(
    twoCol?.secondaryContents?.sectionListRenderer?.contents ?? []
  );

  return {
    primarySections,
    secondarySections,
    allSections:
      secondarySections.length > 0
        ? [...primarySections, ...secondarySections]
        : primarySections
  };
}

export function parseSearchShelfItems(res: YtmSearchResponse): YtmResponsiveListItemRenderer[] {
  const tabs = res.contents?.tabbedSearchResultsRenderer?.tabs ?? [];
  const tabSections = pickTabSections(tabs);
  const sections =
    tabSections.length > 0
      ? tabSections
      : unwrapSections(res.contents?.sectionListRenderer?.contents ?? []);

  const out: YtmResponsiveListItemRenderer[] = [];

  for (const sec of sections) {
    const shelf = sec.musicShelfRenderer as { contents?: YtmSectionContentItem[] } | undefined;
    if (shelf?.contents) {
      for (const c of shelf.contents) {
        if (c.musicResponsiveListItemRenderer) {
          out.push(c.musicResponsiveListItemRenderer);
        }
      }
    }
    const cardShelf = sec.musicCardShelfRenderer as
      | { contents?: YtmSectionContentItem[] }
      | undefined;
    if (cardShelf?.contents) {
      for (const c of cardShelf.contents) {
        if (c.musicResponsiveListItemRenderer) {
          out.push(c.musicResponsiveListItemRenderer);
        }
      }
    }
    const grid = sec.gridRenderer as { items?: YtmSectionContentItem[] } | undefined;
    if (grid?.items) {
      for (const c of grid.items) {
        if (c.musicResponsiveListItemRenderer) {
          out.push(c.musicResponsiveListItemRenderer);
        }
      }
    }
  }
  return out;
}

export function parseAlbumBrowseResponse(
  res: YtmBrowseResponse,
  albumBrowseId: string,
  providerId: string
): Album {
  const { primarySections, secondarySections } = extractBrowseSections(res);

  const headerObj: YtmHeaderRenderer =
    (primarySections[0]?.musicResponsiveHeaderRenderer as YtmHeaderRenderer | undefined) ??
    res.header?.musicDetailHeaderRenderer ??
    res.header?.musicResponsiveHeaderRenderer ??
    {};

  const title = runsToText(headerObj.title) || 'Untitled Album';
  const subtitleParts = runsToText(headerObj.subtitle)
    .split(/\s*[•·]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const straplineRuns = headerObj.straplineTextOne?.runs ?? [];
  const strapMeta = extractMetadataFromRuns(straplineRuns);
  const subtitleMeta = extractMetadataFromRuns(headerObj.subtitle?.runs ?? []);

  const artistName =
    strapMeta.artists.map((a) => a.name).join(', ') ||
    runsToText(headerObj.straplineTextOne) ||
    subtitleMeta.artists.map((a) => a.name).join(', ') ||
    'Various Artists';
  const artistId = strapMeta.artists[0]?.id ?? subtitleMeta.artists[0]?.id;

  const year =
    subtitleMeta.year ??
    subtitleParts.find((p) => /^(?:19|20)\d{2}$/.test(p));
  const recordType = mapRecordType(
    subtitleMeta.recordType ?? subtitleParts.find((p) => RECORD_TYPE_WORD_RE.test(p))
  );

  const secondSubText = runsToText(headerObj.secondSubtitle);
  const trackCountMatch = secondSubText.match(/(\d+)\s+(?:songs?|tracks?|трек|пес|композиц)/iu);
  const headerDurationSec = parseHumanDurationPhrase(secondSubText);
  const art = buildNormalizedArtwork(
    extractBestThumbnails(headerObj.thumbnail, res.microformat?.microformatDataRenderer?.thumbnail)
  );
  const albumId = formatYtmId(albumBrowseId);

  const trackSections = secondarySections.length > 0 ? secondarySections : primarySections;

  const tracks: Track[] = [];
  for (const sec of trackSections) {
    const shelf = sec.musicShelfRenderer as { contents?: YtmSectionContentItem[] } | undefined;
    if (!shelf?.contents) continue;
    for (let i = 0; i < shelf.contents.length; i += 1) {
      const renderer = shelf.contents[i].musicResponsiveListItemRenderer;
      if (!renderer) continue;
      const mapped = parseTrackListItem(renderer, providerId, {
        artist: artistName,
        artistId,
        album: title,
        albumId,
        artwork: art.artwork,
        coverSmall: art.coverSmall,
        coverMedium: art.coverMedium,
        coverLarge: art.coverLarge,
        coverXl: art.coverXl,
        mode: 'album'
      });
      if (mapped) {
        if (!mapped.trackNumber) mapped.trackNumber = tracks.length + 1;
        tracks.push(mapped);
      }
    }
  }

  const computedDur = tracks.reduce((sum, t) => sum + (t.durationSec || 0), 0);

  return {
    id: albumId,
    sourceId: stripYtmPrefix(albumBrowseId),
    providerId,
    title,
    artist: artistName,
    artistId,
    artwork: art.artwork,
    coverSmall: art.coverSmall,
    coverMedium: art.coverMedium,
    coverLarge: art.coverLarge,
    coverXl: art.coverXl,
    releaseDate: year,
    recordType,
    trackCount: trackCountMatch ? Number(trackCountMatch[1]) : tracks.length,
    durationSec: computedDur > 0 ? computedDur : headerDurationSec || undefined,
    tracks
  };
}

export function parsePlaylistBrowseResponse(
  res: YtmBrowseResponse,
  playlistBrowseId: string,
  providerId: string
): Playlist {
  const { primarySections, secondarySections } = extractBrowseSections(res);

  const headerObj: YtmHeaderRenderer =
    (primarySections[0]?.musicResponsiveHeaderRenderer as YtmHeaderRenderer | undefined) ??
    res.header?.musicDetailHeaderRenderer ??
    res.header?.musicResponsiveHeaderRenderer ??
    {};

  const title = runsToText(headerObj.title) || 'YouTube Music Playlist';
  const description =
    runsToText(headerObj.description?.musicDescriptionShelfRenderer?.description) ||
    runsToText(headerObj.description) ||
    undefined;
  const creator = runsToText(headerObj.straplineTextOne) || 'YouTube Music';
  const secondSubText = runsToText(headerObj.secondSubtitle);
  const trackCountMatch = secondSubText.match(/(\d+)\s+(?:songs?|tracks?|трек|пес|композиц)/iu);
  const art = buildNormalizedArtwork(
    extractBestThumbnails(headerObj.thumbnail, res.microformat?.microformatDataRenderer?.thumbnail)
  );

  const trackSections = secondarySections.length > 0 ? secondarySections : primarySections;

  const tracks: Track[] = [];
  for (const sec of trackSections) {
    const shelf = (sec.musicPlaylistShelfRenderer ?? sec.musicShelfRenderer) as
      | { contents?: YtmSectionContentItem[] }
      | undefined;
    if (!shelf?.contents) continue;
    for (const entry of shelf.contents) {
      if (!entry.musicResponsiveListItemRenderer) continue;
      const mapped = parseTrackListItem(entry.musicResponsiveListItemRenderer, providerId, {
        mode: 'playlist'
      });
      if (mapped) {
        tracks.push(mapped);
      }
    }
  }

  return {
    id: formatYtmId(playlistBrowseId),
    sourceId: stripYtmPrefix(playlistBrowseId),
    providerId,
    title,
    description,
    creator,
    coverSmall: art.coverSmall,
    coverMedium: art.coverMedium,
    coverLarge: art.coverLarge,
    coverXl: art.coverXl,
    trackCount: trackCountMatch ? Number(trackCountMatch[1]) : tracks.length,
    tracks
  };
}

export interface ParsedArtistPage {
  artist: Artist;
  topTracks: Track[];
  topSongsBrowseId?: string;
  albums: Album[];
  discographyEndpoints: Array<{ browseId: string; params?: string; recordType: 'album' | 'single' }>;
  relatedArtists: Artist[];
  radioEndpoint?: { videoId?: string; playlistId?: string; params?: string };
}

export function parseArtistBrowseResponse(
  res: YtmBrowseResponse,
  artistBrowseId: string,
  providerId: string
): ParsedArtistPage {
  const { primarySections, allSections } = extractBrowseSections(res);

  const headerObj: YtmHeaderRenderer =
    res.header?.musicImmersiveHeaderRenderer ??
    res.header?.musicVisualHeaderRenderer ??
    res.header?.musicResponsiveHeaderRenderer ??
    res.header?.musicHeaderRenderer ??
    (primarySections[0]?.musicResponsiveHeaderRenderer as YtmHeaderRenderer | undefined) ??
    {};

  const name = runsToText(headerObj.title) || 'Artist';
  const subText = runsToText(headerObj.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText);
  const fans = parseAudienceCount(subText);
  const art = buildNormalizedArtwork(
    extractBestThumbnails(
      headerObj.thumbnail,
      headerObj.foregroundThumbnail,
      headerObj.backgroundThumbnail,
      res.microformat?.microformatDataRenderer?.thumbnail
    )
  );
  const rawArtistId = stripYtmPrefix(artistBrowseId);
  const artistId = formatYtmId(rawArtistId);

  const radioNav =
    headerObj.startRadioButton?.buttonRenderer?.navigationEndpoint ??
    headerObj.playButton?.buttonRenderer?.navigationEndpoint;
  const radioEndpoint = radioNav?.watchEndpoint
    ? {
        videoId: radioNav.watchEndpoint.videoId,
        playlistId: radioNav.watchEndpoint.playlistId,
        params: radioNav.watchEndpoint.params
      }
    : radioNav?.watchPlaylistEndpoint
      ? {
          playlistId: radioNav.watchPlaylistEndpoint.playlistId,
          params: radioNav.watchPlaylistEndpoint.params
        }
      : undefined;

  const topTracks: Track[] = [];
  let topSongsBrowseId: string | undefined;
  const albums: Album[] = [];
  const discographyEndpoints: Array<{
    browseId: string;
    params?: string;
    recordType: 'album' | 'single';
  }> = [];
  const relatedArtists: Artist[] = [];

  for (const sec of allSections) {
    const shelf = sec.musicShelfRenderer as
      | {
          contents?: YtmSectionContentItem[];
          bottomEndpoint?: YtmNavigationEndpoint;
        }
      | undefined;

    if (shelf?.contents) {
      if (shelf.bottomEndpoint?.browseEndpoint?.browseId && !topSongsBrowseId) {
        topSongsBrowseId = shelf.bottomEndpoint.browseEndpoint.browseId;
      }
      for (const entry of shelf.contents) {
        if (!entry.musicResponsiveListItemRenderer) continue;
        const t = parseTrackListItem(entry.musicResponsiveListItemRenderer, providerId, {
          artist: name,
          artistId,
          mode: 'playlist'
        });
        if (t) topTracks.push(t);
      }
      continue;
    }

    const carousel = sec.musicCarouselShelfRenderer as
      | {
          header?: {
            musicCarouselShelfBasicHeaderRenderer?: {
              title?: YtmText;
              moreContentButton?: {
                buttonRenderer?: {
                  navigationEndpoint?: YtmNavigationEndpoint;
                };
              };
            };
          };
          contents?: YtmSectionContentItem[];
        }
      | undefined;

    const grid = sec.gridRenderer as { items?: YtmSectionContentItem[] } | undefined;
    const rawItems = carousel?.contents ?? grid?.items;
    if (!rawItems?.length) continue;

    const carouselTitle = runsToText(carousel?.header?.musicCarouselShelfBasicHeaderRenderer?.title);
    const moreEp =
      carousel?.header?.musicCarouselShelfBasicHeaderRenderer?.moreContentButton?.buttonRenderer
        ?.navigationEndpoint?.browseEndpoint;

    const parsedEntries: ParsedTwoRowResult[] = [];
    for (const entry of rawItems) {
      if (!entry.musicTwoRowItemRenderer) continue;
      const parsed = parseTwoRowItem(entry.musicTwoRowItemRenderer, providerId, {
        id: artistId,
        name
      });
      if (parsed) parsedEntries.push(parsed);
    }

    const moreIsDiscog = isDiscographyEndpoint(moreEp);
    const moreSinglesHint = isSinglesDiscogParams(moreEp?.params);

    const albumEntries = parsedEntries.filter(
      (p): p is { kind: 'album'; item: Album } => p.kind === 'album'
    );
    const artistEntries = parsedEntries.filter(
      (p): p is { kind: 'artist'; item: Artist } => p.kind === 'artist'
    );

    for (const a of artistEntries) {
      relatedArtists.push(a.item);
    }

    if (albumEntries.length > 0 || moreIsDiscog) {
      // Структурно отличаем собственные альбомы/синглы от чужих сборников
      const hasExplicitSingleOrEpItem = albumEntries.some(
        (entry) => entry.item.recordType === 'single' || entry.item.recordType === 'ep'
      );
      const isFeaturedTitle = /featured on|appears on|где встречается|также в релизах/iu.test(
        carouselTitle
      );

      const carouselRecordType: 'album' | 'single' =
        moreSinglesHint === true
          ? 'single'
          : moreSinglesHint === false
            ? 'album'
            : hasExplicitSingleOrEpItem
              ? 'single'
              : /\bsingles?\b|\beps?\b|сингл|выпуск/iu.test(carouselTitle)
                ? 'single'
                : 'album';

      if (moreIsDiscog && moreEp?.browseId) {
        discographyEndpoints.push({
          browseId: moreEp.browseId,
          params: moreEp.params,
          recordType: carouselRecordType
        });
      }

      if (moreIsDiscog || !isFeaturedTitle) {
        for (const entry of albumEntries) {
          albums.push({
            ...entry.item,
            recordType:
              carouselRecordType === 'single'
                ? entry.item.recordType === 'ep'
                  ? 'ep'
                  : 'single'
                : entry.item.recordType ?? 'album'
          });
        }
      }
    }
  }

  return {
    artist: {
      id: artistId,
      sourceId: rawArtistId,
      providerId,
      name,
      pictureSmall: art.coverSmall,
      pictureMedium: art.coverMedium,
      pictureLarge: art.coverLarge,
      pictureXl: art.coverXl,
      fans,
      albumCount: albums.length || undefined
    },
    topTracks,
    topSongsBrowseId,
    albums,
    discographyEndpoints,
    relatedArtists,
    radioEndpoint
  };
}

export function parseDiscographyBrowseResponse(
  res: YtmBrowseResponse,
  providerId: string,
  artistFallback: { id?: string; name?: string },
  defaultRecordType: 'album' | 'single'
): Album[] {
  const { allSections: sections } = extractBrowseSections(res);
  const albums: Album[] = [];

  for (const sec of sections) {
    const grid = sec.gridRenderer as { items?: YtmSectionContentItem[] } | undefined;
    const shelf = sec.musicCarouselShelfRenderer as { contents?: YtmSectionContentItem[] } | undefined;
    const items = grid?.items ?? shelf?.contents ?? [];

    for (const entry of items) {
      if (!entry.musicTwoRowItemRenderer) continue;
      const parsed = parseTwoRowItem(entry.musicTwoRowItemRenderer, providerId, artistFallback);
      if (parsed?.kind === 'album') {
        albums.push({
          ...parsed.item,
          recordType:
            defaultRecordType === 'single'
              ? parsed.item.recordType === 'ep'
                ? 'ep'
                : 'single'
              : parsed.item.recordType ?? 'album'
        });
      }
    }
  }
  return albums;
}

export function parseNextRadioResponse(
  res: YtmNextResponse,
  providerId: string
): Track[] {
  const contents =
    res.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer
      ?.watchNextTabbedResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer
      ?.content?.playlistPanelRenderer?.contents ?? [];

  const tracks: Track[] = [];
  for (const entry of contents) {
    const item: YtmPlaylistPanelVideoRenderer | undefined = entry.playlistPanelVideoRenderer;
    if (!item || !isValidVideoId(item.videoId)) continue;

    const title = runsToText(item.title);
    if (!title) continue;

    const runs = item.longBylineText?.runs ?? item.shortBylineText?.runs ?? [];
    const meta = extractMetadataFromRuns(runs);
    const fallbackArtist = runsToText(item.shortBylineText)
      .split(/\s*[•·]\s*/)[0]
      ?.trim();
    const artist = meta.artists.map((a) => a.name).join(', ') || fallbackArtist || 'Unknown Artist';
    const durationSec = parseDurationText(runsToText(item.lengthText));
    const art = buildNormalizedArtwork(item.thumbnail?.thumbnails ?? []);

    const track: Track = {
      id: formatYtmId(item.videoId),
      sourceId: item.videoId,
      videoId: item.videoId,
      canonicalId: formatYtmId(item.videoId),
      providerId,
      title,
      artist,
      artistId: meta.artists[0]?.id,
      artists: meta.artists.length > 0 ? meta.artists : undefined,
      album: meta.album,
      albumId: meta.albumId,
      durationSec,
      artwork: art.artwork,
      coverSmall: art.coverSmall,
      coverMedium: art.coverMedium,
      coverLarge: art.coverLarge,
      coverXl: art.coverXl,
      explicit: hasExplicitBadge(item.badges),
      externalUrl: `https://music.youtube.com/watch?v=${item.videoId}`
    };

    if (!isAnomalousTrack(track, 'playlist')) {
      tracks.push(track);
    }
  }
  return tracks;
}

export function parseGenresResponse(res: YtmBrowseResponse): Genre[] {
  const { allSections: sections } = extractBrowseSections(res);

  const genres: Genre[] = [];
  const seen = new Set<string>();

  for (const sec of sections) {
    const grid = sec.gridRenderer as { items?: YtmSectionContentItem[] } | undefined;
    const carousel = sec.musicCarouselShelfRenderer as { contents?: YtmSectionContentItem[] } | undefined;
    const items = grid?.items ?? carousel?.contents ?? [];

    for (const entry of items) {
      const btn = entry.musicNavigationButtonRenderer;
      const browseEp = btn?.clickCommand?.browseEndpoint;
      const name = runsToText(btn?.buttonText);
      if (!name || !browseEp?.browseId) continue;

      const id = `ytmcat::${browseEp.browseId}::${browseEp.params ?? ''}`;
      if (seen.has(id)) continue;
      seen.add(id);
      genres.push({ id, name });
    }
  }

  return genres;
}

export function parseGenrePlaylistsResponse(
  res: YtmBrowseResponse,
  providerId: string
): Playlist[] {
  const { allSections: sections } = extractBrowseSections(res);

  const playlists: Playlist[] = [];
  const seen = new Set<string>();

  for (const sec of sections) {
    const carousel = sec.musicCarouselShelfRenderer as { contents?: YtmSectionContentItem[] } | undefined;
    const grid = sec.gridRenderer as { items?: YtmSectionContentItem[] } | undefined;
    const items = carousel?.contents ?? grid?.items ?? [];

    for (const entry of items) {
      if (!entry.musicTwoRowItemRenderer) continue;
      const parsed = parseTwoRowItem(entry.musicTwoRowItemRenderer, providerId);
      if (parsed?.kind === 'playlist' && !seen.has(parsed.item.id)) {
        seen.add(parsed.item.id);
        playlists.push(parsed.item);
      }
    }
  }

  return playlists;
}

export function extractBrowseShelves(
  res: YtmBrowseResponse,
  providerId: string
): {
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
  tracks: Track[];
} {
  const { allSections: sections } = extractBrowseSections(res);

  const albums: Album[] = [];
  const artists: Artist[] = [];
  const playlists: Playlist[] = [];
  const tracks: Track[] = [];

  for (const sec of sections) {
    const carousel = sec.musicCarouselShelfRenderer as { contents?: YtmSectionContentItem[] } | undefined;
    const shelf = sec.musicShelfRenderer as { contents?: YtmSectionContentItem[] } | undefined;
    const grid = sec.gridRenderer as { items?: YtmSectionContentItem[] } | undefined;
    const cardShelf = sec.musicCardShelfRenderer as { contents?: YtmSectionContentItem[] } | undefined;
    const items = carousel?.contents ?? shelf?.contents ?? grid?.items ?? cardShelf?.contents ?? [];

    for (const entry of items) {
      if (entry.musicTwoRowItemRenderer) {
        const parsed = parseTwoRowItem(entry.musicTwoRowItemRenderer, providerId);
        if (parsed?.kind === 'album') albums.push(parsed.item);
        else if (parsed?.kind === 'artist') artists.push(parsed.item);
        else if (parsed?.kind === 'playlist') playlists.push(parsed.item);
        else if (parsed?.kind === 'track' && !isAnomalousTrack(parsed.item, 'playlist')) {
          tracks.push(parsed.item);
        }
      } else if (entry.musicResponsiveListItemRenderer) {
        const item = entry.musicResponsiveListItemRenderer;
        const browseEp = item.navigationEndpoint?.browseEndpoint;
        if (isArtistEndpoint(browseEp)) {
          const art = parseArtistListItem(item, providerId);
          if (art) artists.push(art);
        } else if (isAlbumEndpoint(browseEp)) {
          const alb = parseAlbumListItem(item, providerId);
          if (alb) albums.push(alb);
        } else if (isPlaylistEndpoint(browseEp)) {
          const pl = parsePlaylistListItem(item, providerId);
          if (pl) playlists.push(pl);
        } else {
          const tr = parseTrackListItem(item, providerId, { mode: 'playlist' });
          if (tr) tracks.push(tr);
        }
      }
    }
  }

  return { albums, artists, playlists, tracks };
}
