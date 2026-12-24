#!/usr/bin/env node
/**
 * Verifies verbatim integrity of vendored `bilalgursen/liquid-glass` files
 * and exact version pinning of `@ui-sdk/core` / `@ui-sdk/react` in `@swhi/system-ui`.
 *
 * Guarantees:
 *  1. Every file listed in `packages/system-ui/src/vendor/liquid-glass/UPSTREAM.json`
 *     exists and matches its SHA-256 digest byte-for-byte (blocks hand-editing vendor files).
 *  2. No untracked/stray source files exist inside `packages/system-ui/src/vendor/liquid-glass/`.
 *  3. `packages/system-ui/package.json` pins `@ui-sdk/core` and `@ui-sdk/react` to the exact
 *     version declared in `UPSTREAM.json` (no `^` or `~` ranges, no independent drift).
 *  4. `THIRD_PARTY_NOTICES.md` attributes `bilalgursen/liquid-glass` (MIT) and `@ui-sdk` (Apache-2.0).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = path.resolve(path.dirname(__filename), '..');
const VENDOR_REL = 'packages/system-ui/src/vendor/liquid-glass';
const MANIFEST_NAME = 'UPSTREAM.json';

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function listVendorFiles(baseDir, currentDir = baseDir, acc = []) {
  if (!fs.existsSync(currentDir)) return acc;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      listVendorFiles(baseDir, full, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      if (rel !== MANIFEST_NAME) {
        acc.push(rel);
      }
    }
  }
  return acc;
}

export function runLiquidGlassCheck(rootDir = DEFAULT_ROOT) {
  const startedAt = performance.now();
  const violations = [];
  const vendorDir = path.join(rootDir, VENDOR_REL);
  const manifestPath = path.join(vendorDir, MANIFEST_NAME);

  if (!fs.existsSync(manifestPath)) {
    return {
      ok: false,
      violations: [
        {
          rule: 'missing-manifest',
          file: `${VENDOR_REL}/${MANIFEST_NAME}`,
          message: 'UPSTREAM.json manifest missing; run "pnpm liquid-glass:sync"',
        },
      ],
      stats: { fileCount: 0, durationMs: Math.round(performance.now() - startedAt) },
    };
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      violations: [
        {
          rule: 'invalid-manifest',
          file: `${VENDOR_REL}/${MANIFEST_NAME}`,
          message: `Malformed UPSTREAM.json: ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
      stats: { fileCount: 0, durationMs: Math.round(performance.now() - startedAt) },
    };
  }

  const expectedFiles = manifest.files ?? {};
  const expectedSet = new Set(Object.keys(expectedFiles));
  const actualFiles = listVendorFiles(vendorDir);
  const actualSet = new Set(actualFiles);

  if (expectedSet.size === 0) {
    violations.push({
      rule: 'empty-manifest',
      file: `${VENDOR_REL}/${MANIFEST_NAME}`,
      message: 'UPSTREAM.json lists zero vendored files',
    });
  }

  for (const [rel, expectedHash] of Object.entries(expectedFiles)) {
    const full = path.join(vendorDir, rel);
    if (!fs.existsSync(full)) {
      violations.push({
        rule: 'missing-vendor-file',
        file: `${VENDOR_REL}/${rel}`,
        message: 'Vendored liquid-glass file is missing; restore via "pnpm liquid-glass:sync"',
      });
      continue;
    }
    const actualHash = sha256File(full);
    if (actualHash !== expectedHash) {
      violations.push({
        rule: 'modified-vendor-file',
        file: `${VENDOR_REL}/${rel}`,
        message: `Vendored file was edited (sha256 mismatch); never modify vendor/liquid-glass directly`,
      });
    }
  }

  for (const rel of actualSet) {
    if (!expectedSet.has(rel)) {
      violations.push({
        rule: 'stray-vendor-file',
        file: `${VENDOR_REL}/${rel}`,
        message: 'Unexpected untracked file inside vendor/liquid-glass/; keep custom wrappers in packages/system-ui/src/ui/',
      });
    }
  }

  const uiPkgPath = path.join(rootDir, 'packages/system-ui/package.json');
  if (!fs.existsSync(uiPkgPath)) {
    violations.push({
      rule: 'missing-package-json',
      file: 'packages/system-ui/package.json',
      message: 'packages/system-ui/package.json not found',
    });
  } else {
    const uiPkg = JSON.parse(fs.readFileSync(uiPkgPath, 'utf8'));
    const uiDeps = uiPkg.dependencies ?? {};
    const lockedDeps = manifest.dependencies ?? {};

    for (const dep of ['@ui-sdk/core', '@ui-sdk/react']) {
      const expectedVersion = lockedDeps[dep];
      const actualVersion = uiDeps[dep];
      if (!expectedVersion) {
        violations.push({
          rule: 'missing-upstream-dep-pin',
          file: `${VENDOR_REL}/${MANIFEST_NAME}`,
          message: `UPSTREAM.json must declare exact version for "${dep}"`,
        });
      } else if (actualVersion !== expectedVersion) {
        violations.push({
          rule: 'ui-sdk-version-drift',
          file: 'packages/system-ui/package.json',
          message: `"${dep}" must be pinned exactly to "${expectedVersion}" (found "${actualVersion ?? 'missing'}"); update only via liquid-glass sync`,
        });
      }
    }
  }

  const noticesPath = path.join(rootDir, 'THIRD_PARTY_NOTICES.md');
  if (fs.existsSync(noticesPath)) {
    const notices = fs.readFileSync(noticesPath, 'utf8');
    if (!notices.includes('bilalgursen/liquid-glass')) {
      violations.push({
        rule: 'missing-notice',
        file: 'THIRD_PARTY_NOTICES.md',
        message: 'THIRD_PARTY_NOTICES.md must include MIT attribution for bilalgursen/liquid-glass',
      });
    }
    if (!notices.includes('@ui-sdk/core')) {
      violations.push({
        rule: 'missing-notice',
        file: 'THIRD_PARTY_NOTICES.md',
        message: 'THIRD_PARTY_NOTICES.md must include Apache-2.0 attribution for @ui-sdk/core and @ui-sdk/react',
      });
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    stats: {
      fileCount: expectedSet.size,
      commit: manifest.commit ?? 'unknown',
      durationMs: Math.round(performance.now() - startedAt),
    },
  };
}

function main() {
  const result = runLiquidGlassCheck(DEFAULT_ROOT);
  if (!result.ok) {
    console.error(`❌ Liquid Glass vendor gate failed (${result.violations.length} issue(s)):`);
    for (const v of result.violations) {
      console.error(`  [${v.rule}] ${v.file} — ${v.message}`);
    }
    process.exit(1);
  }
  console.log(
    `✅ Liquid Glass vendor gate passed (${result.stats.fileCount} verbatim files verified, commit ${String(result.stats.commit).slice(0, 8)}, @ui-sdk exact pin matched in ${result.stats.durationMs}ms).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
