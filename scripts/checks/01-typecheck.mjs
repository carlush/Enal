import { spawnSync } from 'node:child_process';

export const name = '01-typecheck';

export async function run({ repoRoot }) {
  const res = spawnSync('npm', ['run', 'typecheck'], {
    cwd: repoRoot,
    shell: process.platform === 'win32',
    encoding: 'utf8'
  });

  if (res.status === 0) {
    return {
      status: 'PASS',
      summary: 'TypeScript (tsc --noEmit) без ошибок'
    };
  }

  const output = `${res.stdout ?? ''}\n${res.stderr ?? ''}`
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);

  return {
    status: 'FAIL',
    summary: `TypeScript завершился с кодом ${res.status ?? 1}`,
    details: output
  };
}
