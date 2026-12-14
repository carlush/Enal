import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { Readable } from 'node:stream';
import { electronFetch, formatNetworkError } from './net-fetch';
import type { StreamRegistrationPayload, YtDlpEngine } from './ytdlp-engine';

const CHUNK_SIZE_BYTES = 512 * 1024;

interface RegisteredStreamEntry extends StreamRegistrationPayload {
  id: string;
  createdAt: number;
}

function parseRangeHeader(
  rangeHeader: string | undefined,
  totalLength: number | null
): { start: number; end: number | null } {
  if (!rangeHeader) {
    return {
      start: 0,
      end: totalLength ? Math.min(totalLength - 1, CHUNK_SIZE_BYTES - 1) : CHUNK_SIZE_BYTES - 1
    };
  }
  const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
  if (!match) {
    return {
      start: 0,
      end: totalLength ? Math.min(totalLength - 1, CHUNK_SIZE_BYTES - 1) : CHUNK_SIZE_BYTES - 1
    };
  }
  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : start + CHUNK_SIZE_BYTES - 1;
  let end = Math.min(requestedEnd, start + CHUNK_SIZE_BYTES - 1);
  if (totalLength && totalLength > 0) {
    end = Math.min(end, totalLength - 1);
  }
  if (end < start) end = start;
  return { start, end };
}

function parseContentLengthFromUrl(rawUrl: string): number | null {
  try {
    const parsed = new URL(rawUrl);
    const clen = parsed.searchParams.get('clen');
    if (clen) {
      const n = Number(clen);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
  } catch {
    // Ignore
  }
  return null;
}

export class LocalAudioStreamProxy {
  private server: http.Server | null = null;
  private port: number | null = null;
  private readonly entries = new Map<string, RegisteredStreamEntry>();
  private readonly knownLengths = new Map<string, number>();

  constructor(private readonly engine: YtDlpEngine) {
    this.engine.setStreamProxyRegistrar((payload) => this.registerStream(payload));
  }

  async start(): Promise<number> {
    if (this.server && this.port !== null) return this.port;

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(0, '127.0.0.1', () => {
        const addr = this.server!.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
          resolve();
        } else {
          reject(new Error('Не удалось запустить локальный прокси аудиопотоков'));
        }
      });
    });

    return this.port!;
  }

  getBaseUrl(): string | null {
    return this.port !== null ? `http://127.0.0.1:${this.port}` : null;
  }

  registerStream(payload: StreamRegistrationPayload): string {
    const id = crypto.createHash('sha1').update(payload.trackKey).digest('hex').slice(0, 16);
    this.entries.set(id, {
      ...payload,
      id,
      createdAt: Date.now()
    });
    const base = this.getBaseUrl();
    return base ? `${base}/audio?id=${id}` : payload.sourceUrl;
  }

  clearMemoryEntries(): void {
    this.entries.clear();
    this.knownLengths.clear();
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
      this.port = null;
    }
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname !== '/audio') {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const idParam = reqUrl.searchParams.get('id');
    const entry = idParam ? this.entries.get(idParam) : undefined;
    if (!entry) {
      res.writeHead(404);
      res.end('Stream registration not found');
      return;
    }

    // Попытка 0: файл уже есть в дисковом кэше (мгновенная отдача и перемотка)
    if (entry.cachedFilePath && fs.existsSync(entry.cachedFilePath)) {
      this.serveDiskFile(req, res, entry.cachedFilePath, entry.mimeType);
      return;
    }

    // Попытка 1: прямой стриминг через electron.net.fetch с точными http_headers из yt-dlp
    const controller = new AbortController();
    req.on('close', () => controller.abort());

    if (entry.sourceUrl) {
      try {
        let totalLength =
          parseContentLengthFromUrl(entry.sourceUrl) ??
          this.knownLengths.get(entry.sourceUrl) ??
          null;

        const { start, end } = parseRangeHeader(req.headers.range, totalLength);
        if (totalLength !== null && start >= totalLength) {
          res.writeHead(416, { 'Content-Range': `bytes */${totalLength}` });
          res.end();
          return;
        }

        const headers: Record<string, string> = {
          ...entry.httpHeaders,
          Range: `bytes=${start}-${end ?? start + CHUNK_SIZE_BYTES - 1}`
        };

        const upstreamRes = await electronFetch(entry.sourceUrl, {
          method: req.method === 'HEAD' ? 'HEAD' : 'GET',
          headers,
          signal: controller.signal
        });

        if (upstreamRes.ok || upstreamRes.status === 206) {
          const contentRange = upstreamRes.headers.get('content-range');
          if (contentRange) {
            const totalMatch = contentRange.match(/\/(\d+)$/);
            if (totalMatch) {
              totalLength = Number(totalMatch[1]);
              this.knownLengths.set(entry.sourceUrl, totalLength);
            }
          }

          const contentType = upstreamRes.headers.get('content-type') || entry.mimeType;
          const upstreamLen = upstreamRes.headers.get('content-length');
          const resolvedEnd = end ?? start + CHUNK_SIZE_BYTES - 1;
          const fallbackLen = String(resolvedEnd - start + 1);

          const responseHeaders: Record<string, string> = {
            'Content-Type': contentType,
            'Accept-Ranges': 'bytes',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-store',
            'Content-Length': upstreamLen ?? fallbackLen
          };

          if (contentRange) {
            responseHeaders['Content-Range'] = contentRange;
          } else if (totalLength !== null) {
            responseHeaders['Content-Range'] = `bytes ${start}-${resolvedEnd}/${totalLength}`;
          }

          res.writeHead(206, responseHeaders);

          if (req.method === 'HEAD' || !upstreamRes.body) {
            res.end();
            return;
          }

          const nodeStream = Readable.fromWeb(
            upstreamRes.body as unknown as import('node:stream/web').ReadableStream
          );
          nodeStream.on('error', () => {
            if (!res.destroyed) res.destroy();
          });
          nodeStream.pipe(res);
          return;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        console.warn('[enal stream-proxy] Stage 1 stream failed, falling back to Stage 2:', formatNetworkError(err));
      }
    }

    // Попытка 2: CDN разорвал поток или вернул 403 -> скачиваем чистый аудиофайл в userData/audio-cache/ через yt-dlp
    if (entry.webpageUrl) {
      try {
        const cachedPath = await this.engine.downloadAudioToCache({
          trackKey: entry.trackKey,
          webpageUrl: entry.webpageUrl,
          formatSelector: entry.formatSelector,
          ext: entry.ext
        });
        entry.cachedFilePath = cachedPath;
        this.serveDiskFile(req, res, cachedPath, entry.mimeType);
        return;
      } catch (err) {
        console.error('[enal stream-proxy] Stage 2 disk fallback failed:', formatNetworkError(err));
      }
    }

    if (!res.headersSent) {
      res.writeHead(502);
    }
    if (!res.writableEnded) {
      res.end('Audio stream unavailable');
    }
  }

  private serveDiskFile(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    filePath: string,
    mimeType: string
  ): void {
    try {
      const stat = fs.statSync(filePath);
      const total = stat.size;
      const rangeHeader = req.headers.range;

      if (!rangeHeader) {
        res.writeHead(200, {
          'Content-Type': mimeType,
          'Content-Length': String(total),
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*'
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
      const start = match ? Number(match[1]) : 0;
      const requestedEnd = match?.[2] ? Number(match[2]) : total - 1;
      const end = Math.min(total - 1, requestedEnd);

      if (start >= total || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${total}` });
        res.end();
        return;
      }

      res.writeHead(206, {
        'Content-Type': mimeType,
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*'
      });

      if (req.method === 'HEAD') {
        res.end();
        return;
      }

      fs.createReadStream(filePath, { start, end }).pipe(res);
    } catch {
      if (!res.headersSent) res.writeHead(404);
      if (!res.writableEnded) res.end();
    }
  }
}
