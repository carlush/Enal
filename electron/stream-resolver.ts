/**
 * Основной Electron-резолвер аудиопотоков (YouTube Music Innertube 1-в-1 + Custom Hi-Fi API).
 * Работает без yt-dlp, без DRM-декрипта и с прямым сетевым трактом через electron.net.fetch.
 */
import { app } from 'electron';
import type {
  AppSettings,
  DiagnosticsReport,
  ServiceCheckResult,
  StreamResolveRequest,
  StreamResolveResponse
} from '../src/core/types';
import { customHiFiEngine } from './hifi-api-stream';
import { InnerTubeAudioPlayer } from './innertube-player';
import { electronFetch, formatNetworkError } from './net-fetch';
import { loadAppSettings } from './proxy-manager';
import type { StreamRegistrationPayload } from './stream-proxy';

export class ElectronStreamResolver {
  private readonly recentLogs: string[] = [];
  private readonly innertube = new InnerTubeAudioPlayer();
  private streamProxyRegistrar:
    | ((payload: StreamRegistrationPayload) => string)
    | null = null;

  setStreamProxyRegistrar(fn: (payload: StreamRegistrationPayload) => string): void {
    this.streamProxyRegistrar = fn;
  }

  private pushLog(line: string): void {
    const stamped = `[${new Date().toISOString().slice(11, 19)}] ${line}`;
    this.recentLogs.push(stamped);
    if (this.recentLogs.length > 60) {
      this.recentLogs.shift();
    }
  }

  private logEngineTiming(
    req: StreamResolveRequest,
    mode: '1:1' | 'search' | 'custom-hifi',
    searchMs: number,
    resolveMs: number,
    totalMs: number,
    sourceId: string
  ): void {
    const line = `[AudioEngine] ${req.artist} — ${req.title} | mode=${mode} | id=${sourceId} | search=${searchMs}ms | resolve=${resolveMs}ms | total=${totalMs}ms`;
    console.log(line);
    this.pushLog(line);
  }

  clearCaches(): void {
    this.innertube.clearMatchCache();
    this.pushLog('Кэш аудиопотоков и соответствий очищен');
  }

  async resolveStream(req: StreamResolveRequest): Promise<StreamResolveResponse> {
    const settings = loadAppSettings();
    const effectiveQuality = req.audioQuality ?? settings.audioQuality;
    const registrar = (payload: StreamRegistrationPayload) =>
      this.streamProxyRegistrar ? this.streamProxyRegistrar(payload) : payload.sourceUrl;

    if (req.source === 'custom-hifi') {
      const res = await customHiFiEngine.resolveStream({
        req,
        quality: effectiveQuality,
        registerStream: registrar
      });
      this.logEngineTiming(
        req,
        'custom-hifi',
        res.timings?.searchMs ?? 0,
        res.timings?.resolveMs ?? 0,
        res.timings?.totalMs ?? 0,
        res.sourceId
      );
      return res;
    }

    // 1-в-1 прямой резолв через Innertube по точному videoId (или поиск Innertube, если videoId отсутствует)
    const out = await this.innertube.resolveFastAudio({
      req,
      quality: effectiveQuality,
      registerStream: registrar,
      onLog: (line) => this.pushLog(line)
    });

    this.logEngineTiming(
      req,
      out.directMatch ? '1:1' : 'search',
      out.searchMs,
      out.resolveMs,
      out.totalMs,
      out.response.sourceId
    );
    return out.response;
  }

  async runDiagnostics(settings: AppSettings): Promise<DiagnosticsReport> {
    const checkYtmCatalog = async (): Promise<ServiceCheckResult> => {
      const t0 = Date.now();
      try {
        const res = await electronFetch('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Origin: 'https://music.youtube.com',
            Referer: 'https://music.youtube.com/'
          },
          body: JSON.stringify({
            context: {
              client: {
                clientName: 'WEB_REMIX',
                clientVersion: '1.20241218.01.00',
                hl: 'en',
                gl: 'US'
              }
            },
            browseId: 'FEmusic_explore'
          })
        });
        await res.body?.cancel().catch(() => undefined);
        return {
          ok: res.ok,
          latencyMs: Date.now() - t0,
          statusText: res.ok ? 'YouTube Music каталог доступен' : `HTTP ${res.status}`
        };
      } catch (err) {
        return {
          ok: false,
          latencyMs: Date.now() - t0,
          statusText: 'Ошибка подключения к каталогу YTM',
          detail: formatNetworkError(err)
        };
      }
    };

    const checkYtmStream = async (): Promise<ServiceCheckResult> => {
      const t0 = Date.now();
      try {
        const out = await this.innertube.resolveFastAudio({
          req: {
            trackId: 'diag',
            videoId: 'NxxjLD2pmlk',
            title: 'Feel Good Inc.',
            artist: 'Gorillaz',
            album: 'Demon Days',
            durationSec: 223,
            source: 'youtube',
            forceRefresh: true
          },
          quality: settings.audioQuality,
          registerStream: (payload) =>
            this.streamProxyRegistrar ? this.streamProxyRegistrar(payload) : payload.sourceUrl
        });
        return {
          ok: true,
          latencyMs: Date.now() - t0,
          statusText: 'Innertube 1:1 аудиопоток доступен',
          detail: `${out.response.codecLabel} · ${out.response.bitrateKbps ?? '?'} kbps`
        };
      } catch (err) {
        return {
          ok: false,
          latencyMs: Date.now() - t0,
          statusText: 'Innertube аудиопоток ограничен',
          detail: formatNetworkError(err)
        };
      }
    };

    const customHifiPromise =
      settings.enableCustomHifi && settings.hifiApiUrl
        ? customHiFiEngine.testConnection()
        : Promise.resolve(undefined);

    const [ytmCatalog, ytmStream, customHifi] = await Promise.all([
      checkYtmCatalog(),
      checkYtmStream(),
      customHifiPromise
    ]);

    return {
      checkedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      proxyMode: settings.proxy.mode,
      ytmCatalog,
      ytmStream,
      ...(customHifi ? { customHifi } : {}),
      logs: [...this.recentLogs]
    };
  }
}
