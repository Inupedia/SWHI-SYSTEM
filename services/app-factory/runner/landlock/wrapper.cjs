#!/usr/bin/env node
// SDK dshBin shim: start the real DSH runtime under the Landlock exec helper.
/* eslint-disable @typescript-eslint/no-require-imports */
const { spawn } = require('node:child_process');

const real = process.env.FACTORY_REAL_DSH_BIN || '/app/node_modules/@deepseek-ai/dsh/lib/bin.js';
const helper = process.env.FACTORY_LANDLOCK_EXEC || '/usr/local/bin/landlock-exec';
const child = spawn(helper, [process.execPath, real, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
  cwd: process.cwd(),
});
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    try { child.kill(signal); } catch { /* ignore */ }
  });
}
child.on('error', (error) => {
  console.error('[landlock-wrapper]', error.message);
  process.exit(126);
});
child.on('exit', (code, signal) => {
  if (signal) {
    try { process.kill(process.pid, signal); } catch { process.exit(1); }
  } else {
    process.exit(code ?? 1);
  }
});
