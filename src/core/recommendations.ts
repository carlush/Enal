import type { MetadataProvider } from './providers';
import type { Album, Artist, Playlist, Track } from './types';

const TASTE_STORAGE_KEY = 'enal:taste-profile:v2';
const LEGACY_TASTE_STORAGE_KEY = 'enal:taste-profile:v1';
const HOME_FEED_CACHE_TTL_MS = 5 * 60 * 1000;

interface ArtistTasteEntry {
  id: string;
  name: string;
  score: number;
  picture?: string;
  lastUpdated: number;
}

interface TasteProfile {
  artists: Record<string, ArtistTasteEntry>;
  recentTrackIds: string[];
  recentMixIds: string[];
}

export interface HomeFeedData {
  mixes: Playlist[];
  trendingPlaylists: Playlist[];
  popularAlbums: Album[];
  similarArtists: Artist[];
  similarArtistsTitle: string;
}

function readProfile(): TasteProfile {
  try {
    if (typeof localStorage === 'undefined') {
      return { artists: {}, recentTrackIds: [], recentMixIds: [] };
    }
    if (localStorage.getItem(LEGACY_TASTE_STORAGE_KEY)) {
      localStorage.removeItem(LEGACY_TASTE_STORAGE_KEY);
    }
    const raw = localStorage.getItem(TASTE_STORAGE_KEY);
    if (!raw) return { artists: {}, recentTrackIds: [], recentMixIds: [] };
    const parsed = JSON.parse(raw) as Partial<TasteProfile>;
    const cleanArtists: Record<string, ArtistTasteEntry> = {};
    for (const [key, entry] of Object.entries(parsed.artists ?? {})) {
      if (entry?.id && !entry.id.startsWith('deezer:')) {
        cleanArtists[key] = entry;
      }
    }
    return {
      artists: cleanArtists,
      recentTrackIds: Array.isArray(parsed.recentTrackIds) ? parsed.recentTrackIds : [],
      recentMixIds: Array.isArray(parsed.recentMixIds) ? parsed.recentMixIds : []
    };
  } catch {
    return { artists: {}, recentTrackIds: [], recentMixIds: [] };
  }
}

function isFeedPopulated(data: HomeFeedData): boolean {
  return (
    data.mixes.length > 0 ||
    data.trendingPlaylists.length > 0 ||
    data.popularAlbums.length > 0 ||
    data.similarArtists.length > 0
  );
}

function writeProfile(profile: TasteProfile): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore quota errors
  }
}

function dedupeTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    const key = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
    if (seen.has(t.id) || seen.has(key)) continue;
    seen.add(t.id);
    seen.add(key);
    out.push(t);
  }
  return out;
}

function pickCollageCovers(tracks: Track[]): string[] {
  const seen = new Set<string>();
  const covers: string[] = [];
  for (const t of tracks) {
    const c = t.artwork?.hq ?? t.coverLarge ?? t.coverMedium;
    if (c && !seen.has(c)) {
      seen.add(c);
      covers.push(c);
      if (covers.length >= 4) break;
    }
  }
  return covers;
}

export class RecommendationEngine {
  private profile: TasteProfile;
  private readonly generatedMixCache = new Map<string, Playlist>();
  private homeFeedCache: { data: HomeFeedData; expiresAt: number } | null = null;
  private homeFeedInFlight: Promise<HomeFeedData> | null = null;

  constructor() {
    this.profile = readProfile();
  }

  invalidateHomeFeedCache(): void {
    this.homeFeedCache = null;
  }

  recordLike(track: Track, liked: boolean): void {
    this.updateArtistScore(track, liked ? 3 : -2);
    this.invalidateHomeFeedCache();
  }

  recordTrackCompletion(track: Track, listenedSec: number): void {
    const dur = track.durationSec || 0;
    if (dur <= 0) return;

    if (listenedSec >= dur * 0.5) {
      this.updateArtistScore(track, 2);
      this.profile.recentTrackIds = [
        track.id,
        ...this.profile.recentTrackIds.filter((id) => id !== track.id)
      ].slice(0, 60);
      writeProfile(this.profile);
    } else if (listenedSec > 0.8 && listenedSec < 10 && dur > 30) {
      // Быстрый скип в первые 10 секунд
      this.updateArtistScore(track, -1);
    }
  }

  recordMixOpened(mixId: string): void {
    this.profile.recentMixIds = [
      mixId,
      ...this.profile.recentMixIds.filter((id) => id !== mixId)
    ].slice(0, 8);
    writeProfile(this.profile);
  }

  getGeneratedMix(mixId: string): Playlist | undefined {
    return this.generatedMixCache.get(mixId);
  }

  getRecentMixIds(): string[] {
    return this.profile.recentMixIds;
  }

  getTopArtists(limit = 3): ArtistTasteEntry[] {
    return Object.values(this.profile.artists)
      .filter((a) => a.score > 0 && Boolean(a.id) && !a.id.startsWith('deezer:'))
      .sort((a, b) => b.score - a.score || b.lastUpdated - a.lastUpdated)
      .slice(0, limit);
  }

  private updateArtistScore(track: Track, delta: number): void {
    const artistId = track.artistId;
    if (!artistId) return;

    const current = this.profile.artists[artistId];
    const nextScore = Math.max(-5, Math.min(100, (current?.score ?? 0) + delta));

    this.profile.artists[artistId] = {
      id: artistId,
      name: track.artist,
      score: nextScore,
      picture: track.coverMedium,
      lastUpdated: Date.now()
    };

    // Ограничиваем размер профиля до 50 артистов
    const all = Object.values(this.profile.artists).sort(
      (a, b) => b.lastUpdated - a.lastUpdated
    );
    if (all.length > 50) {
      this.profile.artists = Object.fromEntries(all.slice(0, 50).map((a) => [a.id, a]));
    }

    writeProfile(this.profile);
  }

  async buildHomeFeed(
    provider: MetadataProvider,
    options?: { forceRefresh?: boolean }
  ): Promise<HomeFeedData> {
    if (options?.forceRefresh) {
      this.invalidateHomeFeedCache();
    } else if (this.homeFeedCache && this.homeFeedCache.expiresAt > Date.now()) {
      return this.homeFeedCache.data;
    } else if (this.homeFeedInFlight) {
      return this.homeFeedInFlight;
    }

    const task = this.computeHomeFeed(provider)
      .then((data) => {
        if (isFeedPopulated(data)) {
          this.homeFeedCache = {
            data,
            expiresAt: Date.now() + HOME_FEED_CACHE_TTL_MS
          };
        }
        return data;
      })
      .finally(() => {
        if (this.homeFeedInFlight === task) {
          this.homeFeedInFlight = null;
        }
      });

    this.homeFeedInFlight = task;
    return task;
  }

  private async computeHomeFeed(provider: MetadataProvider): Promise<HomeFeedData> {
    const charts = await provider.getCharts(20);
    const topTasteArtists = this.getTopArtists(3);

    const anchorArtists: Array<{ id: string; name: string }> =
      topTasteArtists.length > 0
        ? topTasteArtists.map((a) => ({ id: a.id, name: a.name }))
        : charts.artists.slice(0, 2).map((a) => ({ id: a.id, name: a.name }));

    const mixes: Playlist[] = [];
    let similarArtists: Artist[] = charts.artists;
    let similarArtistsTitle = 'Популярные артисты';

    let primaryAnchor: { id: string; name: string } | undefined = anchorArtists[0];
    let secondaryAnchor: { id: string; name: string } | undefined = anchorArtists[1];
    let usedTasteAnchors = topTasteArtists.length > 0;

    // 1. Собираем данные для персональных миксов через /artist/{id}/radio, /top, /related
    let [primaryRadio, primaryRelated, secondaryRadio] = await Promise.all([
      primaryAnchor ? provider.getArtistRadio(primaryAnchor.id, 18).catch(() => []) : Promise.resolve([]),
      primaryAnchor ? provider.getArtistRelated(primaryAnchor.id, 12).catch(() => []) : Promise.resolve([]),
      secondaryAnchor ? provider.getArtistRadio(secondaryAnchor.id, 15).catch(() => []) : Promise.resolve([])
    ]);

    if (
      usedTasteAnchors &&
      primaryRadio.length === 0 &&
      primaryRelated.length === 0 &&
      charts.artists.length > 0
    ) {
      usedTasteAnchors = false;
      primaryAnchor = { id: charts.artists[0].id, name: charts.artists[0].name };
      secondaryAnchor = charts.artists[1]
        ? { id: charts.artists[1].id, name: charts.artists[1].name }
        : undefined;
      [primaryRadio, primaryRelated, secondaryRadio] = await Promise.all([
        provider.getArtistRadio(primaryAnchor.id, 18).catch(() => []),
        provider.getArtistRelated(primaryAnchor.id, 12).catch(() => []),
        secondaryAnchor
          ? provider.getArtistRadio(secondaryAnchor.id, 15).catch(() => [])
          : Promise.resolve([])
      ]);
    }

    if (primaryRelated.length > 0 && usedTasteAnchors && primaryAnchor) {
      similarArtists = primaryRelated;
      similarArtistsTitle = `Похожие на ${primaryAnchor.name}`;
    } else if (primaryRelated.length > 0 && primaryAnchor) {
      similarArtists = primaryRelated;
      similarArtistsTitle = `Похожие артисты · рядом с ${primaryAnchor.name}`;
    }

    // Микс 1: «Микс дня»
    const dailyTracks = dedupeTracks([
      ...primaryRadio.slice(0, 8),
      ...secondaryRadio.slice(0, 7),
      ...charts.tracks.slice(0, 10)
    ]).slice(0, 22);

    if (dailyTracks.length > 0) {
      const dailyCollage = pickCollageCovers(dailyTracks);
      const basedOnText =
        usedTasteAnchors
          ? `Собрано для вас на основе прослушиваний и лайков: ${topTasteArtists.map((a) => a.name).join(', ')}`
          : `Стартовый микс дня на основе мирового чарта и радиостанции ${primaryAnchor?.name ?? 'Enal'}`;

      const dailyMix: Playlist = {
        id: 'mix:daily',
        sourceId: 'daily',
        providerId: 'com.enal.recommendations',
        title: 'Микс дня',
        description: dailyTracks
          .slice(0, 4)
          .map((t) => t.artist)
          .join(', '),
        reason: basedOnText,
        creator: 'Enal Для тебя',
        coverMedium: dailyCollage[0],
        coverLarge: dailyCollage[0],
        coverXl: dailyCollage[0],
        collageCovers: dailyCollage,
        trackCount: dailyTracks.length,
        tracks: dailyTracks,
        isGenerated: true
      };
      mixes.push(dailyMix);
      this.generatedMixCache.set(dailyMix.id, dailyMix);
    }

    // Микс 2: «Похоже на {Артист}»
    if (primaryAnchor) {
      const relatedTopLists = await Promise.all(
        primaryRelated.slice(0, 3).map((a) => provider.getArtistTopTracks(a.id, 6).catch(() => []))
      );
      const similarMixTracks = dedupeTracks([
        ...primaryRadio.slice(0, 8),
        ...relatedTopLists.flat()
      ]).slice(0, 20);

      if (similarMixTracks.length > 0) {
        const collage = pickCollageCovers(similarMixTracks);
        const mixId = `mix:similar:${primaryAnchor.id}`;
        const similarMix: Playlist = {
          id: mixId,
          sourceId: primaryAnchor.id,
          providerId: 'com.enal.recommendations',
          title: `Похоже на ${primaryAnchor.name}`,
          description: primaryRelated
            .slice(0, 4)
            .map((a) => a.name)
            .join(', ') || primaryAnchor.name,
          reason:
            usedTasteAnchors
              ? `Собрано для вас на основе вашего интереса к ${primaryAnchor.name} и связанных исполнителей`
              : `Подборка родственных исполнителей и радио-волны ${primaryAnchor.name}`,
          creator: 'Enal Радио',
          coverMedium: collage[0],
          coverLarge: collage[0],
          coverXl: collage[0],
          collageCovers: collage,
          trackCount: similarMixTracks.length,
          tracks: similarMixTracks,
          isGenerated: true
        };
        mixes.push(similarMix);
        this.generatedMixCache.set(similarMix.id, similarMix);
      }
    }

    // Микс 3: второй топ-артист или «Открытия волны»
    if (secondaryAnchor && secondaryRadio.length > 0) {
      const secRelated = await provider.getArtistRelated(secondaryAnchor.id, 6).catch(() => []);
      const secRelatedTops = await Promise.all(
        secRelated.slice(0, 2).map((a) => provider.getArtistTopTracks(a.id, 5).catch(() => []))
      );
      const secTracks = dedupeTracks([...secondaryRadio.slice(0, 10), ...secRelatedTops.flat()]).slice(
        0,
        20
      );
      if (secTracks.length > 0) {
        const collage = pickCollageCovers(secTracks);
        const mixId = `mix:similar:${secondaryAnchor.id}`;
        const secMix: Playlist = {
          id: mixId,
          sourceId: secondaryAnchor.id,
          providerId: 'com.enal.recommendations',
          title: `Похоже на ${secondaryAnchor.name}`,
          description: secRelated
            .slice(0, 4)
            .map((a) => a.name)
            .join(', ') || secondaryAnchor.name,
          reason:
            usedTasteAnchors && topTasteArtists.length > 1
              ? `Собрано для вас на основе вашего интереса к ${secondaryAnchor.name}`
              : `Волна и похожие исполнители вокруг ${secondaryAnchor.name}`,
          creator: 'Enal Радио',
          coverMedium: collage[0],
          coverLarge: collage[0],
          coverXl: collage[0],
          collageCovers: collage,
          trackCount: secTracks.length,
          tracks: secTracks,
          isGenerated: true
        };
        mixes.push(secMix);
        this.generatedMixCache.set(secMix.id, secMix);
      }
    }

    // Микс 4: «Новые открытия» (треки, которые пользователь ещё не слушал)
    const recentSet = new Set(this.profile.recentTrackIds);
    const discoveryTracks = dedupeTracks([
      ...charts.tracks.filter((t) => !recentSet.has(t.id)),
      ...secondaryRadio.filter((t) => !recentSet.has(t.id))
    ]).slice(0, 20);

    if (discoveryTracks.length > 0) {
      const collage = pickCollageCovers(discoveryTracks);
      const discoveryMix: Playlist = {
        id: 'mix:discovery',
        sourceId: 'discovery',
        providerId: 'com.enal.recommendations',
        title: 'Свежие открытия',
        description: discoveryTracks
          .slice(0, 4)
          .map((t) => t.artist)
          .join(', '),
        reason: 'Треки из актуальных подборок и радиоволн, которых ещё нет в вашей истории прослушиваний',
        creator: 'Enal Открытия',
        coverMedium: collage[0],
        coverLarge: collage[0],
        coverXl: collage[0],
        collageCovers: collage,
        trackCount: discoveryTracks.length,
        tracks: discoveryTracks,
        isGenerated: true
      };
      mixes.push(discoveryMix);
      this.generatedMixCache.set(discoveryMix.id, discoveryMix);
    }

    return {
      mixes,
      trendingPlaylists: charts.playlists,
      popularAlbums: charts.albums,
      similarArtists,
      similarArtistsTitle
    };
  }
}
