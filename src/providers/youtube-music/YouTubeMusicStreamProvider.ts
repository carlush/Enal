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
  name: 'YouTube Music InnerTube',
  version: '0.1.1',
  description:
    'Подбор точного аудиопотока по названию, артисту и длительности через InnerTube API (приоритет Official Audio / Topic).',
  author: 'Enal Core',
  capabilities: ['audio-stream'],
  platforms: ['desktop', 'android'],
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

    if (!bridge.resolveYoutubeMusicStream) {
      throw new Error('Текущая платформа не поддерживает встроенный экстрактор YouTube Music.');
    }

    const res = await bridge.resolveYoutubeMusicStream({
      title: track.title,
      artist: track.artist,
      album: track.album,
      durationSec: track.durationSec,
      forceRefresh: options?.forceRefresh,
      preferredVideoId: options?.preferredVideoId
    });

    return {
      trackId: track.id,
      providerId: this.id,
      providerName: this.manifest.name,
      streamUrl: res.streamUrl,
      mimeType: res.mimeType,
      bitrateKbps: res.bitrateKbps,
      codec: res.codec,
      sourceVideoId: res.videoId,
      matchedTitle: res.matchedTitle,
      matchedArtist: res.matchedArtist,
      matchedDurationSec: res.matchedDurationSec,
      matchScore: res.matchScore,
      matchLabel: res.matchLabel,
      resolvedAt: Date.now(),
      expiresAt: res.expiresAt,
      fromCache: false
    };
  }
}
