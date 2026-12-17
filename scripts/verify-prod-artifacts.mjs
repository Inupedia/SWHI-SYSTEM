#!/usr/bin/env node
/**
 * Production build artifact scanner (T24, plan.md §12 & §14.2).
 * Verifies apps/system/dist and services/platform-api/dist contain NO:
 *  - test app fixtures or dev origins (sdk-test-app, 127.0.0.1:5174)
 *  - hardcoded demo/admin passwords or secrets
 *  - ThanasOS fake device/personal portfolio strings
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE_API_DIST = path.join(ROOT, 'services/file-api/dist');
const pmDist = path.join(ROOT, 'apps/production-management/dist');
const TARGETS = [
  path.join(ROOT, 'apps/system/dist'),
  pmDist,
  path.join(ROOT, 'apps/files/dist'),
  path.join(ROOT, 'apps/app-factory/dist'),
  path.join(ROOT, 'services/platform-api/dist'),
  path.join(ROOT, 'services/production-api/dist'),
  FILE_API_DIST,
  path.join(ROOT, 'services/app-factory/dist'),
];

const FORBIDDEN_PATTERNS = [
  { name: 'test-app-id', regex: /example\.sdk-test/ },
  { name: 'dev-test-origin', regex: /127\.0\.0\.1:5174/ },
  { name: 'bootstrap-test-password', regex: /AdminStrongPassword|AliceStrongPassword|AdminBootstrap/ },
  { name: 'thanasos-fake-wifi', regex: /ThanasOS-Net|PESU-Wifi|AirPods Pro/ },
  { name: 'google-fonts-cdn', regex: /fonts\.googleapis\.com/ },
  { name: 'fake-apple-insider', regex: /AppleInsider|Parts Express/ },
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
      if (full.startsWith(FILE_API_DIST + path.sep) &&
          (entry.name.endsWith('.test.js') || full === path.join(FILE_API_DIST, 'scripts/seed.js'))) {
        failures.push(`[files-fixture] found ${path.relative(ROOT, full)}`);
      }
      scannedFiles += 1;
      const content = fs.readFileSync(full, 'utf8');
      for (const rule of FORBIDDEN_PATTERNS) {
        if (rule.regex.test(content)) {
          failures.push(`[${rule.name}] matched in ${path.relative(ROOT, full)}`);
        }
      }
    }
  }
}

for (const t of TARGETS) scanDir(t);

if (failures.length > 0) {
  console.error('❌ Production artifact scan failed:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}

console.log(`✅ Production artifact scan passed (${scannedFiles} built files across ${TARGETS.length} dist targets verified clean).`);
if (fs.existsSync(pmDist)) {
  console.log('ℹ️  Note: apps/production-management/dist is built in longitudinal hybrid mode (real Launch Ticket auth + paginated projects API; P06-P21 sub-modules retain local preview datasets).');
}
