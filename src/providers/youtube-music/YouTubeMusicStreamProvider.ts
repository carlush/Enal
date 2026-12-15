import {
  getPlatformBridge,
  type AudioStreamProvider,
  type PluginManifest,
  type ResolvedStream,
  type StreamResolveOptions,
  type Track
} from '@core';

export const YOUTUBE_MUSIC_MANIFEST: PluginManifest = {
  id: 'com.enal.provider.ytmusic',
  name: 'YouTube Music (yt-dlp)',
  version: '0.1.1',
  description:
    'Поиск чистого аудиопотока максимального качества (Opus / WebM / AAC) через yt-dlp без видеопотоков с учётом длительности и Official Audio / Topic.',
  author: 'Enal Core',
  capabilities: ['audio-stream'],
  platforms: ['desktop'],
  priority: 100,
  builtin: true
};

export class YouTubeMusicStreamProvider implements AudioStreamProvider {
  readonly id = YOUTUBE_MUSIC_MANIFEST.id;
  readonly manifest = YOUTUBE_MUSIC_MANIFEST;
  readonly priority = 100;

  canResolve(track: Track): boolean {
    return Boolean(track.title && track.artist);
  }

  async resolveStream(track: Track, options?: StreamResolveOptions): Promise<ResolvedStream> {
    const bridge = getPlatformBridge();
    if (!bridge.resolveAudioWithEngine) {
      throw new Error('Текущая платформа не поддерживает аудиодвижок yt-dlp.');
    }

    const res = await bridge.resolveAudioWithEngine({
      trackId: track.id,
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
