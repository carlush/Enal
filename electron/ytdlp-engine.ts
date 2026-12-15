import { app } from 'electron';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AppSettings,
  DiagnosticsReport,
  EngineStatus,
  ServiceCheckResult,
  YtDlpResolveRequest,
  YtDlpResolveResponse
} from '../src/core/types';
import { deezerHiFiEngine } from './deezer-stream';
import { customHiFiEngine } from './hifi-api-stream';
import { electronFetch, formatNetworkError } from './net-fetch';
import {
  InnerTubeAudioPlayer,
  normalizeText,
  rankCandidates as rankStudioCandidates,
  stripParentheticals,
  tokenOverlap,
  type YtmSongCandidate
} from './innertube-player';
import { loadAppSettings, resolveProxyForYtDlp } from './proxy-manager';

const execFileAsync = promisify(execFile);

const YTDLP_RELEASE_URL =
  process.platform === 'win32'
    ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
    : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';

const AUDIO_CACHE_LIMIT_BYTES = 500 * 1024 * 1024; // 500 MB LRU limit
const AUDIO_CACHE_TARGET_BYTES = 430 * 1024 * 1024;

interface YtDlpFormatEntry {
  id: string;
  title?: string;
  url?: string;
  webpage_url?: string;
  duration?: number;
  channel?: string;
  uploader?: string;
  ext?: string;
  acodec?: string;
  vcodec?: string;
  abr?: number;
  tbr?: number;
  asr?: number;
  protocol?: string;
  http_headers?: Record<string, string>;
}

interface YtDlpPlaylistJson {
  entries?: YtDlpFormatEntry[];
}

export interface StreamRegistrationPayload {
  trackKey: string;
  sourceUrl: string;
  webpageUrl: string;
  httpHeaders: Record<string, string>;
  mimeType: string;
  ext: string;
  formatSelector: string;
  isHls: boolean;
  cachedFilePath?: string;
  deezerBlowfishKey?: Uint8Array;
  knownContentLength?: number;
}

type StatusListener = (status: EngineStatus) => void;

export class YtDlpEngine {
  private binaryPath: string | null = null;
  private cachedVersion: string | undefined;
  private downloading = false;
  private downloadStatusText: string | undefined;
  private ensurePromise: Promise<string> | null = null;
  private readonly listeners = new Set<StatusListener>();
  private readonly inFlightDownloads = new Map<string, Promise<string>>();
  private readonly recentLogs: string[] = [];
  private readonly innertube = new InnerTubeAudioPlayer();
  private streamProxyRegistrar:
    | ((payload: StreamRegistrationPayload) => string)
    | null = null;

  setStreamProxyRegistrar(fn: (payload: StreamRegistrationPayload) => string): void {
    this.streamProxyRegistrar = fn;
  }

  onStatus(listener: StatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private pushLog(line: string): void {
    const stamped = `[${new Date().toISOString().slice(11, 19)}] ${line}`;
    this.recentLogs.push(stamped);
    if (this.recentLogs.length > 60) {
      this.recentLogs.shift();
    }
  }

  private emitStatus(): void {
    const status = this.getStatusSync();
    for (const listener of this.listeners) {
      listener(status);
    }
  }

  getManagedBinPath(): string {
    const exeName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
    return path.join(app.getPath('userData'), 'bin', exeName);
  }

  getAudioCacheDir(): string {
    return path.join(app.getPath('userData'), 'audio-cache');
  }

  getCacheStats(): { cacheSizeBytes: number; cacheFilesCount: number } {
    const dir = this.getAudioCacheDir();
    if (!fs.existsSync(dir)) return { cacheSizeBytes: 0, cacheFilesCount: 0 };
    let total = 0;
    let count = 0;
    try {
      for (const name of fs.readdirSync(dir)) {
        if (name.endsWith('.part') || name.endsWith('.tmp')) continue;
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isFile()) {
          total += st.size;
          count += 1;
        }
      }
    } catch {
      // Ignore fs races
    }
    return { cacheSizeBytes: total, cacheFilesCount: count };
  }

  getStatusSync(): EngineStatus {
    const existing = this.findExistingBinarySync();
    const { cacheSizeBytes, cacheFilesCount } = this.getCacheStats();
    return {
      installed: Boolean(existing),
      downloading: this.downloading,
      statusText: this.downloadStatusText,
      path: existing ?? undefined,
      version: this.cachedVersion,
      cacheSizeBytes,
      cacheFilesCount
    };
  }

  async getStatus(): Promise<EngineStatus> {
    const existing = await this.findExistingBinary();
    if (existing && !this.cachedVersion) {
      try {
        const { stdout } = await execFileAsync(existing, ['--version'], {
          windowsHide: true,
          timeout: 6000
        });
        this.cachedVersion = stdout.trim();
      } catch {
        // Ignore version probe errors
      }
    }
    const { cacheSizeBytes, cacheFilesCount } = this.getCacheStats();
    return {
      installed: Boolean(existing),
      downloading: this.downloading,
      statusText: this.downloadStatusText,
      path: existing ?? undefined,
      version: this.cachedVersion,
      cacheSizeBytes,
      cacheFilesCount
    };
  }

  private findExistingBinarySync(): string | null {
    if (this.binaryPath && fs.existsSync(this.binaryPath)) {
      return this.binaryPath;
    }
    const managed = this.getManagedBinPath();
    if (fs.existsSync(managed)) {
      this.binaryPath = managed;
      return managed;
    }
    return null;
  }

  private async findExistingBinary(): Promise<string | null> {
    const syncHit = this.findExistingBinarySync();
    if (syncHit) return syncHit;

    // Проверяем системный PATH
    try {
      const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
      const target = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
      const { stdout } = await execFileAsync(cmd, [target], { windowsHide: true, timeout: 4000 });
      const first = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && fs.existsSync(l));
      if (first) {
        this.binaryPath = first;
        return first;
      }
    } catch {
      // Not on PATH
    }
    return null;
  }

  async ensureBinary(): Promise<string> {
    const existing = await this.findExistingBinary();
    if (existing) return existing;

    if (this.ensurePromise) return this.ensurePromise;

    this.ensurePromise = this.downloadOfficialBinary().finally(() => {
      this.ensurePromise = null;
    });
    return this.ensurePromise;
  }

  async updateBinary(): Promise<EngineStatus> {
    await this.downloadOfficialBinary();
    return this.getStatus();
  }

  private async downloadOfficialBinary(): Promise<string> {
    const destPath = this.getManagedBinPath();
    const tmpPath = `${destPath}.tmp`;

    this.downloading = true;
    this.downloadStatusText = 'Подготовка аудиодвижка...';
    this.emitStatus();
    this.pushLog(`Скачивание yt-dlp из ${YTDLP_RELEASE_URL}`);

    try {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });

      const res = await electronFetch(YTDLP_RELEASE_URL, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Enal/0.1.1 (Desktop)' }
      });

      if (!res.ok) {
        throw new Error(`GitHub Releases вернул HTTP ${res.status} при скачивании yt-dlp`);
      }

      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1_000_000) {
        throw new Error(`Скачан повреждённый файл yt-dlp (${buf.length} байт)`);
      }

      fs.writeFileSync(tmpPath, buf);
      if (process.platform !== 'win32') {
        fs.chmodSync(tmpPath, 0o755);
      }
      fs.renameSync(tmpPath, destPath);
      this.binaryPath = destPath;

      try {
        const { stdout } = await execFileAsync(destPath, ['--version'], {
          windowsHide: true,
          timeout: 6000
        });
        this.cachedVersion = stdout.trim();
      } catch {
        this.cachedVersion = undefined;
      }

      this.pushLog(`yt-dlp готов: ${destPath} (${this.cachedVersion ?? 'unknown'})`);
      return destPath;
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup errors
      }
      const msg = formatNetworkError(err);
      this.pushLog(`Ошибка скачивания yt-dlp: ${msg}`);
      throw new Error(`Не удалось подготовить аудиодвижок yt-dlp: ${msg}`);
    } finally {
      this.downloading = false;
      this.downloadStatusText = undefined;
      this.emitStatus();
    }
  }

  private async buildCommonArgs(settings: AppSettings, targetUrl: string): Promise<string[]> {
    const args: string[] = ['--no-warnings', '--no-check-certificates'];
    const proxy = await resolveProxyForYtDlp(settings, targetUrl);
    if (proxy !== null) {
      args.push('--proxy', proxy);
    }
    if (settings.browserCookies !== 'off' && targetUrl.includes('youtube')) {
      args.push('--cookies-from-browser', settings.browserCookies);
    }
    return args;
  }

  private getFormatSelector(_quality: AppSettings['audioQuality']): string {
    return 'bestaudio[acodec^=opus]/bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio';
  }

  private async runYtDlpJson<T>(
    args: string[],
    timeoutMs = 30000
  ): Promise<T> {
    const bin = await this.ensureBinary();
    try {
      const { stdout } = await execFileAsync(bin, args, {
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: 25 * 1024 * 1024
      });
      return JSON.parse(stdout) as T;
    } catch (err) {
      const execErr = err as Error & { stderr?: string; stdout?: string; killed?: boolean };
      const stderr = execErr.stderr?.trim();
      if (execErr.killed) {
        throw new Error('Превышен таймаут ожидания yt-dlp');
      }
      if (stderr) {
        const cleanLines = stderr
          .split(/\r?\n/)
          .map((l) => l.replace(/^ERROR:\s*/i, '').trim())
          .filter(Boolean);
        throw new Error(cleanLines[cleanLines.length - 1] ?? stderr);
      }
      throw new Error(formatNetworkError(err));
    }
  }

  private getDiskCachePathForTrack(trackKey: string, ext: string): string {
    const hash = crypto.createHash('sha1').update(trackKey).digest('hex').slice(0, 24);
    const cleanExt = ext.replace(/[^a-z0-9]/gi, '') || 'webm';
    return path.join(this.getAudioCacheDir(), `${hash}.${cleanExt}`);
  }

  private findExistingCachedTrackFile(trackKey: string): string | null {
    const dir = this.getAudioCacheDir();
    if (!fs.existsSync(dir)) return null;
    const prefix = crypto.createHash('sha1').update(trackKey).digest('hex').slice(0, 24);
    for (const ext of ['opus', 'webm', 'm4a', 'mp3', 'ogg', 'aac']) {
      const candidate = path.join(dir, `${prefix}.${ext}`);
      if (fs.existsSync(candidate)) {
        try {
          const st = fs.statSync(candidate);
          if (st.size > 16384) {
            const now = new Date();
            fs.utimesSync(candidate, now, now);
            return candidate;
          }
        } catch {
          // Ignore stat error
        }
      }
    }
    return null;
  }

  async downloadAudioToCache(params: {
    trackKey: string;
    webpageUrl: string;
    formatSelector: string;
    ext: string;
  }): Promise<string> {
    const existing = this.findExistingCachedTrackFile(params.trackKey);
    if (existing) return existing;

    const pending = this.inFlightDownloads.get(params.trackKey);
    if (pending) return pending;

    const task = this.performDiskDownload(params).finally(() => {
      if (this.inFlightDownloads.get(params.trackKey) === task) {
        this.inFlightDownloads.delete(params.trackKey);
      }
    });

    this.inFlightDownloads.set(params.trackKey, task);
    return task;
  }

  private async performDiskDownload(params: {
    trackKey: string;
    webpageUrl: string;
    formatSelector: string;
    ext: string;
  }): Promise<string> {
    const bin = await this.ensureBinary();
    const settings = loadAppSettings();
    const cacheDir = this.getAudioCacheDir();
    fs.mkdirSync(cacheDir, { recursive: true });

    const hash = crypto.createHash('sha1').update(params.trackKey).digest('hex').slice(0, 24);
    const tmpTemplate = path.join(cacheDir, `${hash}.tmp.%(ext)s`);
    const commonArgs = await this.buildCommonArgs(settings, params.webpageUrl);

    this.pushLog(`Загрузка чистого аудио в кэш: ${params.webpageUrl}`);

    await execFileAsync(
      bin,
      [
        ...commonArgs,
        '--no-playlist',
        '-f',
        params.formatSelector,
        '-o',
        tmpTemplate,
        params.webpageUrl
      ],
      {
        windowsHide: true,
        timeout: 120000,
        maxBuffer: 10 * 1024 * 1024
      }
    );

    const downloadedName = fs
      .readdirSync(cacheDir)
      .find((name) => name.startsWith(`${hash}.tmp.`) && !name.endsWith('.part'));

    if (!downloadedName) {
      throw new Error('yt-dlp не создал аудиофайл в дисковом кэше');
    }

    const actualExt = downloadedName.split('.').pop() || params.ext || 'webm';
    const finalPath = this.getDiskCachePathForTrack(params.trackKey, actualExt);
    fs.renameSync(path.join(cacheDir, downloadedName), finalPath);

    this.enforceLruCacheLimit();
    return finalPath;
  }

  private enforceLruCacheLimit(): void {
    const dir = this.getAudioCacheDir();
    if (!fs.existsSync(dir)) return;

    const files = fs
      .readdirSync(dir)
      .filter((name) => !name.endsWith('.part') && !name.includes('.tmp.'))
      .map((name) => {
        const fullPath = path.join(dir, name);
        const stat = fs.statSync(fullPath);
        return { fullPath, size: stat.size, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => a.mtimeMs - b.mtimeMs);

    let totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    if (totalBytes <= AUDIO_CACHE_LIMIT_BYTES) return;

    for (const file of files) {
      if (totalBytes <= AUDIO_CACHE_TARGET_BYTES) break;
      try {
        fs.unlinkSync(file.fullPath);
        totalBytes -= file.size;
      } catch {
        // Ignore deletion race
      }
    }
  }

  clearDiskCache(): EngineStatus {
    const dir = this.getAudioCacheDir();
    if (fs.existsSync(dir)) {
      for (const name of fs.readdirSync(dir)) {
        try {
          fs.unlinkSync(path.join(dir, name));
        } catch {
          // Ignore locked file
        }
      }
    }
    this.pushLog('Дисковый кэш аудио очищен');
    return this.getStatusSync();
  }

  private logEngineTiming(
    req: YtDlpResolveRequest,
    engine: 'innertube' | 'yt-dlp' | 'cache' | 'soundcloud',
    searchMs: number,
    resolveMs: number,
    totalMs: number,
    matchedDurationSec?: number
  ): void {
    const durDiff =
      req.durationSec > 0 && matchedDurationSec && matchedDurationSec > 0
        ? Math.abs(Math.round(req.durationSec - matchedDurationSec))
        : 0;
    const line = `[AudioEngine] ${req.artist} — ${req.title} | engine=${engine} | search=${searchMs}ms | resolve=${resolveMs}ms | total=${totalMs}ms | durDiff=${durDiff}s`;
    console.log(line);
    this.pushLog(line);
  }

  private tryServeDiskCache(
    req: YtDlpResolveRequest,
    formatSelector: string,
    startedAtMs: number
  ): YtDlpResolveResponse | null {
    if (!this.streamProxyRegistrar) return null;

    const cachedMatch =
      req.source === 'youtube' ? this.innertube.getCachedMatch(req.trackId) : undefined;
    const candidateKeys =
      cachedMatch && !(req.excludeVideoIds ?? []).includes(cachedMatch.videoId)
        ? [`${req.source}:${req.trackId}:${cachedMatch.videoId}`, `${req.source}:${req.trackId}`]
        : [`${req.source}:${req.trackId}`];

    for (const trackKey of candidateKeys) {
      const cachedFile = this.findExistingCachedTrackFile(trackKey);
      if (!cachedFile) continue;

      const ext = path.extname(cachedFile).slice(1) || 'webm';
      const mime = extToMime(ext);
      const proxyUrl = this.streamProxyRegistrar({
        trackKey,
        sourceUrl: '',
        webpageUrl: '',
        httpHeaders: {},
        mimeType: mime,
        ext,
        formatSelector,
        isHls: false,
        cachedFilePath: cachedFile
      });
      const elapsedMs = Date.now() - startedAtMs;
      const matchedDurationSec = cachedMatch?.durationSec || req.durationSec;
      this.logEngineTiming(req, 'cache', 0, elapsedMs, elapsedMs, matchedDurationSec);

      return {
        streamUrl: proxyUrl,
        mimeType: mime,
        isHls: false,
        codec: ext === 'm4a' ? 'mp4a.40.2' : 'opus',
        codecLabel: ext === 'm4a' ? 'AAC' : ext === 'mp3' ? 'MP3' : 'OPUS',
        bitrateKbps: ext === 'm4a' ? 128 : 160,
        sampleRateHz: ext === 'm4a' ? 44100 : 48000,
        cacheMode: 'disk-cache',
        engine: 'cache',
        sourceId: cachedMatch?.videoId ?? req.trackId,
        matchedTitle: cachedMatch?.title ?? req.title,
        matchedArtist: cachedMatch?.channel ?? req.artist,
        matchedDurationSec,
        matchScore: 100,
        matchLabel: req.source === 'youtube' ? 'YouTube Music' : 'SoundCloud',
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        timings: {
          searchMs: 0,
          resolveMs: elapsedMs,
          totalMs: elapsedMs
        }
      };
    }

    return null;
  }

  async resolveStream(req: YtDlpResolveRequest): Promise<YtDlpResolveResponse> {
    const startedAtMs = Date.now();
    const settings = loadAppSettings();
    const effectiveQuality = req.audioQuality ?? settings.audioQuality;
    const formatSelector = this.getFormatSelector(effectiveQuality);
    const hasExclusions = Boolean(req.excludeVideoIds && req.excludeVideoIds.length > 0);
    const registrar = (payload: StreamRegistrationPayload) =>
      this.streamProxyRegistrar ? this.streamProxyRegistrar(payload) : payload.sourceUrl;

    if (req.source === 'deezer-hifi') {
      const res = await deezerHiFiEngine.resolveStream({
        req,
        quality: effectiveQuality,
        registerStream: registrar
      });
      this.pushLog(
        `Deezer Hi-Fi OK: ${res.codecLabel} ${res.bitrateKbps ?? ''} kbps (${res.timings?.totalMs ?? 0}ms)`
      );
      return res;
    }

    if (req.source === 'custom-hifi') {
      const res = await customHiFiEngine.resolveStream({
        req,
        quality: effectiveQuality,
        registerStream: registrar
      });
      this.pushLog(
        `Custom Hi-Fi OK: ${res.codecLabel} ${res.bitrateKbps ?? ''} kbps (${res.timings?.totalMs ?? 0}ms)`
      );
      return res;
    }

    // 0. Проверяем дисковый кэш (мгновенный возврат, если не запрошено принудительное обновление или смена версии)
    if (!req.forceRefresh && !hasExclusions) {
      const diskHit = this.tryServeDiskCache(req, formatSelector, startedAtMs);
      if (diskHit) return diskHit;
    }

    if (req.source === 'youtube') {
      return this.resolveYouTubePipeline(req, settings, formatSelector, startedAtMs);
    }
    return this.resolveFromSoundCloud(req, settings, formatSelector);
  }

  private async resolveYouTubePipeline(
    req: YtDlpResolveRequest,
    settings: AppSettings,
    formatSelector: string,
    startedAtMs = Date.now()
  ): Promise<YtDlpResolveResponse> {
    // 1. Основной быстрый путь: прямой 2-этапный InnerTube (/search WEB_REMIX Songs + /player + Range check)
    try {
      const out = await this.innertube.resolveFastAudio({
        req,
        quality: settings.audioQuality,
        formatSelector,
        registerStream: (payload) =>
          this.streamProxyRegistrar ? this.streamProxyRegistrar(payload) : payload.sourceUrl,
        onLog: (line) => this.pushLog(line)
      });

      this.logEngineTiming(
        req,
        'innertube',
        out.searchMs,
        out.resolveMs,
        out.totalMs,
        out.response.matchedDurationSec
      );
      return out.response;
    } catch (innerErr) {
      const reason = formatNetworkError(innerErr);
      this.pushLog(`InnerTube фолбэк → yt-dlp (${req.artist} — ${req.title}): ${reason}`);
    }

    // 2. Резервный фолбэк на yt-dlp.exe для ОДНОГО студийного videoId (без медленного ytsearch5 full-dump)
    try {
      return await this.resolveSingleIdWithYtDlp(req, settings, formatSelector, startedAtMs);
    } catch (ytdlpErr) {
      // 3. Последний локальный резерв — дисковый кэш (если файл уже скачан), затем внешний фолбэк SoundCloud в StreamResolver
      if (!(req.excludeVideoIds && req.excludeVideoIds.length > 0)) {
        const diskFallback = this.tryServeDiskCache(req, formatSelector, startedAtMs);
        if (diskFallback) return diskFallback;
      }
      throw ytdlpErr;
    }
  }

  private async findFallbackCandidateWithYtDlp(
    req: YtDlpResolveRequest,
    settings: AppSettings,
    excludeSet: Set<string>
  ): Promise<{ candidate: YtmSongCandidate; score: number }> {
    const cleanArtist = stripParentheticals(req.artist);
    const cleanTitle = stripParentheticals(req.title);
    const query = `ytsearch5:${cleanArtist} - ${cleanTitle} Topic`;
    const commonArgs = await this.buildCommonArgs(settings, 'https://www.youtube.com');

    const searchJson = await this.runYtDlpJson<YtDlpPlaylistJson>(
      [...commonArgs, '--flat-playlist', '--dump-single-json', query],
      20000
    );

    const candidates: YtmSongCandidate[] = (searchJson.entries ?? [])
      .filter((e) => Boolean(e.id))
      .map((e) => {
        const channel = e.channel ?? e.uploader ?? '';
        return {
          id: e.id,
          title: e.title ?? '',
          artist: channel,
          channel,
          durationSec: Math.round(e.duration ?? 0),
          isTopic: channel.toLowerCase().includes('topic'),
          isYtmSong: false
        };
      });

    const ranked = rankStudioCandidates(candidates, req, excludeSet);
    if (ranked.length === 0 || ranked[0].score <= -500) {
      throw new Error(`В YouTube не найдена студийная версия для «${req.artist} — ${req.title}»`);
    }

    const chosen = ranked[0];
    if (req.trackId && req.trackId !== 'diag') {
      this.innertube.saveMatch(req.trackId, chosen.candidate, chosen.score);
    }
    return chosen;
  }

  private async resolveSingleIdWithYtDlp(
    req: YtDlpResolveRequest,
    settings: AppSettings,
    formatSelector: string,
    startedAtMs: number
  ): Promise<YtDlpResolveResponse> {
    const excludeSet = new Set(req.excludeVideoIds ?? []);
    let candidate: YtmSongCandidate;
    let score: number;
    let searchMs = 0;

    // Сначала берём 1 лучший videoId из InnerTube /search или track-matches.json
    const searchStart = Date.now();
    try {
      const stage1 = await this.innertube.resolveStudioCandidate(req, excludeSet);
      candidate = stage1.candidate;
      score = stage1.score;
      searchMs = stage1.searchMs;
    } catch {
      // Если InnerTube /search не ответил — быстрый --flat-playlist поиск с выбором 1 ID в JS
      const fallback = await this.findFallbackCandidateWithYtDlp(req, settings, excludeSet);
      candidate = fallback.candidate;
      score = fallback.score;
      searchMs = Date.now() - searchStart;
    }

    const resolveStart = Date.now();
    const commonArgs = await this.buildCommonArgs(settings, 'https://music.youtube.com');
    const watchUrl = `https://music.youtube.com/watch?v=${candidate.id}`;

    const info = await this.runYtDlpJson<YtDlpFormatEntry>(
      [
        ...commonArgs,
        '--no-playlist',
        '--skip-download',
        '--no-warnings',
        '--dump-single-json',
        '-f',
        formatSelector,
        watchUrl
      ],
      30000
    );

    if (!info.url) {
      throw new Error('yt-dlp вернул пустой URL аудио');
    }
    if (info.vcodec && info.vcodec !== 'none') {
      throw new Error(`Пропущен видеопоток (${info.vcodec})`);
    }

    const ext = info.ext || 'webm';
    const mimeType = extToMime(ext, info.acodec);
    const codecLabel = normalizeCodecLabel(info.acodec, ext);
    const bitrateKbps = info.abr ? Math.round(info.abr) : info.tbr ? Math.round(info.tbr) : 128;
    const sampleRateHz = info.asr ?? (codecLabel === 'OPUS' ? 48000 : 44100);
    const isHls = Boolean(info.protocol?.includes('m3u8'));

    const trackKey = `youtube:${req.trackId}:${candidate.id}`;
    const streamUrl =
      !isHls && this.streamProxyRegistrar
        ? this.streamProxyRegistrar({
            trackKey,
            sourceUrl: info.url,
            webpageUrl: info.webpage_url ?? watchUrl,
            httpHeaders: info.http_headers ?? {},
            mimeType,
            ext,
            formatSelector,
            isHls: false
          })
        : info.url;

    const resolveMs = Date.now() - resolveStart;
    const totalMs = Date.now() - startedAtMs;
    const matchedDurationSec = Math.round(info.duration ?? candidate.durationSec ?? req.durationSec);

    this.logEngineTiming(req, 'yt-dlp', searchMs, resolveMs, totalMs, matchedDurationSec);

    return {
      streamUrl,
      mimeType,
      isHls,
      codec: info.acodec ?? ext,
      codecLabel,
      bitrateKbps,
      sampleRateHz,
      cacheMode: 'stream',
      engine: 'yt-dlp',
      sourceId: candidate.id,
      matchedTitle: candidate.title || info.title || req.title,
      matchedArtist: candidate.artist || info.channel || info.uploader || req.artist,
      matchedDurationSec,
      matchScore: score,
      matchLabel: 'YouTube Music',
      expiresAt: parseExpireTimestampMs(info.url),
      timings: {
        searchMs,
        resolveMs,
        totalMs
      }
    };
  }

  private async resolveFromSoundCloud(
    req: YtDlpResolveRequest,
    settings: AppSettings,
    formatSelector: string
  ): Promise<YtDlpResolveResponse> {
    const startedAtMs = Date.now();
    const cleanArtist = stripParentheticals(req.artist);
    const cleanTitle = stripParentheticals(req.title);
    const query = `scsearch3:${cleanArtist} - ${cleanTitle}`;
    const commonArgs = await this.buildCommonArgs(settings, 'https://soundcloud.com');

    this.pushLog(`SoundCloud фолбэк-поиск: "${cleanArtist} - ${cleanTitle}"`);

    const searchJson = await this.runYtDlpJson<YtDlpPlaylistJson>(
      [...commonArgs, '--dump-single-json', '-f', formatSelector, query],
      35000
    );

    const candidates = (searchJson.entries ?? []).filter((entry) => {
      if (!entry.id || !entry.url) return false;
      const dur = entry.duration ?? 0;
      if (req.durationSec > 45 && dur > 0 && dur <= 35) {
        return false; // Отбрасываем 30-секундные SNIP-превью
      }
      return true;
    });

    if (candidates.length === 0) {
      throw new Error(`В SoundCloud не найдено полных совпадений для «${req.artist} — ${req.title}»`);
    }

    const ranked = candidates
      .map((entry) => ({ entry, score: scoreCandidate(entry, req, 'soundcloud') }))
      .sort((a, b) => b.score - a.score);

    const chosen = ranked[0];
    if (chosen.score < 15) {
      throw new Error(`В SoundCloud нет релевантного совпадения для «${req.artist} — ${req.title}»`);
    }

    const entry = chosen.entry;
    const isHls = Boolean(entry.protocol?.includes('m3u8') || entry.url!.includes('.m3u8'));
    const ext = entry.ext || 'mp3';
    const mimeType = isHls ? 'application/vnd.apple.mpegurl' : extToMime(ext, entry.acodec);
    const codecLabel = normalizeCodecLabel(entry.acodec, ext);
    const bitrateKbps = entry.abr ? Math.round(entry.abr) : entry.tbr ? Math.round(entry.tbr) : 128;
    const sampleRateHz = entry.asr ?? 44100;

    const trackKey = `soundcloud:${req.trackId}`;
    const streamUrl =
      !isHls && this.streamProxyRegistrar
        ? this.streamProxyRegistrar({
            trackKey,
            sourceUrl: entry.url!,
            webpageUrl: entry.webpage_url ?? `https://soundcloud.com/tracks/${entry.id}`,
            httpHeaders: entry.http_headers ?? {},
            mimeType,
            ext,
            formatSelector,
            isHls: false
          })
        : entry.url!;

    const totalMs = Date.now() - startedAtMs;
    const matchedDurationSec = Math.round(entry.duration ?? req.durationSec);
    this.logEngineTiming(req, 'soundcloud', totalMs, 0, totalMs, matchedDurationSec);

    return {
      streamUrl,
      mimeType,
      isHls,
      codec: entry.acodec ?? ext,
      codecLabel,
      bitrateKbps,
      sampleRateHz,
      cacheMode: 'stream',
      engine: 'soundcloud',
      sourceId: String(entry.id),
      matchedTitle: entry.title ?? req.title,
      matchedArtist: entry.uploader ?? entry.channel ?? req.artist,
      matchedDurationSec,
      matchScore: chosen.score,
      matchLabel: isHls ? 'SoundCloud · HLS' : 'SoundCloud',
      expiresAt: Date.now() + 2 * 60 * 60 * 1000,
      timings: {
        searchMs: totalMs,
        resolveMs: 0,
        totalMs
      }
    };
  }

  async runDiagnostics(settings: AppSettings): Promise<DiagnosticsReport> {
    const checkDeezer = async (): Promise<ServiceCheckResult> => {
      const t0 = Date.now();
      try {
        const res = await electronFetch('https://api.deezer.com/chart/0/tracks?limit=1', {
          headers: { Accept: 'application/json', 'User-Agent': 'Enal/0.1.1 (Desktop)' }
        });
        return {
          ok: res.ok,
          latencyMs: Date.now() - t0,
          statusText: res.ok ? 'Deezer API доступен' : `HTTP ${res.status}`
        };
      } catch (err) {
        return {
          ok: false,
          latencyMs: Date.now() - t0,
          statusText: 'Ошибка подключения к Deezer',
          detail: formatNetworkError(err)
        };
      }
    };

    const checkYouTube = async (): Promise<ServiceCheckResult> => {
      const t0 = Date.now();
      try {
        const res = await this.resolveYouTubePipeline(
          {
            trackId: 'diag',
            title: 'Get Lucky',
            artist: 'Daft Punk',
            album: 'Random Access Memories',
            durationSec: 248,
            source: 'youtube',
            forceRefresh: true
          },
          settings,
          this.getFormatSelector(settings.audioQuality),
          t0
        );
        return {
          ok: true,
          latencyMs: Date.now() - t0,
          statusText: `YouTube Music доступен (${res.engine ?? 'innertube'})`,
          detail: `${res.codecLabel} · ${res.bitrateKbps ?? '?'} kbps`
        };
      } catch (err) {
        return {
          ok: false,
          latencyMs: Date.now() - t0,
          statusText: 'YouTube Music недоступен или ограничен',
          detail: err instanceof Error ? err.message : String(err)
        };
      }
    };

    const checkSoundCloud = async (): Promise<ServiceCheckResult> => {
      const t0 = Date.now();
      try {
        const res = await this.resolveFromSoundCloud(
          {
            trackId: 'diag',
            title: 'Get Lucky',
            artist: 'Daft Punk',
            durationSec: 248,
            source: 'soundcloud',
            forceRefresh: true
          },
          settings,
          this.getFormatSelector(settings.audioQuality)
        );
        return {
          ok: true,
          latencyMs: Date.now() - t0,
          statusText: 'SoundCloud доступен',
          detail: `${res.codecLabel} · ${res.bitrateKbps ?? '?'} kbps`
        };
      } catch (err) {
        return {
          ok: false,
          latencyMs: Date.now() - t0,
          statusText: 'SoundCloud недоступен',
          detail: err instanceof Error ? err.message : String(err)
        };
      }
    };

    const [deezer, youtube, soundcloud] = await Promise.all([
      checkDeezer(),
      checkYouTube(),
      checkSoundCloud()
    ]);

    return {
      checkedAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      engineVersion: this.cachedVersion,
      proxyMode: settings.proxy.mode,
      deezer,
      youtube,
      soundcloud,
      logs: [...this.recentLogs]
    };
  }
}

const UNWANTED_KEYWORDS = [
  'karaoke',
  'ringtone',
  'marimba',
  'cover',
  '8d audio',
  'sped up',
  'slowed',
  'reverb',
  'nightcore',
  'instrumental',
  'reaction',
  'tutorial',
  'parody',
  'bassboosted'
];

const VARIANT_KEYWORDS = ['live', 'remix', 'acoustic', 'unplugged', 'demo'];

function scoreCandidate(
  entry: YtDlpFormatEntry,
  req: YtDlpResolveRequest,
  source: 'youtube' | 'soundcloud'
): number {
  const title = entry.title ?? '';
  const channel = entry.channel ?? entry.uploader ?? '';
  const duration = entry.duration ?? 0;

  const targetTitle = normalizeText(req.title);
  const targetTitleBase = normalizeText(stripParentheticals(req.title));
  const targetArtist = normalizeText(req.artist);
  const candTitle = normalizeText(title);
  const candTitleBase = normalizeText(stripParentheticals(title));
  const candChannel = normalizeText(channel);

  let score = 0;

  if (candTitle === targetTitle || candTitleBase === targetTitleBase) {
    score += 44;
  } else if (candTitleBase.includes(targetTitleBase) && targetTitleBase.length > 2) {
    score += 32;
  } else {
    score += Math.round(tokenOverlap(req.title, title) * 28);
  }

  if (targetArtist) {
    if (candChannel.includes(targetArtist) || candTitle.includes(targetArtist)) {
      score += 32;
    } else {
      score += Math.round(
        Math.max(tokenOverlap(req.artist, channel), tokenOverlap(req.artist, title)) * 24
      );
    }
  }

  if (req.durationSec > 0 && duration > 0) {
    const diff = Math.abs(req.durationSec - duration);
    if (diff <= 3) score += 32;
    else if (diff <= 7) score += 22;
    else if (diff <= 15) score += 10;
    else if (diff <= 30) score -= 18;
    else score -= 50;
  }

  if (source === 'youtube') {
    if (candChannel.includes('topic')) score += 16;
    if (candTitle.includes('official audio')) score += 14;
    if (candTitle.includes('lyrics')) score -= 6;
  }

  for (const kw of UNWANTED_KEYWORDS) {
    if (candTitle.includes(kw) && !targetTitle.includes(kw)) {
      score -= 42;
    }
  }
  for (const kw of VARIANT_KEYWORDS) {
    if (candTitle.includes(kw) && !targetTitle.includes(kw)) {
      score -= 18;
    }
  }

  return score;
}

function normalizeCodecLabel(acodec?: string, ext?: string): string {
  const raw = (acodec ?? ext ?? '').toLowerCase();
  if (raw.includes('opus')) return 'OPUS';
  if (raw.includes('mp4a') || raw.includes('aac') || raw === 'm4a') return 'AAC';
  if (raw.includes('mp3')) return 'MP3';
  if (raw.includes('vorbis')) return 'VORBIS';
  if (raw.includes('flac')) return 'FLAC';
  return (ext ?? 'AUDIO').toUpperCase();
}

function extToMime(ext: string, acodec?: string): string {
  const lower = ext.toLowerCase();
  if (lower === 'webm') return acodec?.includes('opus') ? 'audio/webm; codecs="opus"' : 'audio/webm';
  if (lower === 'opus' || lower === 'ogg') return 'audio/ogg; codecs="opus"';
  if (lower === 'm4a' || lower === 'mp4') return 'audio/mp4';
  if (lower === 'mp3') return 'audio/mpeg';
  return 'audio/mp4';
}

function parseExpireTimestampMs(streamUrl: string): number {
  try {
    const parsed = new URL(streamUrl);
    const exp = parsed.searchParams.get('expire');
    if (exp) {
      const sec = Number(exp);
      if (Number.isFinite(sec) && sec > 0) return sec * 1000;
    }
  } catch {
    // Ignore
  }
  return Date.now() + 4 * 60 * 60 * 1000;
}
