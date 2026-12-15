/**
 * Общие утилиты обхода файлов и разбора исходного кода для scripts/codemap.mjs и scripts/checks/*.
 */
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-electron',
  'release',
  'Enal release',
  '.git',
  'build'
]);

export function toPosixPath(p) {
  return p.split(path.sep).join('/');
}

export function collectFiles(rootDir, extensions, ignoredDirs = DEFAULT_IGNORED_DIRS) {
  const results = [];
  if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
    return results;
  }

  function walk(absDir) {
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (ignoredDirs.has(entry.name)) continue;
        walk(path.join(absDir, entry.name));
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!extensions || extensions.has(ext)) {
          results.push(path.join(absDir, entry.name));
        }
      }
    }
  }

  walk(rootDir);
  return results;
}

/**
 * Заменяет комментарии пробелами с сохранением точных номеров строк и строковых литералов.
 */
export function stripCommentsPreserveLines(source) {
  let out = '';
  let i = 0;
  const len = source.length;
  let quote = null;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (quote) {
      out += ch;
      if (ch === '\\') {
        if (i + 1 < len) {
          out += source[i + 1];
          i += 2;
          continue;
        }
      } else if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < len) {
        out += '  ';
        i += 2;
      }
      continue;
    }

    if (ch === '/' && next === '/') {
      out += '  ';
      i += 2;
      while (i < len && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}
