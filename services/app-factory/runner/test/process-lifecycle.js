import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runCommand } from '../dist/build.js';

test('runCommand terminates a long-running child process on AbortSignal cancellation', {
  skip: process.platform !== 'linux' || !existsSync('/usr/local/bin/landlock-exec'),
}, async () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'af-cancel-probe-'));
  mkdirSync(path.join(cwd, '.factory', 'exec-home', 'tmp'), { recursive: true });
  const controller = new AbortController();
  const startedAt = Date.now();
  const timer = setTimeout(() => controller.abort(), 250);
  try {
    const res = await runCommand(
      process.execPath,
      ['-e', 'setInterval(() => {}, 1000)'],
      cwd,
      10_000,
      { signal: controller.signal }
    );
    const elapsed = Date.now() - startedAt;
    assert.notEqual(res.exitCode, 0, 'aborted process must exit non-zero');
    assert.ok(elapsed < 5_000, `expected fast abort termination, got ${elapsed}ms`);
  } finally {
    clearTimeout(timer);
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('runCommand enforces timeoutMs on runaway child process', {
  skip: process.platform !== 'linux' || !existsSync('/usr/local/bin/landlock-exec'),
}, async () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'af-timeout-probe-'));
  mkdirSync(path.join(cwd, '.factory', 'exec-home', 'tmp'), { recursive: true });
  const startedAt = Date.now();
  try {
    const res = await runCommand(
      process.execPath,
      ['-e', 'setInterval(() => {}, 1000)'],
      cwd,
      300
    );
    const elapsed = Date.now() - startedAt;
    assert.equal(res.timedOut, true, 'expected timedOut=true');
    assert.notEqual(res.exitCode, 0, 'timed-out process must exit non-zero');
    assert.ok(elapsed < 5_000, `expected fast timeout termination, got ${elapsed}ms`);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('runCommand succeeds under Landlock when write roots are valid', {
  skip: process.platform !== 'linux' || !existsSync('/usr/local/bin/landlock-exec'),
}, async () => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'af-landlock-run-'));
  mkdirSync(path.join(cwd, '.factory', 'exec-home', 'tmp'), { recursive: true });
  try {
    const res = await runCommand(process.execPath, ['-e', 'console.log("ok")'], cwd, 5_000);
    assert.equal(res.exitCode, 0, res.stderr);
    assert.match(res.stdout, /ok/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
