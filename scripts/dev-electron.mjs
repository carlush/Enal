import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import waitOn from 'wait-on';
import { buildElectron } from './build-electron.mjs';

const require = createRequire(import.meta.url);
const electronPath = require('electron');

const DEV_URL = 'http://localhost:5173';

async function run() {
  await buildElectron();
  console.log('[enal] Waiting for Vite dev server at', DEV_URL);
  await waitOn({ resources: ['http-get://localhost:5173'], timeout: 30000 });
  console.log('[enal] Launching Electron dev window...');

  const child = spawn(String(electronPath), ['.'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: DEV_URL
    }
  });

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

run().catch((err) => {
  console.error('[enal] Dev launcher failed:', err);
  process.exit(1);
});
