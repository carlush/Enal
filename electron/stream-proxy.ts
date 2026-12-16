/**
 * Локальный HTTP-прокси аудиопотоков (127.0.0.1) с поддержкой Range-запросов (HTTP 206)
 * поверх electron.net.fetch (автоматически использует системный и кастомный прокси).
 */
import crypto from 'node:crypto';
import http from 'node:http';
import { Readable } from 'node:stream';
import { electronFetch, formatNetworkError } from './net-fetch';

const CHUNK_SIZE_BYTES = 512 * 1024;

export interface StreamRegistrationPayload {
  trackKey: string;
  sourceUrl: string;
  webpageUrl: string;
  httpHeaders: Record<string, string>;
  mimeType: string;
  ext: string;
  isHls: boolean;
}

interface RegisteredStreamEntry extends StreamRegistrationPayload {
  id: string;
  createdAt: number;
}

function parseRangeHeader(
  rangeHeader: string | undefined,
  totalLength: number | null
): { start: number; end: number } {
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
    // Ignore invalid URL
  }
  return null;
}

function parseContentRangeHeader(
  header: string | null
): { start: number; end: number; total: number | null } | null {
  if (!header) return null;
  const match = header.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = match[3] === '*' ? null : Number(match[3]);
  return {
    start,
    end,
    total: total !== null && Number.isFinite(total) && total > 0 ? total : null
  };
}

export class LocalAudioStreamProxy {
  private server: http.Server | null = null;
  private port: number | null = null;
  private readonly entries = new Map<string, RegisteredStreamEntry>();
  private readonly knownLengths = new Map<string, number>();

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
    if (!entry || !entry.sourceUrl) {
      res.writeHead(404);
      res.end('Stream registration not found');
      return;
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    const served = await this.handleDirectStream(req, res, entry, controller.signal);
    if (served) return;

    if (!res.headersSent) {
      res.writeHead(502);
    }
    if (!res.writableEnded) {
      res.end('Audio stream unavailable');
    }
  }

  private async handleDirectStream(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    entry: RegisteredStreamEntry,
    signal: AbortSignal
  ): Promise<boolean> {
    try {
      let totalLength =
        parseContentLengthFromUrl(entry.sourceUrl) ??
        this.knownLengths.get(entry.sourceUrl) ??
        null;

      const { start, end } = parseRangeHeader(req.headers.range, totalLength);
      if (totalLength !== null && start >= totalLength) {
        res.writeHead(416, { 'Content-Range': `bytes */${totalLength}` });
        res.end();
        return true;
      }

      const headers: Record<string, string> = {
        ...entry.httpHeaders,
        Range: `bytes=${start}-${end}`
      };

      const upstreamRes = await electronFetch(entry.sourceUrl, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
        signal
      });

      if (!upstreamRes.ok && upstreamRes.status !== 206) {
        await upstreamRes.body?.cancel().catch(() => undefined);
        return false;
      }

      const parsedCr = parseContentRangeHeader(upstreamRes.headers.get('content-range'));
      if (parsedCr?.total) {
        totalLength = parsedCr.total;
        this.knownLengths.set(entry.sourceUrl, totalLength);
      }

      const contentType = upstreamRes.headers.get('content-type') || entry.mimeType;
      const upstreamLen = upstreamRes.headers.get('content-length');
      const fallbackLen = String(end - start + 1);

      const responseHeaders: Record<string, string> = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
        'Content-Length': upstreamLen ?? fallbackLen
      };

      const rawCr = upstreamRes.headers.get('content-range');
      if (rawCr) {
        responseHeaders['Content-Range'] = rawCr;
      } else if (totalLength !== null) {
        responseHeaders['Content-Range'] = `bytes ${start}-${end}/${totalLength}`;
      }

      res.writeHead(206, responseHeaders);

      if (req.method === 'HEAD' || !upstreamRes.body) {
        res.end();
        return true;
      }

      const nodeStream = Readable.fromWeb(
        upstreamRes.body as unknown as import('node:stream/web').ReadableStream
      );
      nodeStream.on('error', () => {
        if (!res.destroyed) res.destroy();
      });
      nodeStream.pipe(res);
      return true;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return true;
      console.warn('[enal stream-proxy] Direct stream failed:', formatNetworkError(err));
      return false;
    }
  }
}
