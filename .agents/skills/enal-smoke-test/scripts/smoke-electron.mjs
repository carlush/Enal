import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

function parseArgs(argv) {
  const opts = {
    artist: 'Daft Punk',
    title: 'Get Lucky',
    search: '',
    timeoutMs: 60_000,
    help: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--artist' && argv[i + 1] !== undefined) {
      opts.artist = argv[++i];
    } else if (arg === '--title' && argv[i + 1] !== undefined) {
      opts.title = argv[++i];
    } else if (arg === '--search' && argv[i + 1] !== undefined) {
      opts.search = argv[++i];
    } else if (arg === '--timeout' && argv[i + 1] !== undefined) {
      const parsed = Number(argv[++i]);
      if (Number.isFinite(parsed) && parsed > 0) {
        opts.timeoutMs = parsed;
      }
    }
  }

  if (!opts.search) {
    opts.search = opts.artist;
  }
  return opts;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatRemoteArg(arg) {
  if (!arg || typeof arg !== 'object') return String(arg);
  if (arg.value !== undefined) return String(arg.value);
  if (arg.description) return String(arg.description);
  if (arg.type) return `[${arg.type}]`;
  return '[object]';
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', (err) => reject(err.error ?? new Error('CDP WebSocket error')), {
        once: true
      });
    });

    this.ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.error) {
          reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          resolve(msg.result);
        }
        return;
      }

      if (msg.method === 'Runtime.consoleAPICalled') {
        const p = msg.params;
        if (p?.type === 'error') {
          const text = (p.args ?? []).map(formatRemoteArg).join(' ').trim();
          if (text) this.consoleErrors.push(text);
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params?.exceptionDetails;
        const text =
          details?.exception?.description ||
          details?.text ||
          'Uncaught page exception';
        this.pageErrors.push(String(text).split('\n')[0]);
      } else if (msg.method === 'Log.entryAdded') {
        const entry = msg.params?.entry;
        if (entry?.level === 'error' && entry.text) {
          this.consoleErrors.push(`[${entry.source || 'log'}] ${entry.text}`);
        }
      }
    });

    this.ws.addEventListener('close', () => {
      for (const [, entry] of this.pending.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('CDP WebSocket closed'));
      }
      this.pending.clear();
    });
  }

  async connect() {
    await this.opened;
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Page.enable');
  }

  send(method, params = {}, timeoutMs = 15_000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res?.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Renderer evaluation error';
      throw new Error(desc);
    }
    return res?.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore close errors
    }
  }
}

async function waitUntil(fn, timeoutMs, intervalMs = 200, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(intervalMs);
  }
  const suffix = lastError ? ` (${lastError.message})` : '';
  throw new Error(`Timeout waiting for ${label} after ${timeoutMs}ms${suffix}`);
}

async function findPageWsUrl(port, deadlineAt) {
  while (Date.now() < deadlineAt) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = Array.isArray(targets)
          ? targets.find(
              (t) =>
                t.type === 'page' &&
                typeof t.webSocketDebuggerUrl === 'string' &&
                !String(t.url ?? '').startsWith('devtools://')
            )
          : null;
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // DevTools server not ready yet
    }
    await sleep(150);
  }
  throw new Error('Timed out waiting for Electron page DevTools target');
}

function resolveElectronBinary(repoRoot) {
  const req = createRequire(path.join(repoRoot, 'package.json'));
  const electronPath = req('electron');
  if (typeof electronPath !== 'string' || !fs.existsSync(electronPath)) {
    throw new Error(`Electron binary not found at ${String(electronPath)}`);
  }
  return electronPath;
}

async function terminateProcessTree(child) {
  if (!child || child.exitCode !== null || child.killed) return;

  try {
    child.kill('SIGTERM');
  } catch {
    // Ignore
  }

  await Promise.race([
    new Promise((resolve) => child.once('exit', resolve)),
    sleep(1500)
  ]);

  if (child.exitCode !== null) return;

  if (process.platform === 'win32' && child.pid) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    });
  } else {
    try {
      child.kill('SIGKILL');
    } catch {
      // Ignore
    }
  }
}

async function setSearchInputQuery(cdp, query) {
  const focused = await cdp.eval(`(() => {
    const input = document.querySelector('header[data-testid="topbar"] input[type="text"]');
    if (!input) return false;
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  if (!focused) {
    throw new Error('TopBar search input not found');
  }
  await sleep(50);
  await cdp.send('Input.insertText', { text: query });
}

async function runSmoke(opts) {
  const startedAt = Date.now();
  const deadlineAt = startedAt + opts.timeoutMs;
  const remainingMs = (cap = 25_000) => Math.max(1000, Math.min(cap, deadlineAt - Date.now()));

  const report = {
    ok: false,
    version: { expected: null, actual: null, match: false },
    home: { ok: false, sections: 0, cards: 0, imagesChecked: 0, brokenImages: 0 },
    search: { ok: false, query: opts.search, topResult: null, tracks: 0, brokenImages: 0 },
    resolve: {
      ok: false,
      query: `${opts.artist} ${opts.title}`.trim(),
      track: null,
      qualityBadge: null,
      stream: null,
      status: null,
      durationMs: 0
    },
    errors: { console: [], page: [] },
    durationMs: 0
  };

  const pkgPath = path.join(REPO_ROOT, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    throw new Error(`package.json not found at ${pkgPath}`);
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const expectedVersion = String(pkg.version || '').replace(/^v/i, '');
  report.version.expected = expectedVersion;

  const requiredArtifacts = [
    path.join(REPO_ROOT, 'dist', 'index.html'),
    path.join(REPO_ROOT, 'dist-electron', 'main.mjs'),
    path.join(REPO_ROOT, 'dist-electron', 'preload.cjs')
  ];
  const missingArtifacts = requiredArtifacts
    .filter((p) => !fs.existsSync(p))
    .map((p) => path.relative(REPO_ROOT, p));
  if (missingArtifacts.length > 0) {
    throw new Error(`Missing build artifacts (${missingArtifacts.join(', ')}). Run npm run build first.`);
  }

  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    throw new Error('No DISPLAY or WAYLAND_DISPLAY on Linux (run via xvfb-run -a)');
  }

  const electronPath = resolveElectronBinary(REPO_ROOT);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'enal-smoke-'));
  const args = [
    REPO_ROOT,
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run'
  ];
  if (
    process.platform === 'linux' &&
    (process.getuid?.() === 0 || process.env.CI || fs.existsSync('/.dockerenv'))
  ) {
    args.push('--no-sandbox');
  }

  let child = null;
  let cdp = null;
  let hardTimer = null;

  try {
    const electronEnv = { ...process.env };
    delete electronEnv.ELECTRON_RUN_AS_NODE;

    child = spawn(electronPath, args, {
      cwd: REPO_ROOT,
      env: electronEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: false
    });

    let debugPort = null;
    const stderrTail = [];
    const onChunk = (buf) => {
      const text = buf.toString('utf8');
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        stderrTail.push(trimmed);
        if (stderrTail.length > 25) stderrTail.shift();
        const match = trimmed.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//i);
        if (match) {
          debugPort = Number(match[1]);
        }
      }
    };
    child.stdout?.on('data', onChunk);
    child.stderr?.on('data', onChunk);

    const timeoutPromise = new Promise((_, reject) => {
      hardTimer = setTimeout(() => {
        reject(new Error(`Global smoke timeout (${opts.timeoutMs}ms) exceeded`));
      }, opts.timeoutMs);
    });

    const runChecks = async () => {
      await waitUntil(
        () => {
          if (child.exitCode !== null) {
            throw new Error(`Electron exited early with code ${child.exitCode}: ${stderrTail.join(' | ')}`);
          }
          return debugPort;
        },
        remainingMs(15_000),
        100,
        'DevTools port'
      );

      const wsUrl = await findPageWsUrl(debugPort, Math.min(deadlineAt, Date.now() + 15_000));
      cdp = new CdpClient(wsUrl);
      await cdp.connect();

      // 1 & 2. Готовность окна и сверка версии в Sidebar с package.json
      const versionBadge = await waitUntil(
        () =>
          cdp.eval(`(() => {
            if (document.readyState !== 'complete') return null;
            const badge = document.querySelector('[data-testid="app-version-badge"]');
            const text = badge ? badge.textContent.trim() : '';
            return text || null;
          })()`),
        remainingMs(15_000),
        150,
        'Sidebar version badge'
      );

      const normalizedActual = String(versionBadge).replace(/^v/i, '');
      report.version = {
        expected: expectedVersion,
        actual: normalizedActual,
        match: normalizedActual === expectedVersion
      };
      if (!report.version.match) {
        throw new Error(
          `Sidebar version mismatch: expected ${expectedVersion}, got ${normalizedActual}`
        );
      }

      // 3a. Загрузка Главной (наличие карточек и отсутствие битых обложек)
      const homeLoaded = await waitUntil(
        () =>
          cdp.eval(`(() => {
            const main = document.querySelector('main');
            if (!main) return null;
            if (main.querySelector('.animate-pulse')) return null;
            const h2s = Array.from(main.querySelectorAll('h2')).map((h) => h.textContent.trim());
            if (h2s.some((t) => t.includes('Не удалось загрузить главную'))) {
              return { error: main.innerText.trim().slice(0, 300) };
            }
            const sections = main.querySelectorAll('section').length;
            const cards = main.querySelectorAll('section .cursor-pointer').length;
            if (sections < 2 || cards < 4) return null;
            return { sections, cards };
          })()`),
        remainingMs(20_000),
        200,
        'HomeView content'
      );

      if (homeLoaded.error) {
        throw new Error(`HomeView failed to load: ${homeLoaded.error}`);
      }

      // Дожидаемся загрузки видимых обложек и проверяем на битые <img>
      const homeImgs = await waitUntil(
        () =>
          cdp.eval(`(() => {
            const main = document.querySelector('main');
            if (!main) return null;
            const imgs = Array.from(main.querySelectorAll('img'));
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const visible = imgs.filter((img) => {
              const r = img.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && r.right > 0 && r.left < vw && r.bottom > 0 && r.top < vh;
            });
            if (visible.length === 0) return null;
            const pendingVisible = visible.some((img) => !img.complete);
            if (pendingVisible) return null;
            const broken = imgs
              .filter((img) => img.complete && img.naturalWidth === 0)
              .map((img) => ({ src: img.currentSrc || img.getAttribute('src') || '', alt: img.alt || '' }));
            const loadedVisible = visible.filter((img) => img.complete && img.naturalWidth > 0).length;
            return {
              total: imgs.length,
              visible: visible.length,
              loadedVisible,
              broken
            };
          })()`),
        remainingMs(12_000),
        250,
        'HomeView artwork images'
      );

      report.home = {
        ok: homeImgs.broken.length === 0 && homeImgs.loadedVisible > 0 && homeLoaded.cards >= 4,
        sections: homeLoaded.sections,
        cards: homeLoaded.cards,
        imagesChecked: homeImgs.visible,
        brokenImages: homeImgs.broken.length,
        ...(homeImgs.broken.length > 0 ? { brokenSamples: homeImgs.broken.slice(0, 5) } : {})
      };
      if (!report.home.ok) {
        throw new Error(`HomeView check failed: ${JSON.stringify(report.home)}`);
      }

      // Заглушаем звук в PlayerBar перед тестами воспроизведения/резолва
      await cdp.eval(`(() => {
        const muteBtn = document.querySelector('footer button[title="Без звука (M)"]');
        if (muteBtn) muteBtn.click();
      })()`);

      // 3b. Базовый поиск
      await setSearchInputQuery(cdp, opts.search);
      const searchState = await waitUntil(
        () =>
          cdp.eval(`(() => {
            const main = document.querySelector('main');
            if (!main) return null;
            const text = main.innerText || '';
            if (text.includes('Поиск в YouTube Music...')) return null;
            const errBox = main.querySelector('.text-rose-300');
            if (errBox) return { error: errBox.textContent.trim() };
            const topCard = main.querySelector('[data-testid="top-result-card"]');
            const imgs = Array.from(main.querySelectorAll('img'));
            const visible = imgs.filter((img) => {
              const r = img.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
            });
            if (visible.some((img) => !img.complete)) return null;
            const broken = imgs.filter((img) => img.complete && img.naturalWidth === 0).length;
            const headings = Array.from(main.querySelectorAll('h2'));
            const tracksH2 = headings.find((h) => h.textContent.trim() === 'Треки');
            const trackList = tracksH2?.nextElementSibling;
            const tracksCount = trackList ? trackList.children.length : 0;
            if (!topCard && tracksCount === 0) {
              if (text.includes('Ничего не найдено')) return { empty: true };
              return null;
            }
            const topTitle = topCard?.querySelector('.text-xl')?.textContent?.trim() || '';
            const topKind = topCard?.getAttribute('data-top-result-kind') || '';
            return {
              topResult: topTitle ? topTitle + (topKind ? ' (' + topKind + ')' : '') : null,
              tracks: tracksCount,
              brokenImages: broken
            };
          })()`),
        remainingMs(18_000),
        250,
        'Search results'
      );

      if (searchState.error || searchState.empty) {
        throw new Error(`Search failed for "${opts.search}": ${searchState.error || 'empty results'}`);
      }

      report.search = {
        ok: Boolean(searchState.topResult || searchState.tracks > 0) && searchState.brokenImages === 0,
        query: opts.search,
        topResult: searchState.topResult,
        tracks: searchState.tracks,
        brokenImages: searchState.brokenImages
      };
      if (!report.search.ok) {
        throw new Error(`Search validation failed: ${JSON.stringify(report.search)}`);
      }

      // 4. Резолв тестового трека через активный пайплайн (--artist, --title)
      const trackQuery = `${opts.artist} ${opts.title}`.trim();
      if (trackQuery.toLowerCase() !== opts.search.trim().toLowerCase()) {
        await setSearchInputQuery(cdp, trackQuery);
        const trackSearch = await waitUntil(
          () =>
            cdp.eval(`(() => {
              const main = document.querySelector('main');
              if (!main) return null;
              const text = main.innerText || '';
              if (text.includes('Поиск в YouTube Music...')) return null;
              const errBox = main.querySelector('.text-rose-300');
              if (errBox) return { error: errBox.textContent.trim() };
              const headings = Array.from(main.querySelectorAll('h2'));
              const tracksH2 = headings.find((h) => h.textContent.trim() === 'Треки');
              const trackList = tracksH2?.nextElementSibling;
              const count = trackList ? trackList.children.length : 0;
              if (count > 0) return { tracks: count };
              if (text.includes('Ничего не найдено')) return { empty: true };
              return null;
            })()`),
          remainingMs(15_000),
          200,
          'Track search results'
        );
        if (trackSearch.error || trackSearch.empty) {
          throw new Error(`Track search failed for "${trackQuery}": ${trackSearch.error || 'empty'}`);
        }
      }

      const resolveStart = Date.now();
      const clickedTrack = await cdp.eval(`(() => {
        const main = document.querySelector('main');
        const headings = Array.from(main.querySelectorAll('h2'));
        const tracksH2 = headings.find((h) => h.textContent.trim() === 'Треки');
        const trackList = tracksH2?.nextElementSibling;
        if (!trackList || trackList.children.length === 0) return null;
        const rows = Array.from(trackList.children);
        const wantedTitle = ${JSON.stringify(opts.title.toLowerCase())};
        const wantedArtist = ${JSON.stringify(opts.artist.toLowerCase())};
        const getMeta = (row) => {
          const titleEl = row.querySelector('span.truncate.text-sm.font-medium');
          const subText = row.innerText.toLowerCase();
          const titleText = (titleEl?.textContent || '').trim();
          return { row, titleEl, titleText, subText };
        };
        const metas = rows.map(getMeta);
        const best =
          metas.find((m) => m.titleText.toLowerCase().includes(wantedTitle) && m.subText.includes(wantedArtist)) ||
          metas.find((m) => m.titleText.toLowerCase().includes(wantedTitle)) ||
          metas[0];
        if (!best || !best.titleEl) return null;
        best.titleEl.click();
        return best.titleText;
      })()`);

      if (!clickedTrack) {
        throw new Error(`No clickable track row found for "${trackQuery}"`);
      }

      const resolveOutcome = await waitUntil(
        () =>
          cdp.eval(`(() => {
            const footer = document.querySelector('footer');
            if (!footer) return null;
            const footerText = footer.innerText || '';
            const badge = footer.querySelector('[data-testid="quality-badge"]');
            const streamSpan = badge ? badge.parentElement : footer.querySelector('span[title*="движок:"], span[title*="·"]');
            const tooltip = streamSpan?.getAttribute('title') || '';
            if (footerText.includes('Ошибка потока')) {
              const toasts = Array.from(document.querySelectorAll('.fixed')).map((el) => el.innerText.trim()).filter(Boolean);
              return { error: toasts.join(' | ') || 'Ошибка потока' };
            }
            if (badge || tooltip) {
              const pauseBtn = footer.querySelector('button[title*="Пауза"]');
              const titleEl = footer.querySelector('.text-sm.font-semibold.text-white.truncate');
              const artistEl = footer.querySelector('.text-xs.text-zinc-400.truncate');
              const engineMatch = tooltip.match(/движок:\s*([^\s·]+)/i);
              return {
                trackTitle: titleEl?.textContent?.trim() || '',
                trackArtist: artistEl?.textContent?.trim() || '',
                qualityBadge: badge?.textContent?.trim() || null,
                stream: tooltip || streamSpan?.textContent?.trim() || '',
                engine: engineMatch ? engineMatch[1] : null,
                status: pauseBtn ? 'playing' : 'resolved'
              };
            }
            return null;
          })()`),
        remainingMs(25_000),
        250,
        'Track stream resolution'
      );

      // Ставим на паузу после успешного резолва
      await cdp.eval(`(() => {
        const pauseBtn = document.querySelector('footer button[title*="Пауза"]');
        if (pauseBtn) pauseBtn.click();
      })()`);

      if (resolveOutcome.error) {
        throw new Error(`Track stream resolution failed: ${resolveOutcome.error}`);
      }
      if (resolveOutcome.engine && resolveOutcome.engine !== 'innertube' && resolveOutcome.engine !== 'custom-hifi') {
        throw new Error(`Unexpected fallback engine "${resolveOutcome.engine}" (expected innertube)`);
      }

      report.resolve = {
        ok: true,
        query: trackQuery,
        track: resolveOutcome.trackArtist
          ? `${resolveOutcome.trackTitle || clickedTrack} — ${resolveOutcome.trackArtist}`
          : resolveOutcome.trackTitle || clickedTrack,
        qualityBadge: resolveOutcome.qualityBadge,
        stream: resolveOutcome.stream,
        engine: resolveOutcome.engine,
        status: resolveOutcome.status,
        durationMs: Date.now() - resolveStart
      };
    };

    await Promise.race([runChecks(), timeoutPromise]);

    report.errors = {
      console: cdp ? cdp.consoleErrors : [],
      page: cdp ? cdp.pageErrors : []
    };
    report.ok =
      report.version.match &&
      report.home.ok &&
      report.search.ok &&
      report.resolve.ok &&
      report.errors.console.length === 0 &&
      report.errors.page.length === 0;
  } catch (err) {
    report.ok = false;
    report.error = err instanceof Error ? err.message : String(err);
    report.errors = {
      console: cdp ? cdp.consoleErrors : [],
      page: cdp ? cdp.pageErrors : []
    };
  } finally {
    clearTimeout(hardTimer);
    if (cdp) {
      try {
        await Promise.race([cdp.send('Browser.close'), sleep(800)]);
      } catch {
        // Ignore Browser.close failure
      }
      cdp.close();
    }
    await terminateProcessTree(child);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp lock
    }
    report.durationMs = Date.now() - startedAt;
  }

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exit(report.ok ? 0 : 1);
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  process.stdout.write(
    'Usage: node .agents/skills/enal-smoke-test/scripts/smoke-electron.mjs [--artist "Daft Punk"] [--title "Get Lucky"] [--search "Daft Punk"] [--timeout 60000]\n'
  );
  process.exit(0);
}

await runSmoke(opts);
