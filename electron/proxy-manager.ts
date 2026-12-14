import { app, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { ProxySettings } from '../src/core/types';

const DEFAULT_PROXY_SETTINGS: ProxySettings = {
  mode: 'system',
  customUrl: ''
};

function getSettingsFilePath(): string {
  return path.join(app.getPath('userData'), 'enal-settings.json');
}

export function loadProxySettings(): ProxySettings {
  try {
    const filePath = getSettingsFilePath();
    if (!fs.existsSync(filePath)) return { ...DEFAULT_PROXY_SETTINGS };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<ProxySettings>;
    const mode =
      parsed.mode === 'system' || parsed.mode === 'direct' || parsed.mode === 'custom'
        ? parsed.mode
        : 'system';
    return {
      mode,
      customUrl: typeof parsed.customUrl === 'string' ? parsed.customUrl.trim() : ''
    };
  } catch {
    return { ...DEFAULT_PROXY_SETTINGS };
  }
}

export function validateAndNormalizeProxySettings(settings: ProxySettings): ProxySettings {
  const mode = settings.mode;
  const customUrl = (settings.customUrl ?? '').trim();

  if (mode === 'custom') {
    if (!customUrl) {
      throw new Error('Укажите адрес прокси (например, http://127.0.0.1:7890 или socks5://127.0.0.1:1080)');
    }
    let parsed: URL;
    try {
      parsed = new URL(customUrl);
    } catch {
      throw new Error(`Некорректный адрес прокси: «${customUrl}»`);
    }
    const allowedProtocols = new Set(['http:', 'https:', 'socks:', 'socks4:', 'socks5:']);
    if (!allowedProtocols.has(parsed.protocol) || !parsed.hostname) {
      throw new Error('Поддерживаются только http://, https:// и socks5:// прокси с указанием порта');
    }
    return { mode: 'custom', customUrl: parsed.toString().replace(/\/$/, '') };
  }

  return { mode, customUrl };
}

export function saveProxySettings(settings: ProxySettings): void {
  const filePath = getSettingsFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), 'utf8');
}

export async function applyProxySettings(rawSettings: ProxySettings): Promise<ProxySettings> {
  const normalized = validateAndNormalizeProxySettings(rawSettings);

  if (normalized.mode === 'system') {
    await session.defaultSession.setProxy({ mode: 'system' });
  } else if (normalized.mode === 'direct') {
    await session.defaultSession.setProxy({ mode: 'direct' });
  } else {
    await session.defaultSession.setProxy({
      mode: 'fixed_servers',
      proxyRules: normalized.customUrl,
      proxyBypassRules: '127.0.0.1,localhost,<local>'
    });
  }

  try {
    await session.defaultSession.closeAllConnections();
  } catch {
    // Игнорируем, если активных соединений нет
  }

  saveProxySettings(normalized);
  return normalized;
}
