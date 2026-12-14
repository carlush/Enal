import { net } from 'electron';

export function formatNetworkError(err: unknown): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = err;
  let depth = 0;

  while (current && depth < 6 && !seen.has(current)) {
    seen.add(current);
    if (current instanceof Error) {
      const anyErr = current as Error & {
        code?: string;
        errno?: string | number;
        cause?: unknown;
        errors?: unknown[];
      };
      const detailBits: string[] = [];
      if (anyErr.code) detailBits.push(String(anyErr.code));
      if (anyErr.errno !== undefined && String(anyErr.errno) !== anyErr.code) {
        detailBits.push(`errno=${String(anyErr.errno)}`);
      }
      const msg = anyErr.message?.trim();
      if (msg) {
        const label = detailBits.length > 0 ? `${msg} (${detailBits.join(', ')})` : msg;
        if (!parts.includes(label)) parts.push(label);
      } else if (detailBits.length > 0) {
        parts.push(detailBits.join(', '));
      }

      if (Array.isArray(anyErr.errors) && anyErr.errors.length > 0 && !anyErr.cause) {
        current = anyErr.errors[0];
      } else {
        current = anyErr.cause;
      }
    } else {
      const str = String(current).trim();
      if (str && !parts.includes(str)) parts.push(str);
      break;
    }
    depth += 1;
  }

  return parts.length > 0 ? parts.join(' → ') : 'Неизвестная сетевая ошибка';
}

interface RequestLike {
  url: string;
  method?: string;
  headers?: Headers;
  body?: unknown;
  signal?: AbortSignal;
  redirect?: RequestRedirect;
  credentials?: RequestCredentials;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  clone?: () => RequestLike;
}

function isRequestLike(value: unknown): value is RequestLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    'url' in value &&
    typeof (value as { url?: unknown }).url === 'string'
  );
}

const SKIPPED_HEADERS = new Set(['host', 'content-length', 'connection']);

function mergeHeaders(
  reqHeaders?: HeadersInit,
  initHeaders?: HeadersInit
): Record<string, string> {
  const result: Record<string, string> = {};

  const apply = (source?: HeadersInit) => {
    if (!source) return;
    const maybeHeaders = source as unknown as {
      forEach?: (cb: (val: string, key: string) => void) => void;
    };
    if (source instanceof Headers || (typeof maybeHeaders.forEach === 'function' && !Array.isArray(source))) {
      maybeHeaders.forEach!((val, key) => {
        if (!SKIPPED_HEADERS.has(key.toLowerCase())) {
          result[key] = val;
        }
      });
    } else if (Array.isArray(source)) {
      for (const [key, val] of source) {
        if (!SKIPPED_HEADERS.has(key.toLowerCase())) {
          result[key] = val;
        }
      }
    } else if (typeof source === 'object') {
      for (const [key, val] of Object.entries(source)) {
        if (val !== undefined && !SKIPPED_HEADERS.has(key.toLowerCase())) {
          result[key] = String(val);
        }
      }
    }
  };

  apply(reqHeaders);
  apply(initHeaders);
  return result;
}

async function normalizeBody(rawBody: unknown): Promise<BodyInit | undefined> {
  if (rawBody === undefined || rawBody === null) return undefined;
  if (typeof rawBody === 'string') return rawBody;
  if (rawBody instanceof ArrayBuffer || ArrayBuffer.isView(rawBody)) {
    return rawBody as BodyInit;
  }
  if (typeof (rawBody as ReadableStream).getReader === 'function') {
    const buf = await new Response(rawBody as ReadableStream).arrayBuffer();
    return buf;
  }
  return String(rawBody);
}

/**
 * Обёртка над Chromium net.fetch для main-процесса Electron.
 * Гарантирует прохождение запросов через системный/настроенный прокси
 * и безопасную конвертацию объектов Node Request в (url, RequestInit).
 */
export async function electronFetch(
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  let url: string;
  let reqObj: RequestLike | null = null;

  if (typeof input === 'string') {
    url = input;
  } else if (input instanceof URL) {
    url = input.toString();
  } else if (isRequestLike(input)) {
    url = input.url;
    reqObj = input;
  } else {
    url = String(input);
  }

  const method = (init?.method ?? reqObj?.method ?? 'GET').toUpperCase();
  const headers = mergeHeaders(reqObj?.headers, init?.headers);
  const signal = init?.signal ?? reqObj?.signal;
  const redirect = init?.redirect ?? reqObj?.redirect;
  const credentials = init?.credentials ?? reqObj?.credentials;

  let body: BodyInit | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    if (init?.body !== undefined && init?.body !== null) {
      body = await normalizeBody(init.body);
    } else if (reqObj && reqObj.body !== undefined && reqObj.body !== null) {
      if (typeof reqObj.clone === 'function') {
        const cloned = reqObj.clone();
        if (typeof cloned.arrayBuffer === 'function') {
          body = await cloned.arrayBuffer();
        } else {
          body = await normalizeBody(reqObj.body);
        }
      } else if (typeof reqObj.arrayBuffer === 'function') {
        body = await reqObj.arrayBuffer();
      } else {
        body = await normalizeBody(reqObj.body);
      }
    }
  }

  const cleanInit: RequestInit = {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
    ...(signal ? { signal } : {}),
    ...(redirect ? { redirect } : {}),
    ...(credentials ? { credentials } : {})
  };

  try {
    return await net.fetch(url, cleanInit);
  } catch (err) {
    throw new Error(formatNetworkError(err), { cause: err });
  }
}
