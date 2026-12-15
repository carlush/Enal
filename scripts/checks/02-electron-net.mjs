import fs from 'node:fs';
import path from 'node:path';
import { collectFiles, stripCommentsPreserveLines, toPosixPath } from '../lib/fs-utils.mjs';

export const name = '02-electron-net';

const ELECTRON_EXTENSIONS = new Set(['.ts', '.js', '.mts', '.mjs']);

export async function run({ repoRoot }) {
  const electronDir = path.join(repoRoot, 'electron');
  const files = collectFiles(electronDir, ELECTRON_EXTENSIONS);
  const warnings = [];

  for (const absPath of files) {
    const relPath = toPosixPath(path.relative(repoRoot, absPath));
    const raw = fs.readFileSync(absPath, 'utf8');
    const stripped = stripCommentsPreserveLines(raw);
    const lines = stripped.split(/\r?\n/);

    lines.forEach((line, idx) => {
      const fetchCallRe = /(globalThis|window)\s*\.\s*fetch\s*\(|(?<![A-Za-z0-9_$.])fetch\s*\(/g;
      for (const m of line.matchAll(fetchCallRe)) {
        const before = line.slice(0, m.index);
        if (/\b(?:function|async)\s*$/.test(before)) continue;
        warnings.push(`${relPath}:${idx + 1} — прямой вызов ${m[0].trim()} вместо electronFetch / net.fetch`);
      }

      // Проверяем вызовы <obj>.fetch( где <obj> не net / electron / globalThis / window
      const memberFetchRe = /([A-Za-z_$][\w$]*)\s*\.\s*fetch\s*\(/g;
      for (const m of line.matchAll(memberFetchRe)) {
        const targetObj = m[1];
        if (
          targetObj !== 'net' &&
          targetObj !== 'electron' &&
          targetObj !== 'globalThis' &&
          targetObj !== 'window'
        ) {
          warnings.push(`${relPath}:${idx + 1} — вызов ${targetObj}.fetch( вместо electron.net.fetch`);
        }
      }
    });
  }

  if (warnings.length > 0) {
    return {
      status: 'WARN',
      summary: `Найдены вызовы fetch() без net.fetch (${warnings.length} техдолг)`,
      details: warnings
    };
  }

  return {
    status: 'PASS',
    summary: `Проверено ${files.length} файл. в electron/ — вся сеть через net.fetch / electronFetch`
  };
}
