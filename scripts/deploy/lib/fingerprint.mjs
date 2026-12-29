#!/usr/bin/env node
/**
 * Deterministic input & migration fingerprint calculator for SWHI incremental deploys.
 * - Maps every Docker Compose service to the exact files/directories consumed by its Dockerfile.
 * - Computes stable 16-hex SHA-256 content digests for:
 *     1) service Docker build inputs (`org.swhi.input-fingerprint` image label)
 *     2) service SQL migration directories (for safe skip-when-unchanged decisions)
 *     3) frontend built `dist/` directories (for zero-upload skip in batch web releases)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = path.resolve(path.dirname(__filename), '../../..');

const IGNORED_NAMES = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  '.turbo',
  '.DS_Store',
]);

const NODE_ROOT_MANIFESTS = [
  'package.json',
  'pnpm-workspace.yaml',
  'pnpm-lock.yaml',
  'turbo.json',
  'tsconfig.base.json',
];

function pkgInputs(pkgDir, extraFiles = []) {
  return [
    `${pkgDir}/package.json`,
    `${pkgDir}/tsconfig.json`,
    ...extraFiles.map((f) => `${pkgDir}/${f}`),
    `${pkgDir}/src`,
  ];
}

export const SERVICE_INPUT_SPECS = {
  'platform-api': {
    inputs: [
      ...NODE_ROOT_MANIFESTS,
      'services/platform-api/Dockerfile',
      ...pkgInputs('packages/system-contracts'),
      ...pkgInputs('packages/service-kit'),
      ...pkgInputs('services/platform-api', ['migrations']),
      'infra/apps.catalog.json',
      'apps/message/app.manifest.json',
      'apps/ai/app.manifest.json',
    ],
    migrationDir: 'services/platform-api/migrations',
  },
  'production-api': {
    inputs: [
      ...NODE_ROOT_MANIFESTS,
      'services/production-api/Dockerfile',
      ...pkgInputs('packages/system-contracts'),
      ...pkgInputs('packages/production-domain'),
      ...pkgInputs('packages/service-kit'),
      ...pkgInputs('services/production-api', ['migrations']),
    ],
    migrationDir: 'services/production-api/migrations',
  },
  'file-api': {
    inputs: [
      ...NODE_ROOT_MANIFESTS,
      'services/file-api/Dockerfile',
      ...pkgInputs('packages/system-contracts'),
      ...pkgInputs('packages/file-service-core'),
      ...pkgInputs('packages/service-kit'),
      ...pkgInputs('services/file-api', ['tsconfig.build.json', 'migrations']),
    ],
    migrationDir: 'services/file-api/migrations',
  },
  'files-preview': {
    inputs: ['services/file-preview'],
    migrationDir: null,
  },
  'message-api': {
    inputs: [
      ...NODE_ROOT_MANIFESTS,
      'services/message-api/Dockerfile',
      ...pkgInputs('packages/system-contracts'),
      ...pkgInputs('packages/service-kit'),
      ...pkgInputs('services/message-api', ['migrations']),
    ],
    migrationDir: 'services/message-api/migrations',
  },
  'ai-api': {
    inputs: [
      ...NODE_ROOT_MANIFESTS,
      'services/ai-api/Dockerfile',
      ...pkgInputs('packages/system-contracts'),
      ...pkgInputs('packages/service-kit'),
      ...pkgInputs('services/ai-api', ['tsconfig.build.json', 'migrations', 'agents', 'skills']),
    ],
    migrationDir: 'services/ai-api/migrations',
  },
  'agent-runner': {
    inputs: [
      'services/ai-api/runner/Dockerfile',
      'services/ai-api/runner/package.json',
      'services/ai-api/runner/package-lock.json',
      'services/ai-api/runner/tsconfig.json',
      'services/ai-api/runner/src',
    ],
    migrationDir: null,
  },
  'factory-api': {
    inputs: [
      ...NODE_ROOT_MANIFESTS,
      'services/app-factory/Dockerfile',
      ...pkgInputs('packages/system-contracts'),
      ...pkgInputs('packages/app-factory-contracts'),
      ...pkgInputs('packages/service-kit'),
      ...pkgInputs('services/app-factory', ['tsconfig.build.json', 'migrations']),
    ],
    migrationDir: 'services/app-factory/migrations',
  },
  'factory-runner': {
    inputs: [
      'services/app-factory/runner/Dockerfile',
      'services/app-factory/runner/package.json',
      'services/app-factory/runner/package-lock.json',
      'services/app-factory/runner/tsconfig.json',
      'services/app-factory/runner/landlock',
      'services/app-factory/runner/src',
      'services/app-factory/engineering/prompts',
      'DESIGN.md',
      'PRODUCT.md',
      'docs/app-factory',
      'docs/design/component-api.md',
    ],
    migrationDir: null,
  },
  'factory-gateway': {
    inputs: [
      'services/app-factory/gateway/Dockerfile',
      'services/app-factory/gateway/package.json',
      'services/app-factory/gateway/package-lock.json',
      'services/app-factory/gateway/pnpm-lock.yaml',
      'services/app-factory/gateway/tsconfig.json',
      'services/app-factory/gateway/src',
    ],
    migrationDir: null,
  },
  'swhi-web': {
    inputs: ['infra/web'],
    migrationDir: null,
  },
  'sdk-test-app': {
    inputs: [
      ...NODE_ROOT_MANIFESTS,
      'examples/sdk-test-app',
      'packages/system-contracts',
      'packages/system-sdk',
      'packages/system-theme',
      'packages/system-theme-adapters',
    ],
    migrationDir: null,
  },
};

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

function collectFilesSorted(rootDir, targetRel, ignoreNames = IGNORED_NAMES) {
  const fullPath = path.join(rootDir, targetRel);
  if (!fs.existsSync(fullPath)) {
    return [{ missing: true, relPosix: toPosix(targetRel) }];
  }

  const stat = fs.lstatSync(fullPath);
  if (stat.isFile() || stat.isSymbolicLink()) {
    return [{ missing: false, fullPath, relPosix: toPosix(targetRel), stat }];
  }

  if (!stat.isDirectory()) {
    return [];
  }

  const results = [];
  const walk = (dirFull, dirRel) => {
    const entries = fs.readdirSync(dirFull, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (ignoreNames.has(entry.name)) continue;
      const childFull = path.join(dirFull, entry.name);
      const childRel = dirRel ? `${dirRel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(childFull, childRel);
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        results.push({
          missing: false,
          fullPath: childFull,
          relPosix: childRel,
          stat: fs.lstatSync(childFull),
        });
      }
    }
  };

  walk(fullPath, toPosix(targetRel));
  return results;
}

export function hashInputPaths(rootDir, relPaths, { ignoreNames = IGNORED_NAMES, length = 16 } = {}) {
  const hash = crypto.createHash('sha256');
  const uniqueRoots = [...new Set(relPaths.map((p) => toPosix(p).replace(/\/+$/, '')))].sort();

  for (const relRoot of uniqueRoots) {
    const items = collectFilesSorted(rootDir, relRoot, ignoreNames);
    for (const item of items) {
      if (item.missing) {
        hash.update(`M:${item.relPosix}\0`);
        continue;
      }
      if (item.stat.isSymbolicLink()) {
        const linkTarget = fs.readlinkSync(item.fullPath);
        hash.update(`L:${item.relPosix}\0${linkTarget}\0`);
        continue;
      }
      const modeExec = (item.stat.mode & 0o111) !== 0 ? '1' : '0';
      const content = fs.readFileSync(item.fullPath);
      hash.update(`F:${item.relPosix}\0${modeExec}\0${content.length}\0`);
      hash.update(content);
      hash.update('\0');
    }
  }

  return hash.digest('hex').slice(0, length);
}

export function computeServiceFingerprints(rootDir = DEFAULT_ROOT, services = Object.keys(SERVICE_INPUT_SPECS)) {
  const result = {};
  for (const svc of services) {
    const spec = SERVICE_INPUT_SPECS[svc];
    if (!spec) {
      throw new Error(`Unknown deploy service for fingerprinting: ${svc}`);
    }
    const inputFingerprint = hashInputPaths(rootDir, spec.inputs);
    const migrationFingerprint = spec.migrationDir
      ? hashInputPaths(rootDir, [spec.migrationDir])
      : 'none';
    result[svc] = { inputFingerprint, migrationFingerprint };
  }
  return result;
}

export function computeDistFingerprint(distDir) {
  const resolved = path.resolve(distDir);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Dist directory does not exist: ${resolved}`);
  }
  return hashInputPaths(resolved, ['.'], {
    ignoreNames: new Set(['.DS_Store', '.dist-fingerprint']),
  });
}

function main() {
  const args = process.argv.slice(2);
  let rootDir = DEFAULT_ROOT;
  let format = 'tsv';
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--root' && i + 1 < args.length) {
      rootDir = path.resolve(args[i + 1]);
      i += 1;
    } else if (arg.startsWith('--format=')) {
      format = arg.slice('--format='.length);
    } else {
      positional.push(arg);
    }
  }

  const cmd = positional[0];
  if (cmd === 'services') {
    const targetServices = positional.length > 1 ? positional.slice(1) : Object.keys(SERVICE_INPUT_SPECS);
    const fingerprints = computeServiceFingerprints(rootDir, targetServices);
    if (format === 'json') {
      process.stdout.write(`${JSON.stringify(fingerprints, null, 2)}\n`);
    } else if (format === 'compact') {
      const packed = targetServices
        .map((svc) => `${svc}=${fingerprints[svc].inputFingerprint}:${fingerprints[svc].migrationFingerprint}`)
        .join(',');
      process.stdout.write(`${packed}\n`);
    } else {
      for (const svc of targetServices) {
        const entry = fingerprints[svc];
        process.stdout.write(`${svc}\t${entry.inputFingerprint}\t${entry.migrationFingerprint}\n`);
      }
    }
    return;
  }

  if (cmd === 'dist') {
    const targetDir = positional[1];
    if (!targetDir) {
      console.error('Usage: fingerprint.mjs dist <dist-dir>');
      process.exit(1);
    }
    process.stdout.write(`${computeDistFingerprint(targetDir)}\n`);
    return;
  }

  console.error('Usage: fingerprint.mjs <services [svc...] | dist <dir>> [--root <dir>] [--format=tsv|json]');
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
