import { app, BrowserWindow, globalShortcut, ipcMain, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AppSettings,
  HttpRequestOptions,
  HttpResponse,
  MediaKeyAction,
  SecretKeyName,
  StreamResolveRequest
} from '../src/core/types';
import { customHiFiEngine } from './hifi-api-stream';
import { electronFetch, formatNetworkError } from './net-fetch';
import { applyAppSettings, loadAppSettings } from './proxy-manager';
import { secretStore } from './secret-store';
import { LocalAudioStreamProxy } from './stream-proxy';
import { ElectronStreamResolver } from './stream-resolver';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');

let mainWindow: BrowserWindow | null = null;
const streamProxy = new LocalAudioStreamProxy();
const streamResolver = new ElectronStreamResolver();
streamResolver.setStreamProxyRegistrar((payload) => streamProxy.registerStream(payload));

function resolveIconPath(): string | undefined {
  const candidate = path.join(APP_ROOT, 'resources', 'icon.png');
  return fs.existsSync(candidate) ? candidate : undefined;
}

function createWindow(): void {
  const preloadPath = path.join(__dirname, 'preload.cjs');
  const iconPath = resolveIconPath();

  mainWindow = new BrowserWindow({
    width: 1340,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    title: 'Enal',
    backgroundColor: '#09090d',
    autoHideMenuBar: true,
    show: false,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(APP_ROOT, 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupMediaCorsBypass(): void {
  session.defaultSession.webRequest.onHeadersReceived(
    {
      urls: [
        '*://*.googlevideo.com/*',
        '*://*.ytimg.com/*',
        '*://*.googleusercontent.com/*',
        '*://*.ggpht.com/*',
        '*://*.mzstatic.com/*'
      ]
    },
    (details, callback) => {
      const headers = { ...(details.responseHeaders ?? {}) };
      headers['access-control-allow-origin'] = ['*'];
      headers['access-control-expose-headers'] = ['Content-Length, Content-Range, Accept-Ranges'];
      callback({ responseHeaders: headers });
    }
  );
}

function registerIpcHandlers(): void {
  ipcMain.handle(
    'enal:http-request',
    async (_event, rawUrl: string, options?: HttpRequestOptions): Promise<HttpResponse> => {
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw new Error(`Некорректный URL запроса: ${rawUrl}`);
      }

      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error(`Запрещённый протокол: ${parsed.protocol}`);
      }

      const controller = new AbortController();
      const timeoutMs = options?.timeoutMs ?? 15000;
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await electronFetch(parsed.toString(), {
          method: options?.method ?? 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': `Enal/${app.getVersion()} (Desktop)`,
            ...(options?.headers ?? {})
          },
          body: options?.body,
          ...(options?.credentials ? { credentials: options.credentials } : {}),
          signal: controller.signal
        });

        const contentType = res.headers.get('content-type') ?? '';
        let data: unknown;
        if (contentType.includes('application/json') || contentType.includes('text/javascript')) {
          data = await res.json();
        } else {
          const text = await res.text();
          try {
            data = JSON.parse(text);
          } catch {
            data = text;
          }
        }

        return {
          status: res.status,
          ok: res.ok,
          data
        };
      } catch (err) {
        throw new Error(formatNetworkError(err), { cause: err });
      } finally {
        clearTimeout(timer);
      }
    }
  );

  ipcMain.handle('enal:stream-resolve', async (_event, req: StreamResolveRequest) => {
    return streamResolver.resolveStream(req);
  });

  ipcMain.handle('enal:get-settings', () => {
    return loadAppSettings();
  });

  ipcMain.handle('enal:save-settings', async (_event, settings: AppSettings) => {
    const prev = loadAppSettings();
    const applied = await applyAppSettings(settings);
    if (
      prev.proxy.mode !== applied.proxy.mode ||
      prev.proxy.customUrl !== applied.proxy.customUrl ||
      prev.audioQuality !== applied.audioQuality ||
      prev.hifiApiUrl !== applied.hifiApiUrl ||
      prev.enableCustomHifi !== applied.enableCustomHifi
    ) {
      streamProxy.clearMemoryEntries();
    }
    return applied;
  });

  ipcMain.handle('enal:secrets-status', async () => {
    return secretStore.getStatus();
  });

  ipcMain.handle(
    'enal:secret-set',
    async (_event, key: SecretKeyName, value: string) => {
      if (key !== 'hifiApiToken') {
        throw new Error(`Неизвестный ключ секрета: ${String(key)}`);
      }
      const nextStatus = await secretStore.setSecret(key, value);
      streamProxy.clearMemoryEntries();
      return nextStatus;
    }
  );

  ipcMain.handle('enal:secret-clear', async (_event, key: SecretKeyName) => {
    if (key !== 'hifiApiToken') {
      throw new Error(`Неизвестный ключ секрета: ${String(key)}`);
    }
    const nextStatus = await secretStore.clearSecret(key);
    streamProxy.clearMemoryEntries();
    return nextStatus;
  });

  ipcMain.handle(
    'enal:test-hifi',
    async (_event, params?: { hifiApiUrl?: string; hifiApiToken?: string }) => {
      const customHifi = await customHiFiEngine.testConnection(
        params?.hifiApiUrl,
        params?.hifiApiToken
      );
      return { customHifi };
    }
  );

  ipcMain.handle('enal:audio-cache-clear', () => {
    streamProxy.clearMemoryEntries();
    streamResolver.clearCaches();
  });

  ipcMain.handle('enal:run-diagnostics', async () => {
    const settings = loadAppSettings();
    return streamResolver.runDiagnostics(settings);
  });

  ipcMain.handle('enal:open-external', async (_event, rawUrl: string) => {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(`Недопустимая внешняя ссылка: ${parsed.protocol}`);
    }
    await shell.openExternal(parsed.toString());
  });

  ipcMain.handle('enal:app-version', () => app.getVersion());
}

function registerMediaShortcuts(): void {
  const mappings: Array<[string, MediaKeyAction]> = [
    ['MediaPlayPause', 'play-pause'],
    ['MediaNextTrack', 'next'],
    ['MediaPreviousTrack', 'previous'],
    ['MediaStop', 'stop']
  ];

  for (const [accelerator, action] of mappings) {
    try {
      globalShortcut.register(accelerator, () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('enal:media-key', action);
        }
      });
    } catch {
      // Системная клавиша может быть занята другим приложением
    }
  }
}

app.commandLine.appendSwitch('disable-quic');

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.enal.music');
    try {
      await applyAppSettings(loadAppSettings());
    } catch (err) {
      console.error('[enal] Failed to apply saved settings:', formatNetworkError(err));
    }
    await streamProxy.start();
    setupMediaCorsBypass();
    registerIpcHandlers();
    createWindow();
    registerMediaShortcuts();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    streamProxy.stop();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
