import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runUnusedChecks } from './check-unused.mjs';

const tempDirs = [];

function createFixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-check-unused-'));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('runUnusedChecks', () => {
  it('passes when all files, wildcard subpath exports, peerDependencies, Vite ?worker imports, and scripts are reachable', () => {
    const root = createFixture({
      'package.json': JSON.stringify({
        scripts: {
          'check:unused': 'node scripts/check-unused.mjs',
        },
      }),
      'playwright.config.ts': "export default { testDir: './tests/e2e' };\n",
      'scripts/check-unused.mjs': '// active gate\n',
      'tests/e2e/smoke.spec.ts': '// active e2e\n',
      'node_modules/@animate-ui/react/package.json': JSON.stringify({
        name: '@animate-ui/react',
        peerDependencies: { '@base-ui/react': '^1.8.0' },
      }),
      'packages/system-ui/package.json': JSON.stringify({
        name: '@swhi/system-ui',
        exports: {
          '.': './src/index.ts',
          './magicui/*': './src/magicui/*.tsx',
        },
        dependencies: {
          clsx: '^2.1.0',
          '@animate-ui/react': '^2.4.6',
          '@base-ui/react': '^1.9.0',
        },
      }),
      'packages/system-ui/src/index.ts': "export { Button } from './ui/button';\n",
      'packages/system-ui/src/ui/button.tsx':
        "import clsx from 'clsx';\nimport '@animate-ui/react/primitives/base-ui/drawer';\nexport const Button = () => clsx('btn');\n",
      'packages/system-ui/src/magicui/sparkle.tsx': 'export const Sparkle = () => null;\n',
      'apps/demo/package.json': JSON.stringify({
        name: '@swhi/demo',
        dependencies: {
          '@swhi/system-ui': 'workspace:*',
        },
      }),
      'apps/demo/src/main.tsx':
        "import { Button } from '@swhi/system-ui';\nimport { Sparkle } from '@swhi/system-ui/magicui/sparkle';\nimport WorkerCtor from './render.worker?worker';\nimport { helper } from '@/utils/helper';\nconsole.log(Button, Sparkle, WorkerCtor, helper);\n",
      'apps/demo/src/render.worker.ts': 'export const w = 1;\n',
      'apps/demo/src/utils/helper.ts': 'export const helper = 42;\n',
    });

    const result = runUnusedChecks(root);
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it('ignores fake exports on private apps/services and avoids prefix collisions on script names', () => {
    const root = createFixture({
      'package.json': JSON.stringify({
        scripts: { 'check:unused': 'node scripts/check-unused.mjs' },
      }),
      'scripts/check-unused.mjs': '// active\n',
      'apps/leaf/package.json': JSON.stringify({
        name: '@swhi/leaf',
        exports: { './fake': './src/unwired.ts' },
      }),
      'apps/leaf/src/main.tsx': 'console.log("ok");\n',
      'apps/leaf/src/unwired.ts': 'export const unwired = true;\n',
      'services/api/package.json': JSON.stringify({
        name: '@swhi/api',
        scripts: { migrate: 'tsx src/scripts/migrate-v2.ts' },
      }),
      'services/api/src/server.ts': 'console.log("srv");\n',
      'services/api/src/scripts/migrate.ts': 'console.log("old");\n',
      'services/api/src/scripts/migrate-v2.ts': 'console.log("new");\n',
    });

    const result = runUnusedChecks(root);
    expect(result.ok).toBe(false);
    const files = new Set(result.violations.map((v) => `${v.rule}:${v.file}`));
    expect(files.has('unreachable-file:apps/leaf/src/unwired.ts')).toBe(true);
    expect(files.has('unreachable-file:services/api/src/scripts/migrate.ts')).toBe(true);
    expect(files.has('unreachable-file:services/api/src/scripts/migrate-v2.ts')).toBe(false);
  });

  it('catches unused dependencies, unreachable files (even if unit-tested), unconsumed wildcard exports, orphan scripts, and orphan test suites', () => {
    const root = createFixture({
      'package.json': JSON.stringify({
        scripts: {
          'check:unused': 'node scripts/check-unused.mjs',
        },
      }),
      'scripts/check-unused.mjs': '// active\n',
      'scripts/leftover-scratch.mjs': '// orphan script\n',
      'tests/abandoned-suite/old.test.ts': '// orphan suite\n',
      'packages/system-ui/package.json': JSON.stringify({
        name: '@swhi/system-ui',
        exports: {
          '.': './src/index.ts',
          './magicui/*': './src/magicui/*.tsx',
        },
        dependencies: {
          '@base-ui/react': '^1.0.0',
        },
      }),
      'packages/system-ui/src/index.ts': 'export const ok = true;\n',
      'packages/system-ui/src/magicui/unused-card.tsx': 'export const UnusedCard = () => null;\n',
      'apps/demo/package.json': JSON.stringify({ name: '@swhi/demo' }),
      'apps/demo/src/main.tsx': 'console.log("boot");\n',
      'apps/demo/src/dead-feature.ts': 'export const dead = 1;\n',
      'apps/demo/src/dead-feature.test.ts':
        "import { dead } from './dead-feature';\nconsole.log(dead);\n",
    });

    const result = runUnusedChecks(root);
    expect(result.ok).toBe(false);

    const byRule = new Map(result.violations.map((v) => [`${v.rule}:${v.file}`, v]));
    expect(byRule.has('unused-dependency:packages/system-ui/package.json')).toBe(true);
    expect(
      byRule.has('unreachable-file:packages/system-ui/src/magicui/unused-card.tsx')
    ).toBe(true);
    expect(byRule.has('unreachable-file:apps/demo/src/dead-feature.ts')).toBe(true);
    expect(byRule.has('orphan-script:scripts/leftover-scratch.mjs')).toBe(true);
    expect(byRule.has('orphan-test-suite:tests/abandoned-suite')).toBe(true);
  });
});
