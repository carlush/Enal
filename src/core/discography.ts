/**
 * Нормализация, классификация (альбомы/синглы/сборники/концерты) и склейка Deluxe/Remaster дублей дискографии.
 * Чистый платформонезависимый модуль (без React, DOM и Electron).
 */
import type { Album } from './types';

export type AlbumCategory = 'album' | 'single' | 'compilation' | 'live_remix';

export interface MusicBrainzReleaseMeta {
  title: string;
  normalizedKey: string;
  originalReleaseYear?: number;
  firstReleaseDate?: string;
  primaryType?: string;
  secondaryTypes?: string[];
}

const EDITION_PAREN_RE =
  /(\(|\[)[^)\]]*(?:deluxe|super\s*deluxe|expanded|special|collector'?s|anniversary|remaster(?:ed)?|explicit|clean|bonus\s*track|legacy|edition|version|intl|uk|us|japan|\b(?:19|20)\d{2}\b|\b\d+(?:st|nd|rd|th)\b)[^)\]]*(\)|\])/gi;

const TRAILING_EDITION_RE =
  /\s*(?::|-)?\s*(?:\b(?:\d+(?:st|nd|rd|th)\s+anniversary|super\s+deluxe|deluxe|expanded|special|collector'?s|legacy|bonus\s+track(?:s)?)\s*(?:edition|version)?|\b(?:explicit|clean)\s+version|\b(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?)\b.*$/i;

const MILESTONE_NUMBER_RE = /(?<=[\p{L}]{5,})\s+(?:25|40)(?:\s+(?:super|deluxe|anniversary|edition).*)?$/iu;

const COMPILATION_KEYWORDS_RE =
  /\b(?:greatest\s+hits|the\s+essential|essential|best\s+of|anthology|number\s+ones|singles\s+collection|collection|collectables|gold|20th\s+century\s+masters|definitive|box\s+set|rarities|icon|this\s+is\s+it|(?:g|d|b)[\s-]+sides)\b/i;

const LIVE_REMIX_KEYWORDS_RE =
  /\b(?:live\s+at|live\s+in|live\s+from|in\s+concert|world\s+tour\s+live|mtv\s+unplugged|unplugged|remix(?:es|ed)?|in\s+the\s+mix|a\s+cappella|a\s+capella|mashup|dub\s+mix)\b|\(\s*live\s*\)|\[\s*live\s*\]|\s+live$/i;

const SINGLE_EP_KEYWORDS_RE = /\b(?:ep|single|episode\s+\d+)\b/i;

export function parseYearFromDate(raw?: string): number | undefined {
  if (!raw) return undefined;
  const m = raw.match(/\b((?:19|20)\d{2})\b/);
  if (!m) return undefined;
  const year = Number(m[1]);
  return Number.isFinite(year) ? year : undefined;
}

/**
 * Нормализует название альбома в канонический ключ группы (убирает Deluxe, Remastered, Anniversary и т.д.).
 */
export function normalizeAlbumGroupKey(title: string): string {
  let cleaned = title.replace(EDITION_PAREN_RE, ' ').trim();
  cleaned = cleaned.replace(TRAILING_EDITION_RE, ' ').trim();
  cleaned = cleaned.replace(MILESTONE_NUMBER_RE, '').trim();

  const normalized = cleaned
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return (
    normalized ||
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Определяет категорию релиза на основе recordType провайдера каталога, метаданных MusicBrainz и эвристики названия.
 */
export function classifyAlbumCategory(
  album: Album,
  mbMeta?: Pick<MusicBrainzReleaseMeta, 'primaryType' | 'secondaryTypes'>
): AlbumCategory {
  const secondary = (mbMeta?.secondaryTypes ?? []).map((t) => t.toLowerCase());
  const primaryMb = (mbMeta?.primaryType ?? '').toLowerCase();
  const title = album.title ?? '';

  if (
    secondary.some((t) => t === 'live' || t === 'remix' || t === 'dj-mix') ||
    LIVE_REMIX_KEYWORDS_RE.test(title)
  ) {
    return 'live_remix';
  }

  if (
    album.recordType === 'compile' ||
    secondary.some((t) => t === 'compilation' || t === 'soundtrack') ||
    COMPILATION_KEYWORDS_RE.test(title)
  ) {
    return 'compilation';
  }

  if (
    album.recordType === 'single' ||
    album.recordType === 'ep' ||
    primaryMb === 'single' ||
    primaryMb === 'ep' ||
    SINGLE_EP_KEYWORDS_RE.test(title)
  ) {
    return 'single';
  }

  return 'album';
}

function scorePrimaryEdition(album: Album, groupKey: string): number {
  const titleLower = album.title.toLowerCase();
  const fullNorm = titleLower
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let score = 0;

  // Предпочитаем стандартное оригинальное издание, если оно точно совпадает с ключом без модификаторов
  if (fullNorm === groupKey) score += 60;
  else if (!/(super\s*deluxe|collector|anniversary|25|40)/i.test(titleLower)) score += 35;

  if (/remaster/i.test(titleLower)) score += 10;
  if (/deluxe/i.test(titleLower)) score -= 8;
  if (/super\s*deluxe|collector|anniversary/i.test(titleLower)) score -= 18;
  if (/\bclean\b/i.test(titleLower)) score -= 25;

  const tracks = album.trackCount ?? 0;
  if (tracks >= 6) score += 20;
  else if (tracks === 1) score -= 20;

  if (album.fans && album.fans > 0) {
    score += Math.min(25, Math.log10(album.fans + 1) * 4);
  }

  const yr = parseYearFromDate(album.releaseDate);
  if (yr && yr < 2005) score += 8;

  return score;
}

export function getEffectiveReleaseYear(album: Album): number {
  return album.originalReleaseYear ?? parseYearFromDate(album.releaseDate) ?? 0;
}

export function sortAlbumsByReleaseYear(albums: Album[]): Album[] {
  return [...albums].sort((a, b) => {
    const yearDiff = getEffectiveReleaseYear(b) - getEffectiveReleaseYear(a);
    if (yearDiff !== 0) return yearDiff;
    return (b.fans ?? 0) - (a.fans ?? 0);
  });
}

/**
 * Склеивает дубли изданий одного альбома (Deluxe, Remaster, Anniversary) в primary.editions.
 */
export function deduplicateAlbums(albums: Album[]): Album[] {
  const groups = new Map<string, Album[]>();

  for (const album of albums) {
    const key = normalizeAlbumGroupKey(album.title) || album.id;
    const list = groups.get(key);
    if (list) list.push(album);
    else groups.set(key, [album]);
  }

  const deduped: Album[] = [];

  for (const [key, list] of groups.entries()) {
    const sortedEditions = [...list].sort(
      (a, b) => scorePrimaryEdition(b, key) - scorePrimaryEdition(a, key)
    );
    const primary = sortedEditions[0];
    const earliestYear = list.reduce<number | undefined>((minYr, ed) => {
      const y = ed.originalReleaseYear ?? parseYearFromDate(ed.releaseDate);
      if (!y) return minYr;
      return minYr === undefined || y < minYr ? y : minYr;
    }, undefined);
    const maxFans = list.reduce((mx, ed) => Math.max(mx, ed.fans ?? 0), 0);

    const enrichedPrimary: Album = {
      ...primary,
      canonicalGroupTitle: key,
      originalReleaseYear: primary.originalReleaseYear ?? earliestYear,
      fans: maxFans > 0 ? maxFans : primary.fans,
      category: primary.category ?? classifyAlbumCategory(primary),
      ...(sortedEditions.length > 1
        ? { editions: sortedEditions }
        : primary.editions
          ? { editions: primary.editions }
          : {})
    };

    deduped.push(enrichedPrimary);
  }

  return sortAlbumsByReleaseYear(deduped);
}
