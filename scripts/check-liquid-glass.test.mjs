import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runLiquidGlassCheck } from './check-liquid-glass.mjs';

const tempDirs = [];

function createFixture({
  fileContent = 'export const x = 1;\n',
  uiSdkVersion = '0.1.0-beta.13',
  pkgUiSdkVersion = '0.1.0-beta.13',
  extraFile = null,
  includeNotices = true,
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-lg-check-'));
  tempDirs.push(root);

  const vendorDir = path.join(root, 'packages/system-ui/src/vendor/liquid-glass');
  fs.mkdirSync(vendorDir, { recursive: true });
  fs.writeFileSync(path.join(vendorDir, 'engine.ts'), fileContent, 'utf8');
  if (extraFile) {
    fs.writeFileSync(path.join(vendorDir, extraFile), '// stray\n', 'utf8');
  }

  const hash = crypto.createHash('sha256').update(fileContent, 'utf8').digest('hex');
  fs.writeFileSync(
    path.join(vendorDir, 'UPSTREAM.json'),
    JSON.stringify(
      {
        repo: 'https://github.com/bilalgursen/liquid-glass',
        commit: '38ed8b9b2792e80cc6878230f395318a9c1d4d61',
        license: 'MIT',
        syncedAt: '2026-12-24',
        dependencies: {
          '@ui-sdk/core': uiSdkVersion,
          '@ui-sdk/react': uiSdkVersion,
        },
        files: { 'engine.ts': hash },
      },
      null,
      2
    ),
    'utf8'
  );

  fs.writeFileSync(
    path.join(root, 'packages/system-ui/package.json'),
    JSON.stringify({
      name: '@swhi/system-ui',
      dependencies: {
        '@ui-sdk/core': pkgUiSdkVersion,
        '@ui-sdk/react': pkgUiSdkVersion,
      },
    }),
    'utf8'
  );

  if (includeNotices) {
    fs.writeFileSync(
      path.join(root, 'THIRD_PARTY_NOTICES.md'),
      'bilalgursen/liquid-glass\n@ui-sdk/core\n',
      'utf8'
    );
  }
  return root;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('check-liquid-glass gate', () => {
  it('passes when vendor files match sha256 and @ui-sdk versions are exact pins', () => {
    const root = createFixture();
    const res = runLiquidGlassCheck(root);
    expect(res.ok).toBe(true);
    expect(res.violations).toEqual([]);
  });

  it('fails when a vendored file is hand-edited', () => {
    const root = createFixture();
    fs.appendFileSync(
      path.join(root, 'packages/system-ui/src/vendor/liquid-glass/engine.ts'),
      '// patched\n'
    );
    const res = runLiquidGlassCheck(root);
    expect(res.ok).toBe(false);
    expect(res.violations.some((v) => v.rule === 'modified-vendor-file')).toBe(true);
  });

  it('fails when @ui-sdk uses a caret range or drifts from UPSTREAM.json', () => {
    const root = createFixture({ pkgUiSdkVersion: '^0.1.0-beta.13' });
    const res = runLiquidGlassCheck(root);
    expect(res.ok).toBe(false);
    expect(res.violations.filter((v) => v.rule === 'ui-sdk-version-drift')).toHaveLength(2);
  });

  it('fails when an untracked stray file is added into vendor/liquid-glass', () => {
    const root = createFixture({ extraFile: 'custom.ts' });
    const res = runLiquidGlassCheck(root);
    expect(res.ok).toBe(false);
    expect(res.violations.some((v) => v.rule === 'stray-vendor-file')).toBe(true);
  });
});
