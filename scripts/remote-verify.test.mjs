import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), '..');
const REMOTE_VERIFY_SCRIPT = path.join(REPO_ROOT, 'scripts/remote-verify.sh');

function withTempDeployEnv(content, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-remote-verify-'));
  const envFile = path.join(dir, '.env.deploy.test');
  fs.writeFileSync(envFile, content, 'utf8');
  try {
    return fn(envFile, dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('scripts/remote-verify.sh', () => {
  it('prints usage help and rejects unknown modes', () => {
    const help = execFileSync('bash', [REMOTE_VERIFY_SCRIPT, '--help'], { encoding: 'utf8' });
    expect(help).toContain('pnpm test:remote');
    expect(help).toContain('pnpm check:remote');

    expect(() =>
      execFileSync('bash', [REMOTE_VERIFY_SCRIPT, 'unknown-mode'], {
        encoding: 'utf8',
        stdio: 'pipe',
      })
    ).toThrow(/Unknown mode/);
  });

  it('enforces isolation guard so SWHI_REMOTE_CI_DIR never overlaps live SWHI_REMOTE_DIR', () => {
    withTempDeployEnv(
      [
        'SWHI_DEPLOY_HOST=test-host',
        'SWHI_REMOTE_DIR=/srv/swhi-system',
        'SWHI_REMOTE_CI_DIR=/srv/swhi-system',
      ].join('\n'),
      (envFile) => {
        expect(() =>
          execFileSync('bash', [REMOTE_VERIFY_SCRIPT, 'test', '--dry-run'], {
            encoding: 'utf8',
            stdio: 'pipe',
            env: { ...process.env, SWHI_DEPLOY_ENV_FILE: envFile },
          })
        ).toThrow(/Safety guard: SWHI_REMOTE_CI_DIR/);
      }
    );

    withTempDeployEnv(
      [
        'SWHI_DEPLOY_HOST=test-host',
        'SWHI_REMOTE_DIR=/srv/swhi-system',
        'SWHI_REMOTE_CI_DIR=/srv/swhi-system/nested-ci',
      ].join('\n'),
      (envFile) => {
        expect(() =>
          execFileSync('bash', [REMOTE_VERIFY_SCRIPT, 'test', '--dry-run'], {
            encoding: 'utf8',
            stdio: 'pipe',
            env: { ...process.env, SWHI_DEPLOY_ENV_FILE: envFile },
          })
        ).toThrow(/Safety guard: SWHI_REMOTE_CI_DIR/);
      }
    );
  });

  it('resolves isolated default CI directory, package filters, script routing, and full check gates', () => {
    withTempDeployEnv(
      ['SWHI_DEPLOY_HOST=ci-box', 'SWHI_REMOTE_DIR=/srv/swhi-system/'].join('\n'),
      (envFile) => {
        const baseEnv = {
          ...process.env,
          SWHI_DEPLOY_ENV_FILE: envFile,
          SWHI_REMOTE_CI_DIR: '',
          SWHI_REMOTE_TEST_CONCURRENCY: '8',
        };
        delete baseEnv.SWHI_REMOTE_CI_DIR;

        // 1. Bare package positional target translates to turbo --filter + isolated PG enabled
        const pkgTest = execFileSync(
          'bash',
          [REMOTE_VERIFY_SCRIPT, 'test', '@swhi/ai-api', '--dry-run'],
          { encoding: 'utf8', env: baseEnv }
        );
        expect(pkgTest).toContain('REMOTE_CI_DIR=/srv/swhi-system-ci');
        expect(pkgTest).toContain('NEEDS_PG=1');
        expect(pkgTest).toContain('turbo run test --concurrency=8 --filter=@swhi/ai-api');

        // 2. Root script test target skips PG by default and invokes vitest directly
        const scriptTest = execFileSync(
          'bash',
          [REMOTE_VERIFY_SCRIPT, 'test', 'scripts/check-docs.test.mjs', '--dry-run'],
          { encoding: 'utf8', env: baseEnv }
        );
        expect(scriptTest).toContain('NEEDS_PG=0');
        expect(scriptTest).toContain('pnpm exec vitest run scripts/check-docs.test.mjs');

        // 3. Full check mode enables PG + clean-dist + optional E2E
        const fullCheck = execFileSync(
          'bash',
          [REMOTE_VERIFY_SCRIPT, 'check', '--with-e2e', '--dry-run'],
          { encoding: 'utf8', env: baseEnv }
        );
        expect(fullCheck).toContain('NEEDS_PG=1');
        expect(fullCheck).toContain('NEEDS_E2E=1');
        expect(fullCheck).toContain('CLEAN_DIST=1');
        expect(fullCheck).toContain('pnpm check:static && pnpm lint && pnpm typecheck');
        expect(fullCheck).toContain('playwright test');

        // 4. Exec mode preserves quoted passthrough commands
        const execOut = execFileSync(
          'bash',
          [
            REMOTE_VERIFY_SCRIPT,
            'exec',
            '--with-pg',
            '--dry-run',
            '--',
            'pnpm',
            '--filter',
            '@swhi/file-api',
            'exec',
            'vitest',
            'run',
            'src/file-api.pg.test.ts',
          ],
          { encoding: 'utf8', env: baseEnv }
        );
        expect(execOut).toContain('NEEDS_PG=1');
        expect(execOut).toContain(
          'CMD=pnpm --filter @swhi/file-api exec vitest run src/file-api.pg.test.ts'
        );
      }
    );
  });
});
