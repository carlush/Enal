import { generateCodemap } from '../codemap.mjs';

export const name = '06-codemap';

export async function run({ repoRoot }) {
  const stats = generateCodemap(repoRoot);
  return {
    status: 'PASS',
    summary: `CODEMAP.md актуализирован (${stats.filesCount} файл., ${stats.totalLines} строк, ${stats.ipcCount} IPC, ${stats.cssTokensCount} CSS-токенов)`
  };
}
