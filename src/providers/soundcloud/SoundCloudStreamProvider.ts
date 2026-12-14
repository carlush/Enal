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
  name: 'SoundCloud Fallback',
  version: '0.1.1',
  description:
    'Запасной аудиопровайдер на базе публичного веб-API SoundCloud (HLS и progressive MP3) с автоматическим получением client_id.',
  author: 'Enal Core',
  capabilities: ['audio-stream'],
  platforms: ['desktop', 'android'],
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

  async resolveStream(track: Track, _options?: StreamResolveOptions): Promise<ResolvedStream> {
    const bridge = getPlatformBridge();
    if (!bridge.resolveSoundCloudStream) {
      throw new Error('Текущая платформа не поддерживает экстрактор SoundCloud.');
    }

    const res = await bridge.resolveSoundCloudStream({
      title: track.title,
      artist: track.artist,
      durationSec: track.durationSec
    });

    return {
      trackId: track.id,
      providerId: this.id,
      providerName: this.manifest.name,
      streamUrl: res.streamUrl,
      mimeType: res.mimeType,
      isHls: res.isHls,
      bitrateKbps: res.bitrateKbps,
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
