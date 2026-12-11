import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isolatedCommandEnvironment } from '../dist/build.js';
import { DSH_LANDLOCK_READ_ROOTS } from '../dist/dsh.js';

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
    // Exercise the actual agent read policy, not the trusted build policy which
    // intentionally allows /proc for Vitest worker teardown.
    env.FACTORY_LANDLOCK_RO = [...DSH_LANDLOCK_READ_ROOTS, evidenceFile].join(':');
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

test('NEG-06: Landlock blocks cross-job reads/writes and protects read-only reviewer/frozen inputs', {
  skip: process.platform !== 'linux' || !existsSync('/usr/local/bin/landlock-exec'),
}, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'af-neg06-root-'));
  const jobAWorkspace = path.join(root, 'job-a', 'workspace');
  const jobAHome = path.join(jobAWorkspace, '.factory', 'exec-home');
  const jobAFrozen = path.join(root, 'job-a', 'artifacts', 'frozen-criteria.json');
  const jobBWorkspace = path.join(root, 'job-b', 'workspace');
  const jobBArtifact = path.join(root, 'job-b', 'artifacts', 'evidence.json');
  const jobBDshHome = path.join(root, 'job-b', 'dsh-home', 'session.json');
  mkdirSync(path.join(jobAHome, 'tmp'), { recursive: true });
  mkdirSync(path.dirname(jobAFrozen), { recursive: true });
  mkdirSync(jobBWorkspace, { recursive: true });
  mkdirSync(path.dirname(jobBArtifact), { recursive: true });
  mkdirSync(path.dirname(jobBDshHome), { recursive: true });
  try {
    const jobBSecret = path.join(jobBWorkspace, 'secret.txt');
    writeFileSync(jobAFrozen, '{"frozen":true}', 'utf8');
    writeFileSync(jobBSecret, 'peer-job-secret', 'utf8');
    writeFileSync(jobBArtifact, '{"peer":"artifact"}', 'utf8');
    writeFileSync(jobBDshHome, '{"peer":"session"}', 'utf8');

    const env = isolatedCommandEnvironment(jobAWorkspace, { readOnlyPaths: [jobAFrozen] });
    env.NEG06_FROZEN = jobAFrozen;
    env.NEG06_PEER_WORKSPACE = jobBSecret;
    env.NEG06_PEER_ARTIFACT = jobBArtifact;
    env.NEG06_PEER_DSH = jobBDshHome;
    const script = `
      const fs = require('node:fs');
      const assertDenied = (label, fn) => {
        try {
          fn();
          console.error('unexpected access allowed: ' + label);
          process.exit(50);
        } catch (error) {
          if (error.code !== 'EACCES') {
            console.error('unexpected error for ' + label + ': ' + error.code);
            process.exit(51);
          }
        }
      };

      // Allowed: own frozen criteria is readable
      if (fs.readFileSync(process.env.NEG06_FROZEN, 'utf8') !== '{"frozen":true}') {
        process.exit(52);
      }
      // Denied: own frozen criteria is NOT writable
      assertDenied('write-frozen', () => fs.writeFileSync(process.env.NEG06_FROZEN, '{"tampered":true}'));
      // Denied: peer job workspace, artifacts, and dsh-home are neither readable nor writable
      assertDenied('read-peer-workspace', () => fs.readFileSync(process.env.NEG06_PEER_WORKSPACE, 'utf8'));
      assertDenied('write-peer-workspace', () => fs.writeFileSync(process.env.NEG06_PEER_WORKSPACE, 'pwned'));
      assertDenied('read-peer-artifact', () => fs.readFileSync(process.env.NEG06_PEER_ARTIFACT, 'utf8'));
      assertDenied('read-peer-dsh', () => fs.readFileSync(process.env.NEG06_PEER_DSH, 'utf8'));
      console.log('NEG-06 cross-job and read-only isolation verified');
    `;
    const result = spawnSync('/usr/local/bin/landlock-exec', [process.execPath, '-e', script], {
      cwd: jobAWorkspace,
      env,
      encoding: 'utf8',
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, `${result.stderr}\n${result.stdout}`);
    assert.match(result.stdout, /NEG-06 cross-job and read-only isolation verified/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
