import {
  getPlatformBridge,
  type AudioStreamProvider,
  type PluginManifest,
  type ResolvedStream,
  type StreamResolveOptions,
  type Track
} from '@core';

export const SOUNDCLOUD_MANIFEST: PluginManifest = {
  id: 'com.enal.provider.soundcloud',
  name: 'SoundCloud Fallback (yt-dlp)',
  version: '0.1.1',
  description:
    'Автоматический резервный аудиоисточник через yt-dlp (scsearch3) с фильтрацией 30-секундных превью и максимальным битрейтом.',
  author: 'Enal Core',
  capabilities: ['audio-stream'],
  platforms: ['desktop'],
  priority: 50,
  builtin: true
};

export class SoundCloudStreamProvider implements AudioStreamProvider {
  readonly id = SOUNDCLOUD_MANIFEST.id;
  readonly manifest = SOUNDCLOUD_MANIFEST;
  readonly priority = 50;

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
      source: 'soundcloud',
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
      sourceProvider: res.sourceProvider ?? 'SoundCloud',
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
