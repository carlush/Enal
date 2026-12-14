import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('dist-electron');
fs.mkdirSync(outDir, { recursive: true });

export async function buildElectron() {
  await Promise.all([
    build({
      entryPoints: ['electron/main.ts'],
      outfile: 'dist-electron/main.mjs',
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
      sourcemap: true,
      external: ['electron', 'youtubei.js']
    }),
    build({
      entryPoints: ['electron/preload.ts'],
      outfile: 'dist-electron/preload.cjs',
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      sourcemap: true,
      external: ['electron']
    })
  ]);
}

const isCli = import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('build-electron.mjs');
if (isCli) {
  await buildElectron();
  console.log('[enal] Electron main & preload built -> dist-electron/');
}
