/**
 * Локальный HTTP-прокси аудиопотоков (127.0.0.1) с Range-запросами (HTTP 206),
 * потоковым дешифрованием Deezer Blowfish-CBC и дисковым Stage 2 фолбэком.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { Readable } from 'node:stream';
import {
  type BlowfishState,
  DEEZER_CHUNK_SIZE,
  createBlowfishState,
  decryptDeezerChunk
} from './blowfish';
import { electronFetch, formatNetworkError } from './net-fetch';
import type { StreamRegistrationPayload, YtDlpEngine } from './ytdlp-engine';

const CHUNK_SIZE_BYTES = 512 * 1024;

interface RegisteredStreamEntry extends StreamRegistrationPayload {
  id: string;
  createdAt: number;
  blowfishState?: BlowfishState;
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
    // Ignore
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
    const blowfishState = payload.deezerBlowfishKey
      ? createBlowfishState(payload.deezerBlowfishKey)
      : undefined;

    if (payload.knownContentLength && payload.knownContentLength > 0) {
      this.knownLengths.set(payload.sourceUrl, payload.knownContentLength);
    }

    this.entries.set(id, {
      ...payload,
      id,
      createdAt: Date.now(),
      blowfishState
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

    // Попытка 0: файл уже есть в дисковом кэше
    if (entry.cachedFilePath && fs.existsSync(entry.cachedFilePath)) {
      this.serveDiskFile(req, res, entry.cachedFilePath, entry.mimeType);
      return;
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    if (entry.sourceUrl) {
      if (entry.deezerBlowfishKey && entry.blowfishState) {
        const served = await this.handleDeezerEncryptedStream(req, res, entry, controller.signal);
        if (served) return;
      } else {
        const served = await this.handleDirectStream(req, res, entry, controller.signal);
        if (served) return;
      }
    }

    // Попытка 2: yt-dlp Stage 2 фолбэк в дисковый кэш (только для треков с webpageUrl)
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

  /**
   * Выровненная по 2048-байтным границам потоковая расшифровка Deezer Blowfish-CBC под любые HTTP Range-запросы.
   */
  private async handleDeezerEncryptedStream(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    entry: RegisteredStreamEntry,
    signal: AbortSignal
  ): Promise<boolean> {
    const key = entry.deezerBlowfishKey!;
    const bfState = entry.blowfishState!;

    try {
      let totalLength =
        this.knownLengths.get(entry.sourceUrl) ?? entry.knownContentLength ?? null;
      const { start, end } = parseRangeHeader(req.headers.range, totalLength);

      if (totalLength !== null && start >= totalLength) {
        res.writeHead(416, { 'Content-Range': `bytes */${totalLength}` });
        res.end();
        return true;
      }

      if (req.method === 'HEAD' && totalLength !== null) {
        const headEnd = Math.min(end, totalLength - 1);
        res.writeHead(206, {
          'Content-Type': entry.mimeType,
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
          'Content-Length': String(headEnd - start + 1),
          'Content-Range': `bytes ${start}-${headEnd}/${totalLength}`
        });
        res.end();
        return true;
      }

      // Выравниваем границы апстрим-запроса по кратным 2048-байтным чанкам для чистой CBC-расшифровки
      const alignedStart = Math.floor(start / DEEZER_CHUNK_SIZE) * DEEZER_CHUNK_SIZE;
      const alignedEndRaw = Math.ceil((end + 1) / DEEZER_CHUNK_SIZE) * DEEZER_CHUNK_SIZE - 1;
      const alignedEnd =
        totalLength !== null ? Math.min(alignedEndRaw, totalLength - 1) : alignedEndRaw;

      const upstreamRes = await electronFetch(entry.sourceUrl, {
        method: 'GET',
        headers: {
          ...entry.httpHeaders,
          Range: `bytes=${alignedStart}-${alignedEnd}`
        },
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
      } else if (upstreamRes.status === 200) {
        const lenHeader = Number(upstreamRes.headers.get('content-length'));
        if (Number.isFinite(lenHeader) && lenHeader > 0 && alignedStart === 0) {
          totalLength = lenHeader;
          this.knownLengths.set(entry.sourceUrl, totalLength);
        }
      }

      const upstreamStart = upstreamRes.status === 206 && parsedCr ? parsedCr.start : 0;
      const encBuf = new Uint8Array(await upstreamRes.arrayBuffer());

      // Почаночно расшифровываем полные 2048-байтные чанки, где chunkIndex % 3 === 0
      const decBuf = new Uint8Array(encBuf.length);
      let offset = 0;
      while (offset < encBuf.length) {
        const remaining = encBuf.length - offset;
        const size = Math.min(DEEZER_CHUNK_SIZE, remaining);
        const chunkIndex = Math.floor((upstreamStart + offset) / DEEZER_CHUNK_SIZE);
        const rawChunk = encBuf.subarray(offset, offset + size);
        const outChunk = decryptDeezerChunk(rawChunk, chunkIndex, key, bfState);
        decBuf.set(outChunk, offset);
        offset += size;
      }

      const sliceStart = Math.max(0, start - upstreamStart);
      const maxAvailableEnd = upstreamStart + decBuf.length - 1;
      const actualEnd = Math.min(end, maxAvailableEnd);
      const sliceEnd = Math.max(sliceStart, actualEnd - upstreamStart + 1);
      const payloadSlice = decBuf.subarray(sliceStart, sliceEnd);

      const responseHeaders: Record<string, string> = {
        'Content-Type': entry.mimeType,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
        'Content-Length': String(payloadSlice.length)
      };

      if (totalLength !== null && actualEnd >= start) {
        responseHeaders['Content-Range'] = `bytes ${start}-${actualEnd}/${totalLength}`;
      }

      res.writeHead(206, responseHeaders);
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(payloadSlice));
      return true;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return true;
      console.warn('[enal stream-proxy] Deezer stream decrypt failed:', formatNetworkError(err));
      return false;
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
