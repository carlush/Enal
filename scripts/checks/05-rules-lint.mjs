import fs from 'node:fs';
import path from 'node:path';

export const name = '05-rules-lint';

const ALLOWED_TRIGGERS = new Set(['always_on', 'model_decision', 'glob', 'manual']);

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/);
  if (!match) return null;

  const yamlText = match[1];
  const body = (match[2] ?? '').trim();
  const fields = new Map();
  const invalidKeys = [];

  for (const rawLine of yamlText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const kv = trimmed.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1).trim();
    }
    if (!/^[a-z][a-z0-9_]*$/.test(key)) {
      invalidKeys.push(key);
    }
    fields.set(key, val);
  }

  return { fields, invalidKeys, body };
}

export async function run({ repoRoot }) {
  const rulesDir = path.join(repoRoot, '.agents', 'rules');
  if (!fs.existsSync(rulesDir) || !fs.statSync(rulesDir).isDirectory()) {
    return {
      status: 'FAIL',
      summary: 'Не найдена директория правил .agents/rules/'
    };
  }

  const entries = fs.readdirSync(rulesDir, { withFileTypes: true });
  const errors = [];
  const mdFiles = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      errors.push(`.agents/rules/${entry.name}/ — подпапки запрещены (структура должна быть строго плоской)`);
    } else if (entry.isFile()) {
      if (!entry.name.endsWith('.md')) {
        errors.push(`.agents/rules/${entry.name} — ожидаются только .md файлы`);
      } else {
        mdFiles.push(entry.name);
      }
    }
  }

  mdFiles.sort((a, b) => a.localeCompare(b, 'en'));

  if (mdFiles.length === 0) {
    errors.push('.agents/rules/ не содержит ни одного .md правила');
  }

  for (const file of mdFiles) {
    const relPath = `.agents/rules/${file}`;
    const raw = fs.readFileSync(path.join(rulesDir, file), 'utf8');
    const parsed = parseFrontmatter(raw);

    if (!parsed) {
      errors.push(`${relPath} — отсутствует валидный YAML frontmatter (--- ... ---)`);
      continue;
    }

    if (parsed.invalidKeys.length > 0) {
      errors.push(`${relPath} — ключи frontmatter должны быть в snake_case: ${parsed.invalidKeys.join(', ')}`);
    }

    const trigger = parsed.fields.get('trigger');
    if (!trigger) {
      errors.push(`${relPath} — отсутствует обязательное поле trigger`);
      continue;
    }

    if (!ALLOWED_TRIGGERS.has(trigger)) {
      errors.push(
        `${relPath} — недопустимый trigger "${trigger}" (ожидается always_on | model_decision | glob | manual)`
      );
      continue;
    }

    if (trigger === 'glob') {
      const globs = parsed.fields.get('globs');
      if (!globs) {
        errors.push(`${relPath} — для trigger: glob обязательно непустое поле globs`);
      }
    }

    if (trigger === 'model_decision') {
      const desc = parsed.fields.get('description');
      if (!desc) {
        errors.push(`${relPath} — для trigger: model_decision обязательно непустое поле description`);
      }
    }

    if (!parsed.body) {
      errors.push(`${relPath} — тело правила после frontmatter пустое`);
    }
  }

  if (errors.length > 0) {
    return {
      status: 'FAIL',
      summary: `Ошибки валидации правил (${errors.length})`,
      details: errors
    };
  }

  return {
    status: 'PASS',
    summary: `Проверено ${mdFiles.length} плоских правил в .agents/rules/ — YAML frontmatter и triggers валидны`
  };
}
