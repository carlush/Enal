import { app, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  AudioQualityMode,
  DspPresetId,
  ProxySettings
} from '../src/core/types';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  proxy: {
    mode: 'system',
    customUrl: ''
  },
  audioQuality: 'lossless',
  dspPreset: 'direct',
  hifiApiUrl: '',
  enableCustomHifi: true
};

function getSettingsFilePath(): string {
  return path.join(app.getPath('userData'), 'enal-settings.json');
}

function normalizeProxy(raw?: Partial<ProxySettings>): ProxySettings {
  const mode =
    raw?.mode === 'system' || raw?.mode === 'direct' || raw?.mode === 'custom'
      ? raw.mode
      : 'system';
  return {
    mode,
    customUrl: typeof raw?.customUrl === 'string' ? raw.customUrl.trim() : ''
  };
}

function normalizeQuality(val: unknown): AudioQualityMode {
  if (val === 'lossless' || val === 'high' || val === 'standard') return val;
  if (val === 'economy') return 'standard';
  return 'lossless';
}

function normalizeDsp(val: unknown): DspPresetId {
  return val === 'hifi' || val === 'bass' || val === 'vocal' ? val : 'direct';
}

function normalizeHifiUrl(val: unknown): string {
  return typeof val === 'string' ? val.trim().replace(/\/+$/, '') : '';
}

export function loadAppSettings(): AppSettings {
  try {
    const filePath = getSettingsFilePath();
    if (!fs.existsSync(filePath)) {
      return { ...DEFAULT_APP_SETTINGS, proxy: { ...DEFAULT_APP_SETTINGS.proxy } };
    }

    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    const proxyRaw =
      raw.proxy && typeof raw.proxy === 'object'
        ? (raw.proxy as Partial<ProxySettings>)
        : ({ mode: raw.mode, customUrl: raw.customUrl } as Partial<ProxySettings>);

    return {
      proxy: normalizeProxy(proxyRaw),
      audioQuality: normalizeQuality(raw.audioQuality),
      dspPreset: normalizeDsp(raw.dspPreset),
      hifiApiUrl: normalizeHifiUrl(raw.hifiApiUrl),
      enableCustomHifi: raw.enableCustomHifi !== false
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS, proxy: { ...DEFAULT_APP_SETTINGS.proxy } };
  }
}

export function validateAppSettings(settings: AppSettings): AppSettings {
  const proxy = normalizeProxy(settings.proxy);

  if (proxy.mode === 'custom') {
    if (!proxy.customUrl) {
      throw new Error(
        'Укажите адрес прокси (например, http://127.0.0.1:7890 или socks5://127.0.0.1:1080)'
      );
    }
    let parsed: URL;
    try {
      parsed = new URL(proxy.customUrl);
    } catch {
      throw new Error(`Некорректный адрес прокси: «${proxy.customUrl}»`);
    }
    const allowedProtocols = new Set(['http:', 'https:', 'socks:', 'socks4:', 'socks5:']);
    if (!allowedProtocols.has(parsed.protocol) || !parsed.hostname) {
      throw new Error('Поддерживаются только http://, https:// и socks5:// прокси с указанием порта');
    }
    proxy.customUrl = parsed.toString().replace(/\/$/, '');
  }

  const hifiApiUrl = normalizeHifiUrl(settings.hifiApiUrl);
  if (hifiApiUrl) {
    let parsedHifi: URL;
    try {
      parsedHifi = new URL(hifiApiUrl);
    } catch {
      throw new Error(`Некорректный URL Custom Hi-Fi API: «${hifiApiUrl}»`);
    }
    if ((parsedHifi.protocol !== 'http:' && parsedHifi.protocol !== 'https:') || !parsedHifi.hostname) {
      throw new Error('Custom Hi-Fi API URL должен начинаться с http:// или https://');
    }
  }

  return {
    proxy,
    audioQuality: normalizeQuality(settings.audioQuality),
    dspPreset: normalizeDsp(settings.dspPreset),
    hifiApiUrl,
    enableCustomHifi: settings.enableCustomHifi !== false
  };
}

export function saveAppSettings(settings: AppSettings): void {
  const filePath = getSettingsFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), 'utf8');
}

export async function applyAppSettings(rawSettings: AppSettings): Promise<AppSettings> {
  const normalized = validateAppSettings(rawSettings);

  if (normalized.proxy.mode === 'system') {
    await session.defaultSession.setProxy({ mode: 'system' });
  } else if (normalized.proxy.mode === 'direct') {
    await session.defaultSession.setProxy({ mode: 'direct' });
  } else {
    await session.defaultSession.setProxy({
      mode: 'fixed_servers',
      proxyRules: normalized.proxy.customUrl,
      proxyBypassRules: '127.0.0.1,localhost,<local>'
    });
  }

  try {
    await session.defaultSession.closeAllConnections();
  } catch {
    // Ignore when no active sockets exist
  }

  saveAppSettings(normalized);
  return normalized;
}
