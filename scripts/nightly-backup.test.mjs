import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), '..');
const NIGHTLY_SCRIPT = path.join(REPO_ROOT, 'scripts/nightly-backup.sh');

describe('scripts/nightly-backup.sh', () => {
  it('prints usage help and validates integer flags', () => {
    const help = execFileSync('bash', [NIGHTLY_SCRIPT, '--help'], { encoding: 'utf8' });
    expect(help).toContain('Usage: scripts/nightly-backup.sh');
    expect(help).toContain('--min-free-mb');

    expect(() =>
      execFileSync('bash', [NIGHTLY_SCRIPT, '--retain-days', 'invalid'], {
        encoding: 'utf8',
        stdio: 'pipe',
      })
    ).toThrow();
  });

  it('fails closed on insufficient disk headroom before touching databases', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-nightly-headroom-'));
    const managedRoot = path.join(tmpRoot, 'SWHI-Managed');
    const outDir = path.join(tmpRoot, 'backups');
    fs.mkdirSync(path.join(managedRoot, 'objects'), { recursive: true });

    try {
      expect(() =>
        execFileSync(
          'bash',
          [
            NIGHTLY_SCRIPT,
            '--managed-root',
            managedRoot,
            '--output-dir',
            outDir,
            '--min-free-mb',
            '999999999',
          ],
          { encoding: 'utf8', stdio: 'pipe' }
        )
      ).toThrow(/Insufficient free disk space/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('runs end-to-end backup, isolated restore verification, and retention with stubbed docker pg client', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-nightly-e2e-'));
    const fakeBin = path.join(tmpRoot, 'bin');
    const managedRoot = path.join(tmpRoot, 'SWHI-Managed');
    const outDir = path.join(tmpRoot, 'backups');
    fs.mkdirSync(fakeBin, { recursive: true });
    fs.mkdirSync(path.join(managedRoot, 'objects', 'ab'), { recursive: true });
    fs.mkdirSync(outDir, { recursive: true });

    const samplePayload = 'SWHI-ENGINEERING-DOC';
    const objRel = 'objects/ab/11111111-1111-4111-8111-111111111111';
    fs.writeFileSync(path.join(managedRoot, objRel), samplePayload);

    // Stub `docker` CLI to emulate pg_dump, pg_restore, and verification psql queries
    const fakeDocker = path.join(fakeBin, 'docker');
    fs.writeFileSync(
      fakeDocker,
      `#!/usr/bin/env bash
set -euo pipefail
# Consume 'exec' and optional '-i' + container name
shift
if [[ "\${1:-}" == "-i" ]]; then shift; fi
shift
TOOL="\${1:-}"
shift

if [[ "$TOOL" == "pg_dump" ]]; then
  echo "PGDMP-MOCK-CONTENT"
  exit 0
fi

if [[ "$TOOL" == "pg_restore" ]]; then
  cat >/dev/null
  exit 0
fi

if [[ "$TOOL" == "psql" ]]; then
  SQL="\${*: -1}"
  if [[ "$SQL" == *"to_regclass('public.fs_blobs')"* ]]; then
    echo "1"
  elif [[ "$SQL" == *"FROM fs_blobs b"* && "$SQL" == *"ORDER BY b.id"* ]]; then
    printf '22222222-2222-4222-8222-222222222222\\twg_oss\\twg_oss:default\\twg-oss/19001\\t\\t20\\tactive\\t0\\n'
  elif [[ "$SQL" == *"DANGLING"* || "$SQL" == *"b.state IN ('deleting', 'deleted')"* ]]; then
    echo "0"
  elif [[ "$SQL" == *"SELECT 'version'"* && "$SQL" == *"LEFT JOIN fs_blobs"* ]]; then
    printf 'version\\t33333333-3333-4333-8333-333333333333\\twg-oss/19001\\t-\\t20\\tstandard\\twg_oss\\tactive\\t1\\n'
  elif [[ "$SQL" == *"FROM fs_resource_links rl"* ]]; then
    echo "0"
  elif [[ "$SQL" == *"SELECT count(*)"* ]]; then
    echo "3"
  fi
  exit 0
fi
exit 0
`,
      { mode: 0o755 }
    );

    try {
      const stdout = execFileSync(
        'bash',
        [
          NIGHTLY_SCRIPT,
          '--pg-container',
          'mock-pg',
          '--managed-root',
          managedRoot,
          '--output-dir',
          outDir,
          '--min-free-mb',
          '1',
          '--retain-days',
          '14',
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${fakeBin}:${process.env.PATH}`,
          },
        }
      );

      expect(stdout).toContain('"status": "PASS"');
      expect(stdout).toContain('"wgOssExternalVersionsVerified": 1');
      const runs = fs.readdirSync(outDir).filter((d) => d.startsWith('nightly-'));
      expect(runs.length).toBe(1);
      const summary = JSON.parse(
        fs.readFileSync(path.join(outDir, runs[0], 'nightly-summary.json'), 'utf8')
      );
      expect(summary.status).toBe('PASS');
      expect(summary.systemBackup.restoredUsers).toBe(3);
      expect(summary.filesVerification.status).toBe('PASS');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
