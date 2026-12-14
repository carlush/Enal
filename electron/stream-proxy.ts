import http from 'node:http';
import { Readable } from 'node:stream';
import { electronFetch, formatNetworkError } from './net-fetch';

const CHUNK_SIZE_BYTES = 512 * 1024; // 512 KB на один Range-запрос к YouTube CDN

function isAllowedGoogleVideoUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname.endsWith('.googlevideo.com')) return null;
    if (!parsed.pathname.startsWith('/videoplayback')) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseContentLengthFromUrl(url: URL): number | null {
  const clen = url.searchParams.get('clen');
  if (!clen) return null;
  const num = Number(clen);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseRangeHeader(
  rangeHeader: string | undefined,
  totalLength: number | null
): { start: number; end: number } {
  if (!rangeHeader) {
    const defaultEnd = totalLength ? Math.min(totalLength - 1, CHUNK_SIZE_BYTES - 1) : CHUNK_SIZE_BYTES - 1;
    return { start: 0, end: defaultEnd };
  }

  const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
  if (!match) {
    const defaultEnd = totalLength ? Math.min(totalLength - 1, CHUNK_SIZE_BYTES - 1) : CHUNK_SIZE_BYTES - 1;
    return { start: 0, end: defaultEnd };
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : start + CHUNK_SIZE_BYTES - 1;
  let end = Math.min(requestedEnd, start + CHUNK_SIZE_BYTES - 1);
  if (totalLength && totalLength > 0) {
    end = Math.min(end, totalLength - 1);
  }
  if (end < start) {
    end = start;
  }
  return { start, end };
}

export class LocalAudioStreamProxy {
  private server: http.Server | null = null;
  private port: number | null = null;
  private readonly knownLengths = new Map<string, number>();

  async start(): Promise<number> {
    if (this.server && this.port !== null) {
      return this.port;
    }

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
          reject(new Error('Не удалось получить порт локального прокси-сервера'));
        }
      });
    });

    return this.port!;
  }

  getBaseUrl(): string | null {
    return this.port !== null ? `http://127.0.0.1:${this.port}` : null;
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

    const targetParam = reqUrl.searchParams.get('url');
    const targetUrl = targetParam ? isAllowedGoogleVideoUrl(targetParam) : null;
    if (!targetUrl) {
      res.writeHead(403);
      res.end('Forbidden media target');
      return;
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    try {
      const urlString = targetUrl.toString();
      let totalLength = parseContentLengthFromUrl(targetUrl) ?? this.knownLengths.get(urlString) ?? null;

      const { start, end } = parseRangeHeader(req.headers.range, totalLength);
      if (totalLength !== null && start >= totalLength) {
        res.writeHead(416, {
          'Content-Range': `bytes */${totalLength}`
        });
        res.end();
        return;
      }

      const upstreamRes = await electronFetch(urlString, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: {
          Range: `bytes=${start}-${end}`,
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36'
        },
        signal: controller.signal
      });

      if (!upstreamRes.ok && upstreamRes.status !== 206) {
        res.writeHead(upstreamRes.status);
        res.end();
        return;
      }

      const contentRange = upstreamRes.headers.get('content-range');
      if (contentRange) {
        const totalMatch = contentRange.match(/\/(\d+)$/);
        if (totalMatch) {
          totalLength = Number(totalMatch[1]);
          this.knownLengths.set(urlString, totalLength);
        }
      }

      const contentType = upstreamRes.headers.get('content-type') ?? 'audio/mp4';
      const upstreamLen = upstreamRes.headers.get('content-length');
      const fallbackLen = String(end - start + 1);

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
        responseHeaders['Content-Range'] = `bytes ${start}-${end}/${totalLength}`;
      }

      res.writeHead(206, responseHeaders);

      if (req.method === 'HEAD' || !upstreamRes.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstreamRes.body as unknown as import('node:stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.destroyed) res.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      console.error('[enal stream-proxy]', formatNetworkError(err));
      if (!res.headersSent) {
        res.writeHead(502);
      }
      if (!res.writableEnded) {
        res.end();
      }
    }
  }
}
