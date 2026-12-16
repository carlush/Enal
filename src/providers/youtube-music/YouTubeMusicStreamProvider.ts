/**
 * Прямой 1-в-1 аудиопровайдер YouTube Music через нативный Electron Innertube API (Opus / AAC).
 */
import {
  getPlatformBridge,
  type AudioStreamProvider,
  type PluginManifest,
  type ResolvedStream,
  type StreamResolveOptions,
  type Track
} from '@core';

const VALID_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export const YOUTUBE_MUSIC_MANIFEST: PluginManifest = {
  id: 'com.enal.provider.ytmusic',
  name: 'YouTube Music (Innertube 1:1)',
  version: '0.2.0',
  description:
    'Прямой резолв чистого аудиопотока (Opus 48 kHz / AAC) по точному videoId через YouTube Music Innertube API без сторонних бинарников.',
  author: 'Enal Core',
  capabilities: ['audio-stream'],
  platforms: ['desktop'],
  priority: 100,
  builtin: true
};

export function resolveTrackVideoId(
  track: Pick<Track, 'id' | 'sourceId' | 'providerId' | 'videoId'>,
  preferredVideoId?: string
): string | undefined {
  const candidates = [
    preferredVideoId,
    track.videoId,
    track.providerId === 'com.enal.provider.ytm-catalog' ? track.sourceId : undefined,
    track.id.startsWith('ytm:') ? track.id.slice(4) : undefined
  ];
  for (const cand of candidates) {
    if (cand && VALID_VIDEO_ID_RE.test(cand.trim())) {
      return cand.trim();
    }
  }
  return undefined;
}

export class YouTubeMusicStreamProvider implements AudioStreamProvider {
  readonly id = YOUTUBE_MUSIC_MANIFEST.id;
  readonly manifest = YOUTUBE_MUSIC_MANIFEST;
  readonly priority = 100;

  canResolve(track: Track): boolean {
    return Boolean(track.videoId || (track.title && track.artist));
  }

  async resolveStream(track: Track, options?: StreamResolveOptions): Promise<ResolvedStream> {
    const bridge = getPlatformBridge();
    if (!bridge.resolveAudioWithEngine) {
      throw new Error('Текущая платформа не поддерживает нативный Innertube аудиодвижок.');
    }

    const excluded = new Set(options?.excludeVideoIds ?? []);
    const candidateVideoId = resolveTrackVideoId(track, options?.preferredVideoId);
    const directVideoId =
      candidateVideoId && !excluded.has(candidateVideoId) ? candidateVideoId : undefined;

    const res = await bridge.resolveAudioWithEngine({
      trackId: track.id,
      ...(directVideoId ? { videoId: directVideoId } : {}),
      title: track.title,
      artist: track.artist,
      album: track.album,
      isrc: track.isrc,
      durationSec: track.durationSec,
      source: 'youtube',
      audioQuality: options?.audioQuality,
      forceRefresh: options?.forceRefresh,
      excludeVideoIds: options?.excludeVideoIds
    });

    return {
      trackId: track.id,
      providerId: this.id,
      providerName: this.manifest.name,
      streamUrl: res.streamUrl,
      mimeType: res.mimeType,
      isHls: res.isHls,
      codec: res.codec,
      codecLabel: res.codecLabel,
      bitrateKbps: res.bitrateKbps,
      sampleRateHz: res.sampleRateHz,
      bitDepth: res.bitDepth,
      lossless: res.lossless ?? false,
      sourceProvider: res.sourceProvider ?? 'YouTube Music',
      cacheMode: res.cacheMode,
      engine: res.engine,
      sourceVideoId: res.sourceId,
      matchedTitle: res.matchedTitle,
      matchedArtist: res.matchedArtist,
      matchedDurationSec: res.matchedDurationSec,
      matchScore: res.matchScore,
      matchLabel: res.matchLabel,
      resolvedAt: Date.now(),
      expiresAt: res.expiresAt,
      fromCache: res.cacheMode === 'disk-cache',
      timings: res.timings
    };
  }
}
