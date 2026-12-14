import type {
  AudioStreamProvider,
  DspPlugin,
  IntegrationPlugin,
  MetadataProvider,
  PluginCapability,
  PluginManifest
} from './providers';

export type PluginStatus = 'active' | 'disabled' | 'error';

export type RegisteredPluginKind = 'metadata' | 'audio-stream' | 'dsp' | 'integration';

export interface RegisteredPlugin {
  kind: RegisteredPluginKind;
  manifest: PluginManifest;
  enabled: boolean;
  status: PluginStatus;
  errorMessage?: string;
  registeredAt: number;
  instance: MetadataProvider | AudioStreamProvider | DspPlugin | IntegrationPlugin;
}

export class PluginRegistry {
  private readonly plugins = new Map<string, RegisteredPlugin>();
  private readonly listeners = new Set<() => void>();

  registerMetadataProvider(provider: MetadataProvider, options?: { enabled?: boolean }): void {
    this.register('metadata', provider.manifest, provider, options?.enabled ?? true);
  }

  registerAudioStreamProvider(provider: AudioStreamProvider, options?: { enabled?: boolean }): void {
    this.register('audio-stream', provider.manifest, provider, options?.enabled ?? true);
  }

  registerDspPlugin(plugin: DspPlugin, options?: { enabled?: boolean }): void {
    this.register('dsp', plugin.manifest, plugin, options?.enabled ?? true);
  }

  registerIntegrationPlugin(plugin: IntegrationPlugin, options?: { enabled?: boolean }): void {
    this.register('integration', plugin.manifest, plugin, options?.enabled ?? true);
  }

  private register(
    kind: RegisteredPluginKind,
    manifest: PluginManifest,
    instance: MetadataProvider | AudioStreamProvider | DspPlugin | IntegrationPlugin,
    enabled: boolean
  ): void {
    this.plugins.set(manifest.id, {
      kind,
      manifest,
      enabled,
      status: enabled ? 'active' : 'disabled',
      registeredAt: Date.now(),
      instance
    });
    this.emit();
  }

  setEnabled(pluginId: string, enabled: boolean): void {
    const entry = this.plugins.get(pluginId);
    if (!entry) return;
    entry.enabled = enabled;
    entry.status = enabled ? 'active' : 'disabled';
    if (enabled) {
      entry.errorMessage = undefined;
    }
    this.emit();
  }

  markError(pluginId: string, errorMessage: string): void {
    const entry = this.plugins.get(pluginId);
    if (!entry) return;
    entry.status = 'error';
    entry.errorMessage = errorMessage;
    this.emit();
  }

  getAllPlugins(): RegisteredPlugin[] {
    return Array.from(this.plugins.values()).sort(
      (a, b) => (b.manifest.priority ?? 0) - (a.manifest.priority ?? 0)
    );
  }

  getByCapability(capability: PluginCapability): RegisteredPlugin[] {
    return this.getAllPlugins().filter(
      (entry) => entry.enabled && entry.manifest.capabilities.includes(capability)
    );
  }

  getMetadataProviders(): MetadataProvider[] {
    return this.getAllPlugins()
      .filter((entry): entry is RegisteredPlugin & { instance: MetadataProvider } => {
        return entry.kind === 'metadata' && entry.enabled;
      })
      .map((entry) => entry.instance);
  }

  getPrimaryMetadataProvider(): MetadataProvider | undefined {
    return this.getMetadataProviders()[0];
  }

  getAudioStreamProviders(): AudioStreamProvider[] {
    return this.getAllPlugins()
      .filter((entry): entry is RegisteredPlugin & { instance: AudioStreamProvider } => {
        return entry.kind === 'audio-stream' && entry.enabled;
      })
      .map((entry) => entry.instance)
      .sort((a, b) => b.priority - a.priority);
  }

  getDspPlugins(): DspPlugin[] {
    return this.getAllPlugins()
      .filter((entry): entry is RegisteredPlugin & { instance: DspPlugin } => {
        return entry.kind === 'dsp' && entry.enabled;
      })
      .map((entry) => entry.instance);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
