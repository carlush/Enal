/**
 * Аудиопровайдер Deezer Hi-Fi (FLAC / MP3 320), использующий сохранённый в DPAPI Deezer ARL.
 */
import {
  getPlatformBridge,
  type AudioStreamProvider,
  type PluginManifest,
  type ResolvedStream,
  type StreamResolveOptions,
  type Track
} from '@core';

export const DEEZER_HIFI_MANIFEST: PluginManifest = {
  id: 'com.enal.provider.deezer-stream',
  name: 'Deezer Hi-Fi (FLAC / 320)',
  version: '0.1.3',
  description:
    'Прямой поток FLAC 16-bit/44.1 kHz и MP3 320 kbps по точному Deezer trackId с потоковой расшифровкой Blowfish-CBC (при наличии ARL).',
  author: 'Enal Core',
  capabilities: ['audio-stream'],
  platforms: ['desktop'],
  priority: 200,
  builtin: true
};

export interface DeezerHiFiConfigState {
  enabled: boolean;
  hasDeezerArl: boolean;
}

export class DeezerStreamProvider implements AudioStreamProvider {
  readonly id = DEEZER_HIFI_MANIFEST.id;
  readonly manifest = DEEZER_HIFI_MANIFEST;
  readonly priority = 200;
  readonly isHiFi = true;

  constructor(private readonly getConfig: () => DeezerHiFiConfigState) {}

  canResolve(track: Track): boolean {
    const cfg = this.getConfig();
    if (!cfg.enabled || !cfg.hasDeezerArl) return false;
    const rawId = track.sourceId || track.id;
    const cleaned = rawId.startsWith('deezer:') ? rawId.slice(7) : rawId;
    return /^\d+$/.test(cleaned);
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
      source: 'deezer-hifi',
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
      sourceProvider: res.sourceProvider ?? 'Deezer Hi-Fi',
      cacheMode: res.cacheMode,
      engine: res.engine ?? 'deezer-hifi',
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
