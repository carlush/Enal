import fs from 'node:fs';
import path from 'node:path';
import { collectFiles, stripCommentsPreserveLines, toPosixPath } from '../lib/fs-utils.mjs';

export const name = '03-core-isolation';

const CORE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs']);
const FORBIDDEN_PACKAGES = ['react', 'react-dom', 'electron'];

function isForbiddenSpecifier(spec) {
  return FORBIDDEN_PACKAGES.some((pkg) => spec === pkg || spec.startsWith(`${pkg}/`));
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

export async function run({ repoRoot }) {
  const coreDir = path.join(repoRoot, 'src', 'core');
  const files = collectFiles(coreDir, CORE_EXTENSIONS);
  const violations = [];

  const importPatterns = [
    /\bfrom\s+(['"])([^'"]+)\1/g,
    /\bimport\s+(['"])([^'"]+)\1/g,
    /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
    /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g
  ];

  for (const absPath of files) {
    const relPath = toPosixPath(path.relative(repoRoot, absPath));
    const raw = fs.readFileSync(absPath, 'utf8');
    const stripped = stripCommentsPreserveLines(raw);

    for (const pattern of importPatterns) {
      for (const m of stripped.matchAll(pattern)) {
        const spec = m[2];
        if (isForbiddenSpecifier(spec)) {
          const line = lineNumberAt(stripped, m.index ?? 0);
          violations.push(`${relPath}:${line} — запрещённый импорт "${spec}" в src/core/`);
        }
      }
    }
  }

  if (violations.length > 0) {
    return {
      status: 'FAIL',
      summary: `Нарушена изоляция ядра src/core/: ${violations.length} импорт(ов)`,
      details: violations
    };
  }

  return {
    status: 'PASS',
    summary: `Проверено ${files.length} файл. в src/core/ — нет импортов react, react-dom, electron`
  };
}
