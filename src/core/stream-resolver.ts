import type { PluginRegistry } from './plugin-registry';
import type { StreamResolveOptions } from './providers';
import type { AudioQualityMode, ResolvedStream, Track } from './types';

const STORAGE_KEY = 'enal:stream-cache:v2';
const LEGACY_STORAGE_KEY = 'enal:stream-cache:v1';
const EXPIRY_SAFETY_MARGIN_MS = 5 * 60 * 1000; // Обновляем поток за 5 минут до истечения срока
const MAX_PERSISTED_ENTRIES = 150;

export interface StreamCacheStats {
  memoryEntries: number;
  persistedEntries: number;
  hits: number;
  misses: number;
}

export class StreamResolver {
  private readonly memoryCache = new Map<string, ResolvedStream>();
  private readonly videoIdHints = new Map<string, string>();
  private readonly inFlight = new Map<string, Promise<ResolvedStream>>();
  private qualityMode: AudioQualityMode = 'lossless';
  private hits = 0;
  private misses = 0;

  constructor(private readonly registry: PluginRegistry) {
    this.loadPersistedCache();
  }

  setQualityMode(mode: AudioQualityMode): void {
    this.qualityMode = mode;
  }

  getQualityMode(): AudioQualityMode {
    return this.qualityMode;
  }

  async resolve(track: Track, options?: StreamResolveOptions): Promise<ResolvedStream> {
    const forceRefresh = options?.forceRefresh ?? false;
    const hasExclusions = Boolean(options?.excludeVideoIds && options.excludeVideoIds.length > 0);
    const shouldBypassCache = forceRefresh || hasExclusions;

    if (!shouldBypassCache) {
      const cached = this.getValidCached(track.id);
      if (cached) {
        this.hits += 1;
        return { ...cached, fromCache: true };
      }
    }

    const existingPromise = this.inFlight.get(track.id);
    if (existingPromise && !shouldBypassCache) {
      return existingPromise;
    }

    const hintedVideoId = shouldBypassCache ? undefined : this.videoIdHints.get(track.id);
    this.misses += 1;

    const promise = this.resolveWithWaterfall(track, {
      ...options,
      preferredVideoId: options?.preferredVideoId ?? track.videoId ?? hintedVideoId
    }).finally(() => {
      if (this.inFlight.get(track.id) === promise) {
        this.inFlight.delete(track.id);
      }
    });

    if (!hasExclusions) {
      this.inFlight.set(track.id, promise);
    }
    return promise;
  }

  /**
   * Тихая фоновая предзагрузка следующего трека в кэш без прерывания текущего воспроизведения.
   */
  async prefetch(track: Track): Promise<void> {
    if (!track?.id) return;
    if (this.getValidCached(track.id)) return;
    try {
      await this.resolve(track);
    } catch {
      // Ошибки фонового prefetch игнорируем, чтобы не шуметь в UI
    }
  }

  invalidate(trackId: string): void {
    this.memoryCache.delete(trackId);
    this.persistCache();
  }

  clearCache(): void {
    this.memoryCache.clear();
    this.videoIdHints.clear();
    this.hits = 0;
    this.misses = 0;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Игнорируем ограничения storage
    }
  }

  getCacheStats(): StreamCacheStats {
    this.pruneExpired();
    let persistedEntries = 0;
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          persistedEntries = Object.keys(JSON.parse(raw) as Record<string, unknown>).length;
        }
      }
    } catch {
      persistedEntries = 0;
    }
    return {
      memoryEntries: this.memoryCache.size,
      persistedEntries,
      hits: this.hits,
      misses: this.misses
    };
  }

  private getValidCached(trackId: string): ResolvedStream | undefined {
    const entry = this.memoryCache.get(trackId);
    if (!entry) return undefined;
    if (Date.now() + EXPIRY_SAFETY_MARGIN_MS >= entry.expiresAt) {
      this.memoryCache.delete(trackId);
      this.persistCache();
      return undefined;
    }
    return entry;
  }

  private async resolveWithWaterfall(
    track: Track,
    options?: StreamResolveOptions
  ): Promise<ResolvedStream> {
    const effectiveQuality = options?.audioQuality ?? this.qualityMode;
    const isStandardMode = effectiveQuality === 'standard';
    const hasExcludedVideos = Boolean(options?.excludeVideoIds && options.excludeVideoIds.length > 0);

    const providers = this.registry
      .getAudioStreamProviders()
      .filter((provider) => {
        if ((isStandardMode || hasExcludedVideos) && provider.isHiFi) {
          return false;
        }
        return provider.canResolve(track);
      });

    if (providers.length === 0) {
      throw new Error('Нет активных аудиопровайдеров. Включите провайдер в разделе «Плагины».');
    }

    const errors: string[] = [];

    for (const provider of providers) {
      try {
        const resolved = await provider.resolveStream(track, {
          ...options,
          audioQuality: effectiveQuality
        });
        if (!resolved.streamUrl) {
          throw new Error(`Провайдер ${provider.manifest.name} вернул пустой URL потока`);
        }
        const enriched: ResolvedStream = {
          ...resolved,
          providerName: resolved.providerName ?? provider.manifest.name,
          sourceProvider: resolved.sourceProvider ?? resolved.matchLabel ?? provider.manifest.name,
          fromCache: false
        };
        this.memoryCache.set(track.id, enriched);
        if (enriched.sourceVideoId) {
          this.videoIdHints.set(track.id, enriched.sourceVideoId);
        }
        this.persistCache();
        return enriched;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push(`${provider.manifest.name}: ${message}`);
      }
    }

    throw new Error(`Не удалось найти аудиопоток для «${track.title}». ${errors.join(' | ')}`);
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, value] of this.memoryCache.entries()) {
      if (now + EXPIRY_SAFETY_MARGIN_MS >= value.expiresAt) {
        this.memoryCache.delete(key);
      }
    }
  }

  private loadPersistedCache(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      if (localStorage.getItem(LEGACY_STORAGE_KEY)) {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, ResolvedStream>;
      const now = Date.now();
      for (const [trackId, entry] of Object.entries(parsed)) {
        if (entry?.sourceVideoId) {
          this.videoIdHints.set(trackId, entry.sourceVideoId);
        }
        if (entry?.streamUrl && entry.expiresAt > now + EXPIRY_SAFETY_MARGIN_MS) {
          this.memoryCache.set(trackId, entry);
        }
      }
    } catch {
      // Повреждённый кэш игнорируем
    }
  }

  private persistCache(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      this.pruneExpired();
      const entries = Array.from(this.memoryCache.entries())
        .sort((a, b) => b[1].resolvedAt - a[1].resolvedAt)
        .slice(0, MAX_PERSISTED_ENTRIES);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Квота localStorage переполнена или недоступна
    }
  }
}
