/**
 * Ранжирование результатов поиска и выбор карточки «Лучший результат» (Top Result).
 * Чистый платформонезависимый модуль (без React, DOM и Electron).
 */
import type { Album, Artist, SearchResults, Track } from './types';

export type TopResult =
  | { kind: 'artist'; item: Artist }
  | { kind: 'album'; item: Album }
  | { kind: 'track'; item: Track };

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTitleModifiers(title: string): string {
  return normalizeSearchText(
    title
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|single\s+version|radio\s+edit|album\s+version|deluxe.*|edit)\b.*$/i, '')
  );
}

function wordOverlap(a: string, b: string): number {
  const ta = new Set(a.split(' ').filter(Boolean));
  const tb = new Set(b.split(' ').filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let hits = 0;
  for (const w of ta) {
    if (tb.has(w)) hits += 1;
  }
  return hits / Math.max(ta.size, tb.size);
}

function queryTokensInTarget(queryTokens: string[], targetText: string): number {
  if (queryTokens.length === 0) return 0;
  const targetSet = new Set(targetText.split(' ').filter(Boolean));
  let hits = 0;
  for (const t of queryTokens) {
    if (targetSet.has(t)) hits += 1;
  }
  return hits / queryTokens.length;
}

function scoreArtist(queryNorm: string, artist: Artist): number {
  const nameNorm = normalizeSearchText(artist.name);
  if (!nameNorm) return -100;

  let score = 0;
  const fans = artist.fans ?? 0;
  const fanBoost = Math.min(65, Math.log10(fans + 1) * 9);

  if (nameNorm === queryNorm) {
    score = 180 + fanBoost;
  } else if (nameNorm.startsWith(queryNorm) || queryNorm.startsWith(nameNorm)) {
    score = 115 + Math.min(50, Math.log10(fans + 1) * 7.5);
  } else {
    score = Math.round(wordOverlap(queryNorm, nameNorm) * 90) + Math.min(35, Math.log10(fans + 1) * 5);
  }

  // Защита от ноунейм-тёзок при наличии популярных треков/альбомов
  if (fans < 150) {
    score -= 35;
  }

  return score;
}

function scoreTrack(queryNorm: string, queryTokens: string[], track: Track, index: number): number {
  const titleNorm = normalizeSearchText(track.title);
  const titleCore = stripTitleModifiers(track.title);
  const artistNorm = normalizeSearchText(track.artist);
  if (!titleNorm && !titleCore) return -100;

  const rankBoost = Math.min(48, Math.log10((track.rank ?? 0) + 1) * 7);
  const positionBonus = Math.max(0, 12 - index * 2);

  // Проверяем, совпадает ли сам title (а не только имя артиста при запросе "Michael Jackson")
  const titleCoverage = Math.max(
    wordOverlap(queryNorm, titleNorm),
    wordOverlap(queryNorm, titleCore)
  );
  const queryTitleHits = queryTokensInTarget(queryTokens, titleCore || titleNorm);

  let score = 0;
  if (titleNorm === queryNorm || titleCore === queryNorm) {
    score = 190 + rankBoost + positionBonus;
  } else if (
    (titleCore && `${artistNorm} ${titleCore}` === queryNorm) ||
    (titleCore && `${titleCore} ${artistNorm}` === queryNorm)
  ) {
    score = 205 + rankBoost;
  } else if (queryTitleHits >= 0.5 && queryTokensInTarget(queryTokens, `${artistNorm} ${titleCore}`) >= 0.85) {
    // Связка "артист + название трека"
    score = 175 + rankBoost + positionBonus;
  } else if (queryTitleHits > 0 && (titleCore.startsWith(queryNorm) || titleNorm.startsWith(queryNorm))) {
    score = 125 + rankBoost + positionBonus;
  } else if (queryTitleHits > 0) {
    score = Math.round(titleCoverage * 95) + Math.min(25, rankBoost * 0.5);
  } else {
    // Название трека не содержит слов запроса (вероятно запрос был только по имени артиста)
    score = 10;
  }

  return score;
}

function scoreAlbum(queryNorm: string, queryTokens: string[], album: Album, index: number): number {
  const titleNorm = normalizeSearchText(album.title);
  const titleCore = stripTitleModifiers(album.title);
  const artistNorm = normalizeSearchText(album.artist);
  if (!titleNorm && !titleCore) return -100;

  const fansBoost = Math.min(44, Math.log10((album.fans ?? 0) + 1) * 7);
  const positionBonus = Math.max(0, 10 - index * 2);
  const queryTitleHits = queryTokensInTarget(queryTokens, titleCore || titleNorm);

  let score = 0;
  if (titleNorm === queryNorm || titleCore === queryNorm) {
    score = 186 + fansBoost + positionBonus;
  } else if (
    (titleCore && `${artistNorm} ${titleCore}` === queryNorm) ||
    (titleCore && `${titleCore} ${artistNorm}` === queryNorm)
  ) {
    score = 195 + fansBoost;
  } else if (queryTitleHits >= 0.5 && queryTokensInTarget(queryTokens, `${artistNorm} ${titleCore}`) >= 0.85) {
    score = 165 + fansBoost + positionBonus;
  } else if (queryTitleHits > 0 && (titleCore.startsWith(queryNorm) || titleNorm.startsWith(queryNorm))) {
    score = 115 + fansBoost + positionBonus;
  } else if (queryTitleHits > 0) {
    score = Math.round(wordOverlap(queryNorm, titleCore || titleNorm) * 85) + positionBonus;
  } else {
    score = 5;
  }

  return score;
}

/**
 * Сортирует список артистов в выдаче по релевантности и популярности (nb_fan), отсеивая ноунейм-тёзок вниз.
 */
export function rankArtistsByPopularity(query: string, artists: Artist[]): Artist[] {
  const queryNorm = normalizeSearchText(query);
  if (!queryNorm || artists.length <= 1) return artists;
  return [...artists].sort((a, b) => scoreArtist(queryNorm, b) - scoreArtist(queryNorm, a));
}

/**
 * Вычисляет лучший результат поиска среди артистов, треков и альбомов.
 */
export function computeTopResult(query: string, results: SearchResults): TopResult | null {
  const queryNorm = normalizeSearchText(query);
  if (!queryNorm) return null;

  const queryTokens = queryNorm.split(' ').filter(Boolean);
  let best: TopResult | null = null;
  let bestScore = -Infinity;

  for (const artist of results.artists.slice(0, 8)) {
    const s = scoreArtist(queryNorm, artist);
    if (s > bestScore) {
      bestScore = s;
      best = { kind: 'artist', item: artist };
    }
  }

  results.tracks.slice(0, 10).forEach((track, idx) => {
    const s = scoreTrack(queryNorm, queryTokens, track, idx);
    if (s > bestScore) {
      bestScore = s;
      best = { kind: 'track', item: track };
    }
  });

  results.albums.slice(0, 10).forEach((album, idx) => {
    const s = scoreAlbum(queryNorm, queryTokens, album, idx);
    if (s > bestScore) {
      bestScore = s;
      best = { kind: 'album', item: album };
    }
  });

  return best;
}
