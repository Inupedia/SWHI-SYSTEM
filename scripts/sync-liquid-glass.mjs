#!/usr/bin/env node
/**
 * Syncs `bilalgursen/liquid-glass` components byte-for-byte into
 * `packages/system-ui/src/vendor/liquid-glass/` and records `UPSTREAM.json`
 * (commit, locked `@ui-sdk/*` versions, and SHA-256 digests of every vendored file).
 *
 * Usage:
 *   node scripts/sync-liquid-glass.mjs --from-dir /path/to/liquid-glass
 *   node scripts/sync-liquid-glass.mjs [--from-registry https://liquidglass.onemorethink.dev/r/liquid-glass.json]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const VENDOR_DIR = path.join(ROOT, 'packages/system-ui/src/vendor/liquid-glass');
const DEFAULT_REGISTRY_URL = 'https://liquidglass.onemorethink.dev/r/liquid-glass.json';
const UPSTREAM_REPO = 'https://github.com/bilalgursen/liquid-glass';

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function parseArgs(argv) {
  const opts = { fromDir: null, fromRegistry: null, commit: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--from-dir' && argv[i + 1]) {
      opts.fromDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--from-registry' && argv[i + 1]) {
      opts.fromRegistry = argv[i + 1];
      i += 1;
    } else if (arg === '--commit' && argv[i + 1]) {
      opts.commit = argv[i + 1];
      i += 1;
    }
  }
  return opts;
}

function collectFilesRecursively(baseDir, currentDir = baseDir, acc = []) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursively(baseDir, full, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      acc.push({ rel, full });
    }
  }
  return acc;
}

function extractLockedUiSdkDeps(pkgDeps) {
  const locked = {};
  for (const name of ['@ui-sdk/core', '@ui-sdk/react']) {
    const raw = pkgDeps?.[name];
    if (typeof raw === 'string' && raw.trim().length > 0) {
      locked[name] = raw.trim().replace(/^[~^]/, '');
    }
  }
  return locked;
}

async function loadFromLocalDir(repoDir, explicitCommit) {
  const componentsDir = path.join(repoDir, 'src/components/liquid-glass');
  if (!fs.existsSync(componentsDir)) {
    throw new Error(`Missing src/components/liquid-glass inside ${repoDir}`);
  }
  const pkgPath = path.join(repoDir, 'package.json');
  const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')) : {};
  let commit = explicitCommit;
  if (!commit) {
    try {
      commit = execFileSync('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    } catch {
      commit = 'unknown';
    }
  }
  const files = new Map();
  for (const { rel, full } of collectFilesRecursively(componentsDir)) {
    files.set(rel, fs.readFileSync(full));
  }
  return {
    commit,
    registryUrl: DEFAULT_REGISTRY_URL,
    dependencies: extractLockedUiSdkDeps(pkg.dependencies),
    files,
  };
}

async function loadFromRegistry(registryUrl, explicitCommit) {
  const response = await fetch(registryUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch registry ${registryUrl}: HTTP ${response.status}`);
  }
  const manifest = await response.json();
  const files = new Map();
  const prefix = 'src/components/liquid-glass/';
  for (const item of manifest.files ?? []) {
    if (typeof item.path !== 'string' || typeof item.content !== 'string') continue;
    const rel = item.path.startsWith(prefix) ? item.path.slice(prefix.length) : item.path;
    files.set(rel, Buffer.from(item.content, 'utf8'));
  }
  const deps = {};
  for (const spec of manifest.dependencies ?? []) {
    const match = typeof spec === 'string' ? spec.match(/^(@ui-sdk\/(?:core|react))@(.+)$/) : null;
    if (match) {
      deps[match[1]] = match[2].replace(/^[~^]/, '');
    }
  }
  return {
    commit: explicitCommit ?? 'registry',
    registryUrl,
    dependencies: deps,
    files,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const payload = opts.fromDir
    ? await loadFromLocalDir(opts.fromDir, opts.commit)
    : await loadFromRegistry(opts.fromRegistry ?? DEFAULT_REGISTRY_URL, opts.commit);

  if (payload.files.size === 0) {
    throw new Error('No liquid-glass source files found in upstream source.');
  }
  if (!payload.dependencies['@ui-sdk/core'] || !payload.dependencies['@ui-sdk/react']) {
    throw new Error('Upstream source did not declare exact @ui-sdk/core and @ui-sdk/react versions.');
  }

  fs.rmSync(VENDOR_DIR, { recursive: true, force: true });
  fs.mkdirSync(VENDOR_DIR, { recursive: true });

  const digests = {};
  const sortedPaths = [...payload.files.keys()].sort((a, b) => a.localeCompare(b));
  for (const rel of sortedPaths) {
    const buf = payload.files.get(rel);
    const outPath = path.join(VENDOR_DIR, rel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    digests[rel] = sha256(buf);
  }

  const upstreamMeta = {
    repo: UPSTREAM_REPO,
    registryUrl: payload.registryUrl,
    commit: payload.commit,
    license: 'MIT',
    syncedAt: new Date().toISOString().slice(0, 10),
    dependencies: payload.dependencies,
    files: digests,
  };

  fs.writeFileSync(
    path.join(VENDOR_DIR, 'UPSTREAM.json'),
    `${JSON.stringify(upstreamMeta, null, 2)}\n`,
    'utf8'
  );

  console.log(
    `✅ Synced ${sortedPaths.length} verbatim files into packages/system-ui/src/vendor/liquid-glass/ (commit: ${payload.commit}, @ui-sdk: ${payload.dependencies['@ui-sdk/react']}).`
  );
}

main().catch((error) => {
  console.error(`❌ sync-liquid-glass failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
