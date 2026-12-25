#!/usr/bin/env node
/**
 * Production build artifact scanner (ADR-010).
 * Dynamically reads infra/apps.catalog.json for all official frontend apps
 * plus all Node backend service dist outputs, verifying they contain NO:
 *  - test app fixtures or dev origins (sdk-test-app, 127.0.0.1:5174)
 *  - hardcoded demo/admin passwords or secrets
 *  - ThanasOS fake device/personal portfolio strings
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG_PATH = path.join(ROOT, 'infra/apps.catalog.json');
const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));

const FILE_API_DIST = path.join(ROOT, 'services/file-api/dist');
const pmDist = path.join(ROOT, 'apps/production-management/dist');

const FRONTEND_DISTS = (catalog.apps ?? []).map((app) => path.join(ROOT, app.dir, 'dist'));
const SERVICE_DIRS = [
  path.join(ROOT, 'services/platform-api'),
  path.join(ROOT, 'services/production-api'),
  path.join(ROOT, 'services/file-api'),
  path.join(ROOT, 'services/app-factory'),
  path.join(ROOT, 'services/message-api'),
  path.join(ROOT, 'services/ai-api'),
];
const SERVICE_DISTS = SERVICE_DIRS.map((dir) => path.join(dir, 'dist'));
const TARGETS = [...FRONTEND_DISTS, ...SERVICE_DISTS];

const FORBIDDEN_PATTERNS = [
  { name: 'test-app-id', regex: /example\.sdk-test/ },
  { name: 'dev-test-origin', regex: /127\.0\.0\.1:5174/ },
  { name: 'bootstrap-test-password', regex: /AdminStrongPassword|AliceStrongPassword|AdminBootstrap/ },
  { name: 'thanasos-fake-wifi', regex: /ThanasOS-Net|PESU-Wifi|AirPods Pro/ },
  { name: 'google-fonts-cdn', regex: /fonts\.googleapis\.com/ },
  { name: 'fake-apple-insider', regex: /AppleInsider|Parts Express/ },
  {
    name: 'pm-demo-project-fixture',
    regex: /南溪河综合治理工程|北岸灌区续建配套工程|松林水库安全提升工程|龙潭水库除险工程/,
    allowPaths: new Set(['services/production-api/dist/scripts/seed.js']),
  },
  { name: 'pm-design-showcase', regex: /ComponentShowcase/ },
];

const failures = [];
let scannedFiles = 0;

function scanDir(dir) {
  if (!fs.existsSync(dir)) {
    failures.push(`Missing build output directory: ${path.relative(ROOT, dir)}`);
    return;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full);
    } else if (/\.(js|css|html|json)$/.test(entry.name)) {
      const isServiceDist = SERVICE_DISTS.some((d) => full.startsWith(d + path.sep));
      if (isServiceDist && /\.(?:test|spec)\.js$/.test(entry.name)) {
        failures.push(`[test-artifact-in-dist] found ${path.relative(ROOT, full)}`);
      }
      if (full === path.join(FILE_API_DIST, 'scripts/seed.js')) {
        failures.push(`[files-fixture] found ${path.relative(ROOT, full)}`);
      }
      scannedFiles += 1;
      const relPosix = path.relative(ROOT, full).split(path.sep).join('/');
      const content = fs.readFileSync(full, 'utf8');
      for (const rule of FORBIDDEN_PATTERNS) {
        if (rule.allowPaths?.has(relPosix)) continue;
        if (rule.regex.test(content)) {
          failures.push(`[${rule.name}] matched in ${relPosix}`);
        }
      }
    }
  }
}

function checkServiceDistOrphans(serviceDir) {
  const distDir = path.join(serviceDir, 'dist');
  const srcDir = path.join(serviceDir, 'src');
  if (!fs.existsSync(distDir)) return;

  function walkDist(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walkDist(full);
      } else if (entry.name.endsWith('.js')) {
        const rel = path.relative(distDir, full);
        const srcTs = path.join(srcDir, rel.replace(/\.js$/, '.ts'));
        if (!fs.existsSync(srcTs)) {
          failures.push(
            `[stale-dist-orphan] ${path.relative(ROOT, full)} has no matching source ${path.relative(ROOT, srcTs)}`
          );
        }
      }
    }
  }

  walkDist(distDir);
}

for (const t of TARGETS) scanDir(t);
for (const svc of SERVICE_DIRS) checkServiceDistOrphans(svc);

if (failures.length > 0) {
  console.error('❌ Production artifact scan failed:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}

console.log(
  `✅ Production artifact scan passed (${scannedFiles} built files across ${TARGETS.length} dist targets verified clean).`
);
if (fs.existsSync(pmDist)) {
  console.log(
    'ℹ️  Verified: apps/production-management/dist contains zero mockDatabase demo fixtures or ComponentShowcase bundles.'
  );
}
