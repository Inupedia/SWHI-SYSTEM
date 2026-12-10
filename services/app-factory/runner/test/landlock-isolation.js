import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isolatedCommandEnvironment } from '../dist/build.js';

test('Landlock blocks a child process from reading its own procfs environment', {
  skip: process.platform !== 'linux' || !existsSync('/usr/local/bin/landlock-exec'),
}, () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'af-landlock-probe-'));
  const home = path.join(cwd, '.factory', 'exec-home');
  mkdirSync(path.join(home, 'tmp'), { recursive: true });
  try {
    const evidenceFile = path.join(cwd, 'acceptance-criteria.json');
    writeFileSync(evidenceFile, '{"probe":"read-only file access"}', 'utf8');
    const env = isolatedCommandEnvironment(cwd, { readOnlyPaths: [evidenceFile] });
    env.LANDLOCK_PROBE_SECRET = 'must-not-be-readable-from-procfs';
    env.LANDLOCK_PROBE_FILE = evidenceFile;
    const script = `
      const fs = require('node:fs');
      if (fs.readFileSync(process.env.LANDLOCK_PROBE_FILE, 'utf8') !== '{"probe":"read-only file access"}') {
        console.error('allowlisted evidence file was not readable');
        process.exit(40);
      }
      try {
        fs.readFileSync('/proc/self/environ');
        console.error('procfs remained readable');
        process.exit(41);
      } catch (error) {
        if (error.code !== 'EACCES') throw error;
        console.log('procfs denied');
      }
    `;
    const result = spawnSync('/usr/local/bin/landlock-exec', [process.execPath, '-e', script], {
      cwd,
      env,
      encoding: 'utf8',
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
    assert.match(result.stdout, /procfs denied/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
