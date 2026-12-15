import {
  ArtworkResolver,
  PluginRegistry,
  RecommendationEngine,
  StreamResolver,
  setPlatformBridge,
  type AudioQualityMode,
  type DspPlugin,
  type IntegrationPlugin
} from '@core';
import { DeezerMetadataProvider } from './deezer/DeezerMetadataProvider';
import { DeezerStreamProvider } from './deezer/DeezerStreamProvider';
import { createDesktopOrWebBridge } from './desktop-bridge';
import { CustomHiFiStreamProvider } from './hifi/CustomHiFiStreamProvider';
import { MusicBrainzEnricher } from './musicbrainz/MusicBrainzEnricher';
import { SoundCloudStreamProvider } from './soundcloud/SoundCloudStreamProvider';
import { YouTubeMusicStreamProvider } from './youtube-music/YouTubeMusicStreamProvider';

export interface HiFiRuntimeCapabilities {
  audioQuality: AudioQualityMode;
  enableDeezerHifi: boolean;
  hasDeezerArl: boolean;
  enableCustomHifi: boolean;
  hifiApiUrl: string;
}

export interface EnalRuntime {
  registry: PluginRegistry;
  streamResolver: StreamResolver;
  artworkResolver: ArtworkResolver;
  recommendations: RecommendationEngine;
  musicBrainz: MusicBrainzEnricher;
  updateHiFiRuntimeState: (next: Partial<HiFiRuntimeCapabilities>) => void;
}

const builtinWebAudioDsp: DspPlugin = {
  id: 'com.enal.dsp.webaudio',
  manifest: {
    id: 'com.enal.dsp.webaudio',
    name: 'Enal Hi-Fi DSP & EQ',
    version: '0.1.1',
    description:
      'Встроенный 3-полосный Web Audio процессор с режимами: Прямой тракт, Чёткий Hi-Fi, Бас и Вокал.',
    author: 'Enal Core',
    capabilities: ['dsp'],
    platforms: ['desktop', 'android', 'web'],
    priority: 80,
    builtin: true
  },
  parameters: [
    { key: 'low', label: 'Low Shelf (90 Hz)', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
    { key: 'mid', label: 'Peaking (1.5 kHz)', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
    { key: 'high', label: 'High Shelf (8 kHz)', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' }
  ]
};

const builtinArtworkAndMediaIntegration: IntegrationPlugin = {
  id: 'com.enal.integration.artwork-media',
  manifest: {
    id: 'com.enal.integration.artwork-media',
    name: 'iTunes 4K Art & MediaSession',
    version: '0.1.1',
    description:
      'Ленивый поиск обложек до 3K–4K через Apple iTunes Search API и интеграция с системным оверлеем Windows MediaSession.',
    author: 'Enal Core',
    capabilities: ['integration'],
    platforms: ['desktop', 'android'],
    priority: 60,
    builtin: true
  }
};

let singletonRuntime: EnalRuntime | null = null;
const runtimeHiFiState: HiFiRuntimeCapabilities = {
  audioQuality: 'lossless',
  enableDeezerHifi: true,
  hasDeezerArl: false,
  enableCustomHifi: true,
  hifiApiUrl: ''
};

export function getEnalRuntime(): EnalRuntime {
  if (singletonRuntime) return singletonRuntime;

  setPlatformBridge(createDesktopOrWebBridge());

  const registry = new PluginRegistry();
  registry.registerMetadataProvider(new DeezerMetadataProvider(), { enabled: true });
  registry.registerAudioStreamProvider(
    new DeezerStreamProvider(() => ({
      enabled: runtimeHiFiState.enableDeezerHifi,
      hasDeezerArl: runtimeHiFiState.hasDeezerArl
    })),
    { enabled: true }
  );
  registry.registerAudioStreamProvider(
    new CustomHiFiStreamProvider(() => ({
      enabled: runtimeHiFiState.enableCustomHifi,
      hifiApiUrl: runtimeHiFiState.hifiApiUrl
    })),
    { enabled: true }
  );
  registry.registerAudioStreamProvider(new YouTubeMusicStreamProvider(), { enabled: true });
  registry.registerAudioStreamProvider(new SoundCloudStreamProvider(), { enabled: true });
  registry.registerDspPlugin(builtinWebAudioDsp, { enabled: true });
  registry.registerIntegrationPlugin(builtinArtworkAndMediaIntegration, { enabled: true });

  const streamResolver = new StreamResolver(registry);
  streamResolver.setQualityMode(runtimeHiFiState.audioQuality);
  const artworkResolver = new ArtworkResolver();
  const recommendations = new RecommendationEngine();
  const musicBrainz = new MusicBrainzEnricher();

  singletonRuntime = {
    registry,
    streamResolver,
    artworkResolver,
    recommendations,
    musicBrainz,
    updateHiFiRuntimeState: (next) => {
      Object.assign(runtimeHiFiState, next);
      if (next.audioQuality) {
        streamResolver.setQualityMode(next.audioQuality);
      }
    }
  };
  return singletonRuntime;
}
