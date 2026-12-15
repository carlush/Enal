import fs from 'node:fs';
import path from 'node:path';
import { collectFiles, stripCommentsPreserveLines, toPosixPath } from '../lib/fs-utils.mjs';

export const name = '04-security-lint';

const SCAN_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.json', '.css']);

const TOKEN_PATTERNS = [
  { label: 'Google API key (AIza...)', re: /\bAIza[0-9A-Za-z_-]{8,}/g },
  { label: 'Groq key (gsk_...)', re: /\bgsk_[0-9A-Za-z_-]{8,}/g },
  { label: 'Secret key (sk-...)', re: /\bsk-[A-Za-z0-9_-]{10,}/g },
  { label: 'GitHub PAT (ghp_...)', re: /\bghp_[0-9A-Za-z]{8,}/g }
];

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

export async function run({ repoRoot }) {
  const electronDir = path.join(repoRoot, 'electron');
  const srcDir = path.join(repoRoot, 'src');

  const electronFiles = collectFiles(electronDir, SCAN_EXTENSIONS);
  const srcFiles = collectFiles(srcDir, SCAN_EXTENSIONS);
  const allFiles = [...electronFiles, ...srcFiles];

  const failures = [];

  for (const absPath of allFiles) {
    const relPath = toPosixPath(path.relative(repoRoot, absPath));
    const raw = fs.readFileSync(absPath, 'utf8');

    for (const pat of TOKEN_PATTERNS) {
      for (const m of raw.matchAll(pat.re)) {
        const line = lineNumberAt(raw, m.index ?? 0);
        failures.push(`${relPath}:${line} — обнаружен паттерн секрета: ${pat.label}`);
      }
    }
  }

  for (const absPath of electronFiles) {
    const relPath = toPosixPath(path.relative(repoRoot, absPath));
    const raw = fs.readFileSync(absPath, 'utf8');
    const stripped = stripCommentsPreserveLines(raw);

    for (const m of stripped.matchAll(/\bcontextIsolation\s*:\s*false\b/g)) {
      const line = lineNumberAt(stripped, m.index ?? 0);
      failures.push(`${relPath}:${line} — небезопасная настройка BrowserWindow: contextIsolation: false`);
    }
    for (const m of stripped.matchAll(/\bnodeIntegration\s*:\s*true\b/g)) {
      const line = lineNumberAt(stripped, m.index ?? 0);
      failures.push(`${relPath}:${line} — небезопасная настройка BrowserWindow: nodeIntegration: true`);
    }
  }

  if (failures.length > 0) {
    return {
      status: 'FAIL',
      summary: `Обнаружено нарушений безопасности: ${failures.length}`,
      details: failures
    };
  }

  return {
    status: 'PASS',
    summary: `Проверено ${allFiles.length} файл. (electron/, src/) — секретов нет, contextIsolation/nodeIntegration защищены`
  };
}
