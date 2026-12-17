#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.turbo',
  'coverage',
  'test-results',
  'playwright-report',
  '.cache',
  'runtime',
  '.factory-dev',
  '.factory-runtime',
  '.tools',
  'vendor',
]);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.pdf',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.otf',
  '.zip',
  '.tar',
  '.gz',
  '.tgz',
  '.br',
  '.mp4',
  '.webm',
  '.mp3',
  '.wav',
  '.ogg',
  '.dump',
  '.sqlite',
  '.db',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.node',
]);

const FORBIDDEN_LAN_IP = ['10', '20', '148', '209'].join('.');
const FORBIDDEN_DEEP_PATTERNS = ['@swhi/system-ui', 'patterns', ''].join('/');
const FORBIDDEN_LEGACY_APP_ID = ['filesystem', 'workspace'].join('.');

const DEEP_PATTERNS_ALLOWLIST = new Set([
  'eslint.config.js',
  'scripts/check-design-gates.mjs',
  'scripts/check-docs.mjs',
  'scripts/check-docs.test.mjs',
  'apps/files/src/__tests__/files-ux-stage3.test.tsx',
  'apps/system/src/settings/AppearanceLivePreview.tsx',
]);

const LEGACY_APP_ID_ALLOWLIST = new Set([
  'scripts/check-docs.mjs',
  'scripts/check-docs.test.mjs',
]);

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

function isUnderArchive(relPosix) {
  return relPosix === 'docs/archive' || relPosix.startsWith('docs/archive/');
}

const GIT_MAX_BUFFER = 32 * 1024 * 1024;

function listGitFiles(rootDir) {
  if (!fs.existsSync(path.join(rootDir, '.git'))) {
    return null;
  }

  try {
    const topLevel = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

    if (!topLevel || fs.realpathSync(topLevel) !== fs.realpathSync(rootDir)) {
      return null;
    }

    const raw = execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      {
        cwd: rootDir,
        encoding: 'utf8',
        maxBuffer: GIT_MAX_BUFFER,
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    );

    const files = [];
    const seen = new Set();
    for (const entry of raw.split('\0')) {
      if (!entry) continue;
      const relPosix = toPosix(entry);
      if (seen.has(relPosix) || isUnderArchive(relPosix)) continue;
      seen.add(relPosix);

      const fullPath = path.join(rootDir, relPosix);
      if (!fs.existsSync(fullPath)) continue;
      let stat;
      try {
        stat = fs.lstatSync(fullPath);
      } catch {
        continue;
      }
      if (!stat.isFile()) continue;

      files.push({ fullPath, relPosix });
    }
    return files;
  } catch {
    return null;
  }
}

function collectFiles(rootDir) {
  return listGitFiles(rootDir) ?? walkFiles(rootDir);
}

function walkFiles(rootDir, currentDir = rootDir, out = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPosix = toPosix(path.relative(rootDir, fullPath));

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name) || isUnderArchive(relPosix)) {
        continue;
      }
      walkFiles(rootDir, fullPath, out);
    } else if (entry.isFile()) {
      out.push({ fullPath, relPosix });
    }
  }
  return out;
}

/**
 * Strip inline code spans (`...`) on a single line while preserving character positions
 * so markdown links inside inline code are ignored.
 */
function stripInlineCode(line) {
  let result = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let ticks = 0;
      while (i + ticks < line.length && line[i + ticks] === '`') {
        ticks += 1;
      }
      const closeSeq = '`'.repeat(ticks);
      const closeIdx = line.indexOf(closeSeq, i + ticks);
      if (closeIdx !== -1) {
        result += ' '.repeat(closeIdx + ticks - i);
        i = closeIdx + ticks;
        continue;
      }
    }
    result += line[i];
    i += 1;
  }
  return result;
}

/**
 * Extract relative Markdown link targets (with 1-based line numbers),
 * ignoring fenced code blocks, inline code spans, URLs, mailto, and pure anchors.
 */
export function extractMarkdownLinks(content) {
  const lines = content.split(/\r?\n/);
  const links = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = lines[idx];
    const lineNo = idx + 1;

    const fenceMatch = rawLine.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const seq = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = seq[0];
        fenceLen = seq.length;
        continue;
      }
      if (seq[0] === fenceChar && seq.length >= fenceLen && /^\s*(`+|~+)\s*$/.test(rawLine)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
        continue;
      }
    }
    if (inFence) continue;

    const cleanLine = stripInlineCode(rawLine);

    // Match inline links and images: [label](target) or ![alt](target)
    // Supports one level of balanced parentheses in target (e.g. foo_(bar).md)
    const linkRe = /!?\[[^\]]*\]\(([^)\r\n]+(?:\([^)\r\n]*\)[^)\r\n]*)*)\)/g;
    let match;
    while ((match = linkRe.exec(cleanLine)) !== null) {
      let target = match[1].trim();
      if (!target) continue;

      if (target.startsWith('<')) {
        const endAngle = target.indexOf('>');
        if (endAngle !== -1) {
          target = target.slice(1, endAngle).trim();
        }
      } else {
        // Strip optional link title: `path/to/file.md "title"` or `'title'`
        const titleSep = target.search(/\s+(?=["'(])/);
        if (titleSep !== -1) {
          target = target.slice(0, titleSep).trim();
        }
      }

      if (!target) continue;
      if (
        target.startsWith('#') ||
        /^(?:https?|mailto|tel|data|javascript|file|vscode):/i.test(target)
      ) {
        continue;
      }

      const stripped = target.split('#')[0].split('?')[0].trim();
      if (!stripped) continue;

      let decoded = stripped;
      try {
        decoded = decodeURIComponent(stripped);
      } catch {
        // Keep raw stripped target if percent-encoding is malformed
      }

      links.push({ line: lineNo, rawTarget: target, fileTarget: decoded });
    }
  }

  return links;
}

function checkDeadLinks(rootDir, files, violations) {
  let mdCount = 0;
  let linkCount = 0;

  for (const { fullPath, relPosix } of files) {
    if (!relPosix.toLowerCase().endsWith('.md')) continue;
    mdCount += 1;

    const content = fs.readFileSync(fullPath, 'utf8');
    const links = extractMarkdownLinks(content);
    const baseDir = path.dirname(fullPath);

    for (const link of links) {
      linkCount += 1;
      const resolved = link.fileTarget.startsWith('/')
        ? path.join(rootDir, link.fileTarget)
        : path.resolve(baseDir, link.fileTarget);

      if (!fs.existsSync(resolved)) {
        violations.push({
          rule: 'dead-link',
          file: relPosix,
          line: link.line,
          message: `Broken relative link "${link.rawTarget}" (resolved to ${toPosix(path.relative(rootDir, resolved))})`,
        });
      }
    }
  }

  return { mdCount, linkCount };
}

function findKeyLine(pkgText, scriptName) {
  const lines = pkgText.split(/\r?\n/);
  const needle = `"${scriptName}"`;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].includes(needle)) return i + 1;
  }
  return 1;
}

function checkPackageScripts(rootDir, violations) {
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    violations.push({
      rule: 'ghost-script',
      file: 'package.json',
      line: 1,
      message: 'Root package.json not found',
    });
    return { scriptRefCount: 0 };
  }

  const pkgText = fs.readFileSync(pkgPath, 'utf8');
  const pkg = JSON.parse(pkgText);
  const scripts = pkg.scripts ?? {};
  const scriptRefRe = /(?:^|[\s"'`=])(scripts\/[A-Za-z0-9._/-]+\.(?:mjs|sh))\b/g;
  let scriptRefCount = 0;

  for (const [name, cmd] of Object.entries(scripts)) {
    if (typeof cmd !== 'string') continue;
    const line = findKeyLine(pkgText, name);
    let match;
    while ((match = scriptRefRe.exec(cmd)) !== null) {
      const scriptRel = match[1];
      scriptRefCount += 1;
      const absPath = path.join(rootDir, scriptRel);
      if (!fs.existsSync(absPath)) {
        violations.push({
          rule: 'ghost-script',
          file: 'package.json',
          line,
          message: `Script "${name}" references missing local file "${scriptRel}"`,
        });
      }
    }
  }

  return { scriptRefCount };
}

function isTextCandidate(relPosix) {
  if (relPosix === 'pnpm-lock.yaml' || relPosix.endsWith('/pnpm-lock.yaml')) {
    return false;
  }
  if (relPosix === 'package-lock.json' || relPosix.endsWith('/package-lock.json')) {
    return false;
  }
  const ext = path.extname(relPosix).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext)) return false;
  return true;
}

function checkBlacklist(files, violations) {
  let scannedTextFiles = 0;

  for (const { fullPath, relPosix } of files) {
    if (!isTextCandidate(relPosix)) continue;
    let content;
    try {
      const buf = fs.readFileSync(fullPath);
      if (buf.includes(0)) continue; // skip binary files without recognized extension
      content = buf.toString('utf8');
    } catch {
      continue;
    }

    scannedTextFiles += 1;

    const hasLanIp = content.includes(FORBIDDEN_LAN_IP);
    const hasDeepPatterns =
      !DEEP_PATTERNS_ALLOWLIST.has(relPosix) && content.includes(FORBIDDEN_DEEP_PATTERNS);
    const hasLegacyAppId =
      !LEGACY_APP_ID_ALLOWLIST.has(relPosix) && content.includes(FORBIDDEN_LEGACY_APP_ID);

    if (!hasLanIp && !hasDeepPatterns && !hasLegacyAppId) {
      continue;
    }

    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineNo = i + 1;

      if (hasLanIp && line.includes(FORBIDDEN_LAN_IP)) {
        violations.push({
          rule: 'blacklist-lan-ip',
          file: relPosix,
          line: lineNo,
          message: 'Forbidden hardcoded private LAN IP found; move private host config to .env.deploy.local',
        });
      }

      if (hasDeepPatterns && line.includes(FORBIDDEN_DEEP_PATTERNS)) {
        violations.push({
          rule: 'blacklist-deep-patterns',
          file: relPosix,
          line: lineNo,
          message: `Forbidden deep import path "${FORBIDDEN_DEEP_PATTERNS}*" found; use "@swhi/system-ui" or "@swhi/system-ui/patterns"`,
        });
      }

      if (hasLegacyAppId && line.includes(FORBIDDEN_LEGACY_APP_ID)) {
        violations.push({
          rule: 'blacklist-legacy-app-id',
          file: relPosix,
          line: lineNo,
          message: `Forbidden retired identifier "${FORBIDDEN_LEGACY_APP_ID}" found; use "files.workspace"`,
        });
      }
    }
  }

  return { scannedTextFiles };
}

function checkOpsDirBoundary(rootDir, violations) {
  const forbiddenOpsDir = path.join(rootDir, 'docs', 'operations');
  if (fs.existsSync(forbiddenOpsDir)) {
    violations.push({
      rule: 'ops-dir-boundary',
      file: 'docs/operations',
      line: 1,
      message: 'Forbidden directory "docs/operations/" exists; consolidate operational docs under "docs/ops/"',
    });
  }
}

export function runDocChecks(rootDir = DEFAULT_ROOT) {
  const startedAt = performance.now();
  const violations = [];

  const files = collectFiles(rootDir);
  const { mdCount, linkCount } = checkDeadLinks(rootDir, files, violations);
  const { scriptRefCount } = checkPackageScripts(rootDir, violations);
  const { scannedTextFiles } = checkBlacklist(files, violations);
  checkOpsDirBoundary(rootDir, violations);

  const durationMs = Math.round(performance.now() - startedAt);
  return {
    ok: violations.length === 0,
    violations,
    stats: {
      mdCount,
      linkCount,
      scriptRefCount,
      scannedTextFiles,
      durationMs,
    },
  };
}

function main() {
  const result = runDocChecks(DEFAULT_ROOT);
  if (!result.ok) {
    console.error(`Docs gate failed with ${result.violations.length} violation(s):`);
    for (const v of result.violations) {
      console.error(`  [${v.rule}] ${v.file}:${v.line} — ${v.message}`);
    }
    process.exit(1);
  }

  const { mdCount, linkCount, scriptRefCount, scannedTextFiles, durationMs } = result.stats;
  console.log(
    `Docs gate passed (${mdCount} active Markdown files, ${linkCount} relative links, ${scriptRefCount} root script refs, ${scannedTextFiles} text files scanned in ${durationMs}ms).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
