/**
 * Модульный раннер проверок качества Enal.
 * Динамически загружает и выполняет все *.mjs проверки из scripts/checks/ по алфавиту.
 */
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CHECKS_DIR = path.join(__dirname, 'checks');

function formatDuration(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

function normalizeStatus(status) {
  if (status === 'PASS' || status === 'WARN' || status === 'FAIL') {
    return status;
  }
  return 'FAIL';
}

export async function runVerify() {
  if (!fs.existsSync(CHECKS_DIR) || !fs.statSync(CHECKS_DIR).isDirectory()) {
    console.error(`[verify] Не найдена папка проверок: ${CHECKS_DIR}`);
    process.exitCode = 1;
    return { pass: 0, warn: 0, fail: 1 };
  }

  const checkFiles = fs
    .readdirSync(CHECKS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.mjs'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));

  if (checkFiles.length === 0) {
    console.error('[verify] В scripts/checks/ не найдено ни одной проверки (*.mjs).');
    process.exitCode = 1;
    return { pass: 0, warn: 0, fail: 1 };
  }

  console.log(`[verify] Запуск ${checkFiles.length} модульных проверок...\n`);

  const results = [];
  const totalStart = performance.now();

  for (const file of checkFiles) {
    const absPath = path.join(CHECKS_DIR, file);
    const checkStart = performance.now();
    let label = file.replace(/\.mjs$/, '');

    try {
      const mod = await import(pathToFileURL(absPath).href);
      if (typeof mod.name === 'string' && mod.name.trim()) {
        label = mod.name.trim();
      }
      if (typeof mod.run !== 'function') {
        throw new Error(`Модуль ${file} не экспортирует функцию run()`);
      }

      const rawResult = await mod.run({ repoRoot: REPO_ROOT });
      const durationMs = performance.now() - checkStart;
      const status = normalizeStatus(rawResult?.status);
      const summary =
        typeof rawResult?.summary === 'string' && rawResult.summary.trim()
          ? rawResult.summary.trim()
          : 'Проверка завершена';
      const details = Array.isArray(rawResult?.details) ? rawResult.details : [];

      results.push({ file, label, status, summary, details, durationMs });
    } catch (err) {
      const durationMs = performance.now() - checkStart;
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        file,
        label,
        status: 'FAIL',
        summary: `Неожиданная ошибка выполнения: ${msg}`,
        details: [],
        durationMs
      });
    }
  }

  const totalDurationMs = performance.now() - totalStart;
  let pass = 0;
  let warn = 0;
  let fail = 0;

  for (const r of results) {
    if (r.status === 'PASS') pass += 1;
    else if (r.status === 'WARN') warn += 1;
    else fail += 1;

    const tag = r.status.padEnd(4, ' ');
    console.log(`[${tag}] ${r.label} (${formatDuration(r.durationMs)}) — ${r.summary}`);
    for (const line of r.details) {
      console.log(`       • ${line}`);
    }
  }

  console.log('');
  console.log(
    `[verify] Итого: PASS=${pass}, WARN=${warn}, FAIL=${fail} (всего ${formatDuration(totalDurationMs)})`
  );

  if (fail > 0) {
    process.exitCode = 1;
  }

  return { pass, warn, fail, totalDurationMs, results };
}

const isCli =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === __filename || process.argv[1].endsWith('verify.mjs'));

if (isCli) {
  await runVerify();
}
