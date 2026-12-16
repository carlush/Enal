import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function readHookInput(timeoutMs = 500) {
  if (process.stdin.isTTY) return {};
  return new Promise((resolve) => {
    let raw = '';
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      process.stdin.removeAllListeners();
      process.stdin.pause();
      try {
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      raw += chunk;
    });
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
    process.stdin.resume();
  });
}

function resolveRepoRoot(input) {
  const candidate = path.resolve(__dirname, '..', '..');
  if (fs.existsSync(path.join(candidate, 'package.json'))) {
    return candidate;
  }
  const fromInput =
    typeof input.cwd === 'string' && input.cwd
      ? input.cwd
      : Array.isArray(input.workspacePaths) && input.workspacePaths[0]
        ? input.workspacePaths[0]
        : candidate;
  return path.resolve(fromInput);
}

function buildVerifyEnv() {
  const nodeDir = path.dirname(process.execPath);
  const currentPath = process.env.PATH ?? process.env.Path ?? '';
  const parts = currentPath.split(path.delimiter).filter(Boolean);
  const nextPath = parts.includes(nodeDir) ? currentPath : `${nodeDir}${path.delimiter}${currentPath}`;
  const env = { ...process.env, PATH: nextPath };
  if (process.platform === 'win32') {
    env.Path = nextPath;
  }
  return env;
}

function runVerify(repoRoot) {
  const env = buildVerifyEnv();
  const commonOpts = {
    cwd: repoRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 100_000,
    windowsHide: true
  };

  if (process.platform === 'win32') {
    const comspec = process.env.ComSpec || 'cmd.exe';
    return spawnSync(comspec, ['/d', '/s', '/c', 'npm run verify'], commonOpts);
  }
  return spawnSync('npm', ['run', 'verify'], commonOpts);
}

function allowStop() {
  process.stdout.write(`${JSON.stringify({ decision: 'allow' })}\n`);
}

function formatFailureTail(res) {
  const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);
  if (res.error) {
    combined.push(String(res.error.message || res.error));
  }
  const relevant = combined.filter(
    (line) =>
      line.includes('[FAIL]') ||
      line.includes('[verify]') ||
      line.startsWith('•') ||
      line.includes('error TS')
  );
  const lines = (relevant.length > 0 ? relevant : combined).slice(-15);
  return lines.join('\n') || 'Неизвестная ошибка выполнения npm run verify';
}

async function main() {
  const input = await readHookInput();
  const terminationReason =
    typeof input.terminationReason === 'string' && input.terminationReason
      ? input.terminationReason
      : 'NO_TOOL_CALL';

  // Не блокируем завершение при отмене пользователем, системных ошибках или исчерпании лимитов
  if (terminationReason !== 'NO_TOOL_CALL') {
    allowStop();
    return;
  }

  const repoRoot = resolveRepoRoot(input);
  const res = runVerify(repoRoot);

  if (res.status === 0) {
    allowStop();
    return;
  }

  // Защита от бесконечного цикла: если Stop-хук уже продлевал ход, разрешаем остановиться
  if (input.continuationActive === true) {
    process.stderr.write('[stop-verify] npm run verify still failing after continuation; allowing stop.\n');
    allowStop();
    return;
  }

  const tail = formatFailureTail(res);
  process.stdout.write(
    `${JSON.stringify({
      decision: 'continue',
      reason: `Автопроверка \`npm run verify\` завершилась с ошибкой (exit ${res.status ?? 1}). Исправь ошибки перед завершением:\n${tail}`
    })}\n`
  );
}

await main();
process.exit(0);
