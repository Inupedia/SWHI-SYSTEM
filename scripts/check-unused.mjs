#!/usr/bin/env node
/**
 * Workspace dead-code, unused-dependency & orphan-script gate (`pnpm check:unused`).
 * Uses TypeScript's fast scanner (`ts.preProcessFile`) + shared Git-aware file discovery:
 *  1. unused-dependency: runtime `dependencies` with 0 production imports (accounting for peerDependencies)
 *  2. unreachable-file: non-test `.ts/.tsx` files in workspace `src/` unreachable from production entrypoints
 *  3. orphan-script: root `scripts/*.{mjs,sh}` not wired into package.json, CI, peer scripts, or ops docs
 *  4. orphan-test-suite: top-level `tests/<dir>` not wired into test configs, package.json, CI, or deploy
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { IGNORED_DIR_NAMES, collectRepoFiles, toPosix } from './lib/repo-files.mjs';

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = path.resolve(path.dirname(__filename), '..');
const WORKSPACE_GROUPS = ['apps', 'packages', 'services', 'examples'];

function isTestOrConfigFile(relPosix) {
  const base = path.basename(relPosix);
  return (
    /\.(?:test|spec)\.(?:ts|tsx|js|mjs|cjs)$/.test(relPosix) ||
    relPosix.includes('/__tests__/') ||
    relPosix.includes('/test-utils/') ||
    relPosix.includes('/mocks/') ||
    relPosix.startsWith('tests/') ||
    /^(?:vite|vitest|playwright.*|eslint)\.config\.(?:ts|js|mjs|cjs)$/.test(base)
  );
}

function stripSpecifierQuery(spec) {
  return spec.replace(/[?#].*$/, '');
}

export function extractModuleSpecifiers(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  if (filePath.endsWith('.css')) {
    const specs = [];
    for (const match of text.matchAll(/@import\s+['"]([^'"]+)['"]/g)) {
      specs.push(stripSpecifierQuery(match[1]));
    }
    return specs;
  }

  const info = ts.preProcessFile(text, true, true);
  const specs = [
    ...info.importedFiles.map((x) => stripSpecifierQuery(x.fileName)),
    ...info.referencedFiles.map((x) => stripSpecifierQuery(x.fileName)),
  ];

  for (const match of text.matchAll(/new\s+URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) {
    specs.push(stripSpecifierQuery(match[1]));
  }
  return specs;
}

function resolveInternalImport(srcDir, fromFile, rawSpec) {
  const spec = stripSpecifierQuery(rawSpec);
  let base;
  if (spec.startsWith('@/')) {
    base = path.resolve(srcDir, spec.slice(2));
  } else if (spec.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null;
  }

  base = base.replace(/\.(?:js|mjs|cjs)$/, '');
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.css`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return path.resolve(cand);
    }
  }
  return null;
}

function packageNameFromSpecifier(spec) {
  if (!spec || spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('@/') || spec.startsWith('#') || spec.startsWith('node:')) {
    return null;
  }
  const parts = spec.split('/');
  if (spec.startsWith('@')) {
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
  }
  return parts[0] || null;
}

function expandSatisfiedPeers(rootDir, wsDir, usedPackages) {
  const expanded = new Set(usedPackages);
  for (const pkgName of usedPackages) {
    for (const nmRoot of [path.join(wsDir, 'node_modules'), path.join(rootDir, 'node_modules')]) {
      const depPkgPath = path.join(nmRoot, pkgName, 'package.json');
      if (!fs.existsSync(depPkgPath)) continue;
      try {
        const depPkg = JSON.parse(fs.readFileSync(depPkgPath, 'utf8'));
        for (const peer of Object.keys(depPkg.peerDependencies ?? {})) {
          expanded.add(peer);
        }
      } catch {
        // Ignore unreadable third-party package.json
      }
      break;
    }
  }
  return expanded;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasExactTokenReference(text, token) {
  if (!text || !token) return false;
  return new RegExp(`(?:^|[\\s"'=/])${escapeRegExp(token)}(?:$|[\\s"'])`).test(text);
}

function collectWorkspaces(rootDir) {
  const workspaces = [];
  for (const group of WORKSPACE_GROUPS) {
    const groupDir = path.join(rootDir, group);
    if (!fs.existsSync(groupDir)) continue;
    for (const entry of fs.readdirSync(groupDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = path.resolve(groupDir, entry.name);
      const pkgPath = path.join(dir, 'package.json');
      if (!fs.existsSync(pkgPath)) continue;
      workspaces.push({
        group,
        dir,
        relDir: `${group}/${entry.name}`,
        pkg: JSON.parse(fs.readFileSync(pkgPath, 'utf8')),
      });
    }
  }
  return workspaces;
}

function resolveExportTargetToSrc(wsDir, targetStr) {
  if (!targetStr || typeof targetStr !== 'string') return [];
  const normalized = targetStr.replace(/^\.\//, '');
  const srcMapped = normalized.replace(/^dist\//, 'src/').replace(/\.(?:js|d\.ts)$/, '');
  const candidates = [
    path.resolve(wsDir, normalized),
    path.resolve(wsDir, `${srcMapped}.ts`),
    path.resolve(wsDir, `${srcMapped}.tsx`),
    path.resolve(wsDir, srcMapped, 'index.ts'),
    path.resolve(wsDir, srcMapped, 'index.tsx'),
  ];
  return candidates.filter((c) => fs.existsSync(c) && fs.statSync(c).isFile());
}

export function runUnusedChecks(rootDir = DEFAULT_ROOT) {
  const startedAt = performance.now();
  const violations = [];
  const workspaces = collectWorkspaces(rootDir);
  const repoFiles = collectRepoFiles(rootDir);

  const prodCodeFiles = repoFiles.filter(
    ({ relPosix }) =>
      /\.(?:ts|tsx|js|mjs|cjs|css)$/.test(relPosix) &&
      !relPosix.includes('/generated/') &&
      !isTestOrConfigFile(relPosix)
  );

  const externalWorkspaceSpecs = new Set();
  for (const { fullPath } of prodCodeFiles) {
    for (const spec of extractModuleSpecifiers(fullPath)) {
      if (spec.startsWith('@swhi/')) {
        externalWorkspaceSpecs.add(spec);
      }
    }
  }

  let scannedSourceFiles = 0;
  let checkedDependencies = 0;

  for (const ws of workspaces) {
    const wsPrefix = `${ws.relDir}/`;
    const wsProdFiles = prodCodeFiles.filter(({ relPosix }) => relPosix.startsWith(wsPrefix));

    // 1. Check unused runtime dependencies against production code + satisfied peerDependencies
    const deps = Object.keys(ws.pkg.dependencies ?? {});
    if (deps.length > 0) {
      const directPackages = new Set();
      for (const { fullPath } of wsProdFiles) {
        for (const spec of extractModuleSpecifiers(fullPath)) {
          const pkgName = packageNameFromSpecifier(spec);
          if (pkgName) directPackages.add(pkgName);
        }
      }
      const usedPackages = expandSatisfiedPeers(rootDir, ws.dir, directPackages);
      const htmlPath = path.join(ws.dir, 'index.html');
      const extraRefs =
        JSON.stringify(ws.pkg.scripts ?? {}) +
        (fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '');

      for (const dep of deps) {
        checkedDependencies += 1;
        if (!usedPackages.has(dep) && !hasExactTokenReference(extraRefs, dep)) {
          violations.push({
            rule: 'unused-dependency',
            file: `${ws.relDir}/package.json`,
            message: `Runtime dependency "${dep}" has zero production imports in ${ws.relDir}`,
          });
        }
      }
    }

    // 2. Check unreachable non-test source files inside src/
    const srcDir = path.join(ws.dir, 'src');
    if (!fs.existsSync(srcDir)) continue;

    const srcPrefix = `${ws.relDir}/src/`;
    const prodSrcFiles = repoFiles
      .filter(
        ({ relPosix }) =>
          relPosix.startsWith(srcPrefix) &&
          /\.(?:ts|tsx)$/.test(relPosix) &&
          !relPosix.endsWith('.d.ts') &&
          !relPosix.includes('/generated/') &&
          !relPosix.includes('/vendor/') &&
          !isTestOrConfigFile(relPosix)
      )
      .map(({ fullPath }) => fullPath);

    scannedSourceFiles += prodSrcFiles.length;
    const prodSrcSet = new Set(prodSrcFiles);

    const entrypoints = new Set();
    const pkgMetaStr = JSON.stringify({
      main: ws.pkg.main,
      types: ws.pkg.types,
      bin: ws.pkg.bin,
      scripts: ws.pkg.scripts,
    });
    const indexHtml = fs.existsSync(path.join(ws.dir, 'index.html'))
      ? fs.readFileSync(path.join(ws.dir, 'index.html'), 'utf8')
      : '';

    for (const pf of prodSrcFiles) {
      const rel = toPosix(path.relative(ws.dir, pf));
      const stem = rel.replace(/\.(?:ts|tsx)$/, '');
      const distJs = `${stem.replace(/^src\//, 'dist/')}.js`;
      if (['src/main.tsx', 'src/main.ts', 'src/index.ts', 'src/index.tsx', 'src/server.ts'].includes(rel)) {
        entrypoints.add(pf);
      } else if (
        hasExactTokenReference(pkgMetaStr, rel) ||
        hasExactTokenReference(pkgMetaStr, distJs) ||
        hasExactTokenReference(indexHtml, rel)
      ) {
        entrypoints.add(pf);
      }
    }

    // Only shared library workspaces (`packages/*`) expose public `exports` entrypoints
    if (ws.group === 'packages' && ws.pkg.exports) {
      const exportsMap = ws.pkg.exports;
      if (typeof exportsMap === 'string') {
        for (const hit of resolveExportTargetToSrc(ws.dir, exportsMap)) entrypoints.add(hit);
      } else if (typeof exportsMap === 'object') {
        for (const [subpath, rawTarget] of Object.entries(exportsMap)) {
          const targetStr =
            typeof rawTarget === 'string'
              ? rawTarget
              : (rawTarget?.import ?? rawTarget?.default ?? rawTarget?.types ?? '');
          if (!targetStr) continue;

          if (targetStr.includes('*')) {
            const specPrefix = subpath.replace(/^\./, ws.pkg.name).replace(/\*$/, '');
            const [dirPart, extPart = ''] = targetStr.replace(/^\.\//, '').split('*');
            for (const extSpec of externalWorkspaceSpecs) {
              if (extSpec.startsWith(specPrefix)) {
                const wildcardValue = extSpec.slice(specPrefix.length);
                for (const hit of resolveExportTargetToSrc(
                  ws.dir,
                  `./${dirPart}${wildcardValue}${extPart}`
                )) {
                  entrypoints.add(hit);
                }
              }
            }
          } else {
            for (const hit of resolveExportTargetToSrc(ws.dir, targetStr)) {
              entrypoints.add(hit);
            }
          }
        }
      }
    }

    const visited = new Set(entrypoints);
    const queue = [...entrypoints];
    while (queue.length > 0) {
      const current = queue.shift();
      if (!fs.existsSync(current)) continue;
      for (const spec of extractModuleSpecifiers(current)) {
        const resolved = resolveInternalImport(srcDir, current, spec);
        if (resolved && !visited.has(resolved) && prodSrcSet.has(resolved)) {
          visited.add(resolved);
          queue.push(resolved);
        }
      }
    }

    for (const pf of prodSrcFiles) {
      if (!visited.has(pf)) {
        violations.push({
          rule: 'unreachable-file',
          file: toPosix(path.relative(rootDir, pf)),
          message: `Unreachable from any production entrypoint or consumed package export in ${ws.relDir}`,
        });
      }
    }
  }

  // 3. Check orphan root scripts in scripts/*.{mjs,sh}
  const rootScripts = repoFiles.filter(
    ({ relPosix }) =>
      /^scripts\/[^/]+\.(?:mjs|sh)$/.test(relPosix) && !relPosix.endsWith('.test.mjs')
  );
  const refCorpusFiles = repoFiles.filter(
    ({ relPosix }) =>
      relPosix === 'package.json' ||
      /^\.github\/workflows\/.*\.ya?ml$/.test(relPosix) ||
      /^docs\/ops\/.*\.md$/.test(relPosix)
  );
  const allScriptFiles = repoFiles.filter(
    ({ relPosix }) =>
      relPosix.startsWith('scripts/') &&
      /\.(?:mjs|sh)$/.test(relPosix) &&
      !relPosix.endsWith('.test.mjs')
  );
  const baseRefCorpus = refCorpusFiles.map((f) => fs.readFileSync(f.fullPath, 'utf8')).join('\n');

  for (const { relPosix } of rootScripts) {
    const baseName = path.basename(relPosix);
    const peerCorpus = allScriptFiles
      .filter((f) => f.relPosix !== relPosix)
      .map((f) => fs.readFileSync(f.fullPath, 'utf8'))
      .join('\n');

    if (!baseRefCorpus.includes(relPosix) && !peerCorpus.includes(baseName)) {
      violations.push({
        rule: 'orphan-script',
        file: relPosix,
        message: `Root script "${relPosix}" is not referenced by package.json, CI workflows, peer scripts, or docs/ops/`,
      });
    }
  }

  // 4. Check orphan top-level test suites in tests/*
  const testsDir = path.join(rootDir, 'tests');
  if (fs.existsSync(testsDir)) {
    const suiteCorpus = repoFiles
      .filter(
        ({ relPosix }) =>
          relPosix === 'package.json' ||
          /^playwright.*\.config\.ts$/.test(relPosix) ||
          /^\.github\/workflows\/.*\.ya?ml$/.test(relPosix) ||
          /^scripts\/deploy\/.*\.(?:sh|mjs)$/.test(relPosix)
      )
      .map((f) => fs.readFileSync(f.fullPath, 'utf8'))
      .join('\n');

    for (const entry of fs.readdirSync(testsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || IGNORED_DIR_NAMES.has(entry.name)) continue;
      const rel = `tests/${entry.name}`;
      if (!suiteCorpus.includes(rel)) {
        violations.push({
          rule: 'orphan-test-suite',
          file: rel,
          message: `Test directory "${rel}" is not wired into package.json, playwright config, CI, or deploy scripts`,
        });
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    stats: {
      workspaceCount: workspaces.length,
      scannedSourceFiles,
      checkedDependencies,
      checkedScripts: rootScripts.length,
      durationMs: Math.round(performance.now() - startedAt),
    },
  };
}

function main() {
  const result = runUnusedChecks(DEFAULT_ROOT);
  if (!result.ok) {
    console.error(`❌ Unused code & dependency gate failed (${result.violations.length} issue(s)):`);
    for (const v of result.violations) {
      console.error(`  [${v.rule}] ${v.file} — ${v.message}`);
    }
    process.exit(1);
  }

  const { workspaceCount, scannedSourceFiles, checkedDependencies, checkedScripts, durationMs } =
    result.stats;
  console.log(
    `✅ Unused gate passed (${scannedSourceFiles} non-test src files, ${checkedDependencies} runtime deps across ${workspaceCount} packages, ${checkedScripts} root scripts verified in ${durationMs}ms).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
