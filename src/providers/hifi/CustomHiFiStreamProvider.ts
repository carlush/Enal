/**
 * Провайдер пользовательского Hi-Fi API (инстанс задаётся в настройках, поиск по ISRC и названию).
 */
import {
  getPlatformBridge,
  type AudioStreamProvider,
  type PluginManifest,
  type ResolvedStream,
  type StreamResolveOptions,
  type Track
} from '@core';

export const CUSTOM_HIFI_MANIFEST: PluginManifest = {
  id: 'com.enal.provider.custom-hifi',
  name: 'Custom Hi-Fi API (FLAC)',
  version: '0.2.0',
  description:
    'Подключение пользовательского инстанса Hi-Fi API (FLAC / AAC 320) с поиском по ISRC и поддержкой BTS-манифеста или прямого потока.',
  author: 'Enal Core',
  capabilities: ['audio-stream'],
  platforms: ['desktop'],
  priority: 150,
  builtin: true
};

export interface CustomHiFiConfigState {
  enabled: boolean;
  hifiApiUrl: string;
}

export class CustomHiFiStreamProvider implements AudioStreamProvider {
  readonly id = CUSTOM_HIFI_MANIFEST.id;
  readonly manifest = CUSTOM_HIFI_MANIFEST;
  readonly priority = 150;
  readonly isHiFi = true;

  constructor(private readonly getConfig: () => CustomHiFiConfigState) {}

  canResolve(track: Track): boolean {
    const cfg = this.getConfig();
    if (!cfg.enabled || !cfg.hifiApiUrl?.trim()) return false;
    return Boolean(track.title && track.artist);
  }

  async resolveStream(track: Track, options?: StreamResolveOptions): Promise<ResolvedStream> {
    const bridge = getPlatformBridge();
    if (!bridge.resolveAudioWithEngine) {
      throw new Error('Платформа не поддерживает нативный Hi-Fi аудиодвижок.');
    }

    const res = await bridge.resolveAudioWithEngine({
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      isrc: track.isrc,
      durationSec: track.durationSec,
      source: 'custom-hifi',
      audioQuality: options?.audioQuality,
      forceRefresh: options?.forceRefresh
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
      lossless: res.lossless,
      sourceProvider: res.sourceProvider ?? 'Custom Hi-Fi API',
      cacheMode: res.cacheMode,
      engine: res.engine ?? 'custom-hifi',
      sourceVideoId: res.sourceId,
      matchedTitle: res.matchedTitle,
      matchedArtist: res.matchedArtist,
      matchedDurationSec: res.matchedDurationSec,
      matchScore: res.matchScore,
      matchLabel: res.matchLabel,
      resolvedAt: Date.now(),
      expiresAt: res.expiresAt,
      fromCache: false,
      timings: res.timings
    };
  }
}
