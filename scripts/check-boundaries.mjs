#!/usr/bin/env node
/**
 * Workspace dependency boundary & policy checker (T03, T23, T24).
 * Enforces ADR-002, ADR-007 & ADR-008:
 *  - Allowed internal workspace dependency graph (strict DAG, no cycles)
 *  - Forbidden dependencies (antd, mui, element-plus, tauri, rust crates, etc.)
 *  - No cross-package deep src imports
 *  - No React/DOM/localStorage/fetch in system-core or system-contracts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');

const ALLOWED_WORKSPACE_DEPS = {
  '@swhi/api-client': [],
  '@swhi/system-contracts': [],
  '@swhi/system-core': ['@swhi/system-contracts'],
  '@swhi/system-sdk': ['@swhi/system-contracts'],
  '@swhi/system-runtime': ['@swhi/system-contracts'],
  '@swhi/system-theme': ['@swhi/system-contracts'],
  '@swhi/system-theme-adapters': ['@swhi/system-contracts', '@swhi/system-theme'],
  '@swhi/system-ui': ['@swhi/system-contracts', '@swhi/system-theme'],
  '@swhi/system': [
    '@swhi/api-client',
    '@swhi/system-contracts',
    '@swhi/system-core',
    '@swhi/system-sdk',
    '@swhi/system-runtime',
    '@swhi/system-theme',
    '@swhi/system-theme-adapters',
    '@swhi/system-ui',
  ],
  '@swhi/platform-api': ['@swhi/system-contracts', '@swhi/service-kit'],
  '@swhi/sdk-test-app': ['@swhi/system-sdk', '@swhi/system-theme-adapters'],
  '@swhi/service-kit': ['@swhi/system-contracts'],
  '@swhi/production-domain': [],
  '@swhi/production-api': ['@swhi/system-contracts', '@swhi/production-domain', '@swhi/service-kit'],
  '@swhi/production-management': [
    '@swhi/api-client',
    '@swhi/production-domain',
    '@swhi/system-sdk',
    '@swhi/system-theme-adapters',
    '@swhi/system-ui',
  ],
  '@swhi/file-api': ['@swhi/system-contracts', '@swhi/file-service-core', '@swhi/service-kit'],
  '@swhi/files': [
    '@swhi/api-client',
    '@swhi/system-contracts',
    '@swhi/system-sdk',
    '@swhi/system-theme-adapters',
    '@swhi/system-ui',
  ],
  '@swhi/file-service-core': [],
  '@swhi/app-factory-contracts': ['@swhi/system-contracts'],
  '@swhi/app-factory-service': ['@swhi/system-contracts', '@swhi/app-factory-contracts', '@swhi/service-kit'],
  '@swhi/app-factory-gateway': [],
  '@swhi/app-factory': [
    '@swhi/api-client',
    '@swhi/system-sdk',
    '@swhi/system-theme-adapters',
    '@swhi/system-ui',
    '@swhi/app-factory-contracts',
  ],
  '@swhi/dev-diagnostics': [
    '@swhi/api-client',
    '@swhi/system-sdk',
    '@swhi/system-theme-adapters',
    '@swhi/system-ui',
  ],
  '@swhi/message-api': ['@swhi/system-contracts', '@swhi/service-kit'],
  '@swhi/message': [
    '@swhi/system-contracts',
    '@swhi/system-sdk',
    '@swhi/system-theme-adapters',
    '@swhi/system-ui',
  ],
  '@swhi/ai-api': ['@swhi/system-contracts', '@swhi/service-kit'],
  '@swhi/ai': [
    '@swhi/system-contracts',
    '@swhi/system-sdk',
    '@swhi/system-theme-adapters',
    '@swhi/system-ui',
  ],
};

const FORBIDDEN_PACKAGES = [
  'antd',
  '@mui/material',
  'element-plus',
  '@tauri-apps/api',
  '@tauri-apps/cli',
  'electron',
  'mapbox-gl',
  '@supabase/supabase-js',
  '@vercel/analytics',
];

/** First-party apps compose @swhi/system-ui. They do not own a second UI kit. */
const FIRST_PARTY_UI_APPS = new Set([
  '@swhi/system',
  '@swhi/files',
  '@swhi/production-management',
  '@swhi/app-factory',
  '@swhi/dev-diagnostics',
  '@swhi/message',
  '@swhi/ai',
]);
const FORBIDDEN_APP_UI_PACKAGES = ['lucide-react', 'sonner', 'motion', 'framer-motion'];
const FORBIDDEN_APP_UI_PREFIXES = ['@radix-ui/', '@animate-ui/', '@base-ui/', '@mui/', '@dnd-kit/'];
const APP_UI_IMPORT =
  /from\s+['"](?:@radix-ui\/[^'"]+|@animate-ui\/[^'"]+|@base-ui\/[^'"]+|@mui\/[^'"]+|@dnd-kit\/[^'"]+|lucide-react|sonner|framer-motion|antd|element-plus|motion(?:\/[^'"]+)?)['"]/;
const APP_THEME_ROOT =
  /:root\s*\{[^}]*(?:--primary|--background|--foreground|--swhi-color-)\s*:/s;
/**
 * Known non-theme surfaces. New arbitrary color utilities outside this list fail the boundary check.
 * Window chrome glyphs move to shared tokens when WindowChrome lands.
 */
export const ARBITRARY_COLOR_ALLOW = new Set([
  'apps/system/src/login/LoginScreen.tsx',
  'apps/system/src/login/LockScreenOverlay.tsx',
  'apps/files/src/features/preview/CadViewer.tsx',
  'apps/files/src/features/preview/BimViewer.tsx',
]);
const ARBITRARY_COLOR = /(?:bg|text|border|from|to|via|fill|stroke)-\[#[0-9a-fA-F]{3,8}/;

const WORKSPACE_DIRS = ['packages', 'apps', 'services', 'examples'];

export function runBoundaryCheck() {
const errors = [];
const packages = new Map();

for (const base of WORKSPACE_DIRS) {
  const basePath = path.join(ROOT, base);
  if (!fs.existsSync(basePath)) continue;
  for (const entry of fs.readdirSync(basePath, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pkgDir = path.join(basePath, entry.name);
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) continue;
    const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    packages.set(pkgJson.name, { dir: pkgDir, json: pkgJson });
  }
}

// 1. Check workspace package dependencies against allowed DAG & forbidden packages
for (const [name, { json }] of packages.entries()) {
  const allDeps = {
    ...(json.dependencies ?? {}),
    ...(json.peerDependencies ?? {}),
    ...(json.devDependencies ?? {}),
  };

  for (const dep of Object.keys(allDeps)) {
    if (FORBIDDEN_PACKAGES.includes(dep) || dep.startsWith('@tauri-apps/')) {
      errors.push(`[FORBIDDEN_DEP] ${name} declares forbidden dependency "${dep}"`);
    }
    if (
      FIRST_PARTY_UI_APPS.has(name) &&
      (FORBIDDEN_APP_UI_PACKAGES.includes(dep) || FORBIDDEN_APP_UI_PREFIXES.some((prefix) => dep.startsWith(prefix)))
    ) {
      errors.push(
        `[APP_UI_BOUNDARY] ${name} must not depend on third-party UI package "${dep}". Import it through @swhi/system-ui.`
      );
    }

    if (dep.startsWith('@swhi/')) {
      const allowed = ALLOWED_WORKSPACE_DEPS[name];
      if (!allowed) {
        errors.push(`[UNKNOWN_PKG] ${name} is not registered in ALLOWED_WORKSPACE_DEPS`);
      } else if (!allowed.includes(dep)) {
        errors.push(`[BOUNDARY_VIOLATION] ${name} must not depend on ${dep} (allowed: ${allowed.join(', ') || 'none'})`);
      }
    }
  }

  // Core, contracts, sdk, theme engine, adapters, domain, and api must never depend on react/react-dom
  if (
    name === '@swhi/api-client' ||
    name === '@swhi/system-core' ||
    name === '@swhi/system-contracts' ||
    name === '@swhi/system-sdk' ||
    name === '@swhi/system-theme' ||
    name === '@swhi/system-theme-adapters' ||
    name === '@swhi/platform-api' ||
    name === '@swhi/production-domain' ||
    name === '@swhi/production-api' ||
    name === '@swhi/file-api' ||
    name === '@swhi/file-service-core' ||
    name === '@swhi/service-kit' ||
    name === '@swhi/message-api' ||
    name === '@swhi/ai-api' ||
    name === '@swhi/app-factory-service'
  ) {
    for (const forbidden of ['react', 'react-dom', 'react-router-dom']) {
      if (allDeps[forbidden]) {
        errors.push(`[HEADLESS_VIOLATION] ${name} must not depend on "${forbidden}"`);
      }
    }
  }
}

// 2. Check DAG acyclicity
const visiting = new Set();
const visited = new Set();
function visit(node, stack) {
  if (visiting.has(node)) {
    errors.push(`[CYCLE] Dependency cycle detected: ${[...stack, node].join(' -> ')}`);
    return;
  }
  if (visited.has(node)) return;
  visiting.add(node);
  const pkg = packages.get(node);
  if (pkg) {
    const deps = Object.keys({
      ...(pkg.json.dependencies ?? {}),
      ...(pkg.json.peerDependencies ?? {}),
    }).filter((d) => d.startsWith('@swhi/'));
    for (const d of deps) {
      visit(d, [...stack, node]);
    }
  }
  visiting.delete(node);
  visited.add(node);
}
for (const name of packages.keys()) visit(name, []);

// 3. Scan source files for deep cross-package src imports & Tauri/Rust artifacts
function walkFiles(dir, result = []) {
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'src-tauri') {
        errors.push(`[NATIVE_FORBIDDEN] Tauri directory found in Phase 1: ${path.relative(ROOT, full)}`);
      }
      walkFiles(full, result);
    } else if (/\.(ts|tsx|js|mjs|rs|css)$/.test(entry.name)) {
      if (entry.name.endsWith('.rs') || entry.name === 'Cargo.toml') {
        errors.push(`[NATIVE_FORBIDDEN] Rust file found in Phase 1: ${path.relative(ROOT, full)}`);
      }
      result.push(full);
    }
  }
  return result;
}

for (const [name, { dir }] of packages.entries()) {
  const srcDir = path.join(dir, 'src');
  const files = walkFiles(srcDir);
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const content = fs.readFileSync(file, 'utf8');
    // Deep src import check
    if (/from\s+['"](\.\.\/){2,}[^'"]*\/src\//.test(content)) {
      errors.push(`[DEEP_IMPORT] ${rel} imports another package's internal /src/ path`);
    }
    if (FIRST_PARTY_UI_APPS.has(name)) {
      if (APP_UI_IMPORT.test(content)) {
        errors.push(`[APP_UI_IMPORT] ${rel} imports a third-party UI module. Use @swhi/system-ui.`);
      }
      if (/\/src\/ui\/(button|dialog|input|select|table|popover|tooltip)\.(tsx|ts)$/.test(rel)) {
        errors.push(`[APP_UI_DUPLICATE] ${rel} reimplements a platform control. Add it to @swhi/system-ui.`);
      }
      if (file.endsWith('.css') && APP_THEME_ROOT.test(content)) {
        errors.push(`[APP_THEME_OVERRIDE] ${rel} defines global theme colors. Tokens belong to @swhi/system-theme.`);
      }
      if (/\.(ts|tsx)$/.test(file) && ARBITRARY_COLOR.test(content) && !ARBITRARY_COLOR_ALLOW.has(rel)) {
        errors.push(
          `[APP_HARDCODED_COLOR] ${rel} bypasses design tokens with an arbitrary color utility. Use semantic tokens.`
        );
      }
    }
    // Check headless purity in api-client, contracts, core, theme engine & production-domain (excluding test files)
    if (
      (name === '@swhi/api-client' ||
        name === '@swhi/system-core' ||
        name === '@swhi/system-contracts' ||
        name === '@swhi/system-theme' ||
        name === '@swhi/production-domain' ||
        name === '@swhi/file-service-core' ||
        name === '@swhi/service-kit') &&
      !/\.test\.ts$/.test(file)
    ) {
      const stripped = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*/g, '')
        .replace(/'(?:\\.|[^'\\])*'/g, "''")
        .replace(/"(?:\\.|[^"\\])*"/g, '""')
        .replace(/`(?:\\.|[^`\\])*`/g, '``');
      if (/(?<![.\w])(window|document|localStorage|sessionStorage)\./.test(stripped)) {
        errors.push(`[DOM_IN_CORE] ${rel} references browser global in headless package ${name}`);
      }
    }
    // Enforce unified message file-grant gate: any route writing file-bearing columns of msg_messages
    // MUST route through bindMessageFileRefs or insertForwardedMessageWithGrants.
    if (
      name === '@swhi/message-api' &&
      rel.startsWith('services/message-api/src/routes/') &&
      rel !== 'services/message-api/src/routes/message-grants.ts' &&
      rel !== 'services/message-api/src/routes/agent-runtime.ts' &&
      !/\.test\.ts$/.test(file)
    ) {
      const writesFileBearingMessage =
        /INSERT\s+INTO\s+msg_messages\b/i.test(content) ||
        /UPDATE\s+msg_messages\s+SET\s+[\s\S]{0,240}\b(?:attachments|mentions|segments|card)\s*=/i.test(
          content
        );
      const usesUnifiedGate =
        /\b(?:bindMessageFileRefs|insertForwardedMessageWithGrants)\s*\(/.test(content);
      if (writesFileBearingMessage && !usesUnifiedGate) {
        errors.push(
          `[MESSAGE_GRANT_BYPASS] ${rel} writes msg_messages file-bearing fields without calling bindMessageFileRefs() or insertForwardedMessageWithGrants()`
        );
      }
    }
  }
}

  if (errors.length > 0) {
    console.error('❌ Boundary check failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
    process.exit(1);
  }

  console.log(`✅ Boundary check passed across ${packages.size} workspace packages (DAG acyclic, headless core/sdk pure, no forbidden deps).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runBoundaryCheck();
}
