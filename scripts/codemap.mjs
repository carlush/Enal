/**
 * Автогенератор карты кода (CODEMAP.md) на чистом Node.js (ESM).
 * Сканирует слои проекта без хардкода имён файлов и обновляет CODEMAP.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_IGNORED_DIRS,
  collectFiles,
  stripCommentsPreserveLines,
  toPosixPath
} from './lib/fs-utils.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const SCAN_ROOTS = ['electron', 'src', 'plugins', 'packages', 'shared'];
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.css']);

const LAYER_ORDER = [
  'electron',
  'src/core',
  'src/providers',
  'src/config',
  'src',
  'src/ui',
  'src/ui/context',
  'src/ui/shared',
  'src/ui/desktop',
  'src/ui/mobile',
  'src/ui/utils',
  'plugins',
  'packages',
  'shared'
];

function countLines(content) {
  const normalized = content.replace(/\r\n/g, '\n');
  if (normalized.length === 0) return 0;
  const trimmedTrailing = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  return trimmedTrailing.length === 0 ? 0 : trimmedTrailing.split('\n').length;
}

function cleanCommentLine(raw) {
  return raw
    .replace(/^\s*(?:\/\*+|\*+\/|\/\/|\*)\s*/g, '')
    .replace(/\s*\*\/\s*$/g, '')
    .replace(/^@(?:file|module|description|brief)\s+/i, '')
    .trim();
}

function extractLeadingDescription(content) {
  const trimmed = content.replace(/^\uFEFF/, '').trimStart();

  if (trimmed.startsWith('/*')) {
    const endIdx = trimmed.indexOf('*/');
    if (endIdx !== -1) {
      const block = trimmed.slice(2, endIdx);
      const lines = block
        .split(/\r?\n/)
        .map(cleanCommentLine)
        .filter((line) => line && !line.startsWith('@') && !/^[-=*_]{3,}$/.test(line));
      if (lines.length > 0) {
        return lines[0].length > 110 ? `${lines[0].slice(0, 107)}...` : lines[0];
      }
    }
    return '';
  }

  if (trimmed.startsWith('//')) {
    const lines = [];
    for (const rawLine of trimmed.split(/\r?\n/)) {
      const t = rawLine.trim();
      if (!t.startsWith('//')) break;
      const cleaned = cleanCommentLine(t);
      if (cleaned && !/^(?:eslint|ts-|@ts-)/i.test(cleaned)) {
        lines.push(cleaned);
        break;
      }
    }
    if (lines.length > 0) {
      return lines[0].length > 110 ? `${lines[0].slice(0, 107)}...` : lines[0];
    }
  }

  return '';
}

function extractExports(strippedCode) {
  const exportsList = [];
  const seen = new Set();
  const add = (item) => {
    if (item && !seen.has(item)) {
      seen.add(item);
      exportsList.push(item);
    }
  };

  const declRe =
    /^\s*export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|abstract\s+class|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm;
  for (const m of strippedCode.matchAll(declRe)) {
    add(m[1]);
  }

  let hasNamedDefault = false;
  const namedDefaultDeclRe =
    /^\s*export\s+default\s+(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/gm;
  for (const m of strippedCode.matchAll(namedDefaultDeclRe)) {
    add(`default (${m[1]})`);
    hasNamedDefault = true;
  }

  if (!hasNamedDefault) {
    const namedDefaultIdentRe = /^\s*export\s+default\s+([A-Za-z_$][\w$]*)\s*(?:;|$)/gm;
    for (const m of strippedCode.matchAll(namedDefaultIdentRe)) {
      if (m[1] !== 'function' && m[1] !== 'class' && m[1] !== 'async') {
        add(`default (${m[1]})`);
        hasNamedDefault = true;
      }
    }
  }

  if (!hasNamedDefault && /^\s*export\s+default\b/m.test(strippedCode)) {
    add('default');
  }

  const braceListRe = /^\s*export\s+(?:type\s+)?\{([^}]+)\}(?:\s+from\s+['"][^'"]+['"])?/gm;
  for (const m of strippedCode.matchAll(braceListRe)) {
    const parts = m[1].split(',');
    for (const part of parts) {
      const cleanPart = part.replace(/^\s*type\s+/, '').trim();
      if (!cleanPart) continue;
      const aliasMatch = cleanPart.match(/\bas\s+([A-Za-z_$][\w$]*)$/);
      const name = aliasMatch ? aliasMatch[1] : cleanPart.split(/\s+/)[0];
      if (name && /^[A-Za-z_$][\w$]*$/.test(name)) {
        add(name);
      }
    }
  }

  const starRe =
    /^\s*export\s+(?:type\s+)?\*(?:\s+as\s+([A-Za-z_$][\w$]*))?\s+from\s+['"]([^'"]+)['"]/gm;
  for (const m of strippedCode.matchAll(starRe)) {
    add(m[1] ? `* as ${m[1]} (${m[2]})` : `* (${m[2]})`);
  }

  return exportsList;
}

function extractIpcCalls(strippedCode, relPath) {
  const calls = [];
  const patterns = [
    {
      re: /\bipcMain\.(handle|on|once)\(\s*(['"`])([^'"`]+)\2/g,
      side: 'main',
      kind: (method) => `ipcMain.${method}`
    },
    {
      re: /\.webContents\.send\(\s*(['"`])([^'"`]+)\1/g,
      side: 'main',
      kind: () => 'webContents.send',
      channelGroup: 2
    },
    {
      re: /\bipcRenderer\.(invoke|send|on|once)\(\s*(['"`])([^'"`]+)\2/g,
      side: 'preload',
      kind: (method) => `ipcRenderer.${method}`
    }
  ];

  for (const pat of patterns) {
    for (const match of strippedCode.matchAll(pat.re)) {
      const channel = pat.channelGroup ? match[pat.channelGroup] : match[3];
      const method = pat.channelGroup ? undefined : match[1];
      calls.push({
        channel,
        side: pat.side,
        api: pat.kind(method),
        file: relPath
      });
    }
  }

  return calls;
}

function extractCssRootTokens(strippedCode, relPath) {
  const tokens = [];
  const seen = new Set();
  const rootRe = /:root\s*\{([^}]*)\}/g;
  for (const block of strippedCode.matchAll(rootRe)) {
    const body = block[1];
    const varRe = /(--[A-Za-z0-9_-]+)\s*:\s*([^;]+);/g;
    for (const v of body.matchAll(varRe)) {
      const name = v[1];
      const value = v[2].replace(/\s+/g, ' ').trim();
      if (!seen.has(name)) {
        seen.add(name);
        tokens.push({ name, value, file: relPath });
      }
    }
  }
  return tokens;
}

function collectSourceFiles(repoRoot) {
  const files = [];

  for (const rootDir of SCAN_ROOTS) {
    const absRoot = path.join(repoRoot, rootDir);
    for (const absPath of collectFiles(absRoot, SOURCE_EXTENSIONS, DEFAULT_IGNORED_DIRS)) {
      const ext = path.extname(absPath).toLowerCase();
      const relPath = toPosixPath(path.relative(repoRoot, absPath));
      files.push({ absPath, relPath, ext });
    }
  }

  files.sort((a, b) => a.relPath.localeCompare(b.relPath, 'en'));
  return files;
}

function resolveLayer(relPath) {
  const parts = relPath.split('/');
  if (parts[0] === 'src') {
    if (parts.length === 2) return 'src';
    if (parts[1] === 'ui') {
      return parts.length === 3 ? 'src/ui' : `src/ui/${parts[2]}`;
    }
    return `src/${parts[1]}`;
  }
  return parts[0];
}

function compareLayers(a, b) {
  const idxA = LAYER_ORDER.indexOf(a);
  const idxB = LAYER_ORDER.indexOf(b);
  if (idxA !== -1 && idxB !== -1) return idxA - idxB;
  if (idxA !== -1) return -1;
  if (idxB !== -1) return 1;
  return a.localeCompare(b, 'en');
}

function escapeCell(text) {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function generateCodemap(repoRoot = DEFAULT_ROOT) {
  const sourceFiles = collectSourceFiles(repoRoot);
  const records = [];
  const allIpcCalls = [];
  const allCssTokens = [];

  for (const item of sourceFiles) {
    const raw = fs.readFileSync(item.absPath, 'utf8');
    const lines = countLines(raw);
    const description = extractLeadingDescription(raw);
    const stripped = stripCommentsPreserveLines(raw);
    const exportsList = item.ext === '.css' ? [] : extractExports(stripped);
    const ipcCalls = item.ext === '.css' ? [] : extractIpcCalls(stripped, item.relPath);
    const cssTokens = item.ext === '.css' ? extractCssRootTokens(stripped, item.relPath) : [];

    allIpcCalls.push(...ipcCalls);
    allCssTokens.push(...cssTokens);

    records.push({
      relPath: item.relPath,
      layer: resolveLayer(item.relPath),
      lines,
      description,
      exportsList
    });
  }

  const totalLines = records.reduce((sum, r) => sum + r.lines, 0);

  // Группировка по слоям
  const layerMap = new Map();
  for (const rec of records) {
    if (!layerMap.has(rec.layer)) layerMap.set(rec.layer, []);
    layerMap.get(rec.layer).push(rec);
  }
  const sortedLayers = Array.from(layerMap.keys()).sort(compareLayers);

  // Сводка IPC-контракта
  const ipcMap = new Map();
  for (const call of allIpcCalls) {
    if (!ipcMap.has(call.channel)) {
      ipcMap.set(call.channel, {
        channel: call.channel,
        mainApis: new Set(),
        preloadApis: new Set()
      });
    }
    const entry = ipcMap.get(call.channel);
    const label = `\`${call.api}\` (${call.file})`;
    if (call.side === 'main') entry.mainApis.add(label);
    else entry.preloadApis.add(label);
  }
  const sortedIpc = Array.from(ipcMap.values()).sort((a, b) =>
    a.channel.localeCompare(b.channel, 'en')
  );

  const md = [];
  md.push('# Enal — Карта кода (`CODEMAP.md`)');
  md.push('');
  md.push('> Сгенерировано автоматически командой `npm run codemap`. Не редактируйте вручную.');
  md.push('');
  md.push('## Общая статистика');
  md.push('');
  md.push(
    `- **Исходных файлов**: ${records.length} | **Строк кода**: ${totalLines} | **Слоёв**: ${sortedLayers.length} | **IPC-каналов**: ${sortedIpc.length} | **CSS-токенов (\`:root\`)**: ${allCssTokens.length}`
  );
  md.push(`- **Слои**: ${sortedLayers.map((l) => `\`${l}/\``).join(', ')}`);
  md.push('');

  md.push('## Модули по слоям');
  md.push('');

  for (const layer of sortedLayers) {
    const items = layerMap.get(layer);
    const layerLines = items.reduce((s, r) => s + r.lines, 0);
    md.push(`### \`${layer}/\` (${items.length} файл., ${layerLines} строк)`);
    md.push('');
    md.push('| Файл | Строк | Описание | Экспорты |');
    md.push('| --- | ---: | --- | --- |');
    for (const r of items) {
      const descCell = r.description ? escapeCell(r.description) : '—';
      const exportsCell =
        r.exportsList.length > 0 ? r.exportsList.map((e) => `\`${escapeCell(e)}\``).join(', ') : '—';
      md.push(`| \`${r.relPath}\` | ${r.lines} | ${descCell} | ${exportsCell} |`);
    }
    md.push('');
  }

  md.push('## IPC-контракт (`electron/main.ts` ↔ `electron/preload.ts`)');
  md.push('');
  if (sortedIpc.length === 0) {
    md.push('_IPC-каналы не обнаружены._');
  } else {
    md.push('| Канал | Main (`electron`) | Renderer / Preload |');
    md.push('| --- | --- | --- |');
    for (const row of sortedIpc) {
      const mainCell = row.mainApis.size > 0 ? Array.from(row.mainApis).join('<br>') : '—';
      const preloadCell = row.preloadApis.size > 0 ? Array.from(row.preloadApis).join('<br>') : '—';
      md.push(`| \`${row.channel}\` | ${mainCell} | ${preloadCell} |`);
    }
  }
  md.push('');

  md.push('## CSS-переменные (`:root` токены)');
  md.push('');
  if (allCssTokens.length === 0) {
    md.push('_Токены в `:root` не обнаружены._');
  } else {
    md.push('| Токен | Значение | Файл |');
    md.push('| --- | --- | --- |');
    for (const tok of allCssTokens) {
      md.push(`| \`${tok.name}\` | \`${escapeCell(tok.value)}\` | \`${tok.file}\` |`);
    }
  }
  md.push('');

  const outputPath = path.join(repoRoot, 'CODEMAP.md');
  fs.writeFileSync(outputPath, `${md.join('\n')}`, 'utf8');

  return {
    outputPath,
    filesCount: records.length,
    totalLines,
    layersCount: sortedLayers.length,
    ipcCount: sortedIpc.length,
    cssTokensCount: allCssTokens.length
  };
}

const isCli =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === __filename || process.argv[1].endsWith('codemap.mjs'));

if (isCli) {
  const stats = generateCodemap();
  console.log(
    `[codemap] Обновлён CODEMAP.md: ${stats.filesCount} файл., ${stats.totalLines} строк, ${stats.layersCount} слоёв, ${stats.ipcCount} IPC, ${stats.cssTokensCount} CSS-токенов.`
  );
}
