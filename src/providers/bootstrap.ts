import { PluginRegistry, StreamResolver, setPlatformBridge } from '@core';
import { DeezerMetadataProvider } from './deezer/DeezerMetadataProvider';
import { createDesktopOrWebBridge } from './desktop-bridge';
import { YouTubeMusicStreamProvider } from './youtube-music/YouTubeMusicStreamProvider';

export interface EnalRuntime {
  registry: PluginRegistry;
  streamResolver: StreamResolver;
}

let singletonRuntime: EnalRuntime | null = null;

export function getEnalRuntime(): EnalRuntime {
  if (singletonRuntime) return singletonRuntime;

  setPlatformBridge(createDesktopOrWebBridge());

  const registry = new PluginRegistry();
  registry.registerMetadataProvider(new DeezerMetadataProvider(), { enabled: true });
  registry.registerAudioStreamProvider(new YouTubeMusicStreamProvider(), { enabled: true });

  const streamResolver = new StreamResolver(registry);
  singletonRuntime = { registry, streamResolver };
  return singletonRuntime;
}
