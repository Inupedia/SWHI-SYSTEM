#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLivingDocsCompleteness } from './lib/docs-completeness.mjs';
import { collectRepoFiles, countLines, parseInlineCodeLine, toPosix } from './lib/repo-files.mjs';

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = path.resolve(path.dirname(__filename), '..');

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.pdf',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.zip', '.tar', '.gz', '.tgz', '.br',
  '.mp4', '.mov', '.webm', '.mp3', '.wav', '.ogg',
  '.dump', '.sqlite', '.db', '.exe', '.dll', '.so', '.dylib', '.bin', '.node',
]);

const DOCS_FORBIDDEN_MEDIA_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.pdf',
  '.mp4', '.mov', '.webm', '.zip', '.tar', '.gz', '.tgz',
]);

const ALLOWED_ROOT_MARKDOWN = new Set([
  'README.md',
  'AGENTS.md',
  'PRODUCT.md',
  'DESIGN.md',
  'THIRD_PARTY_NOTICES.md',
]);

export const AGENTS_MD_MAX_BYTES = 8192;
export const PROGRESS_MD_MAX_LINES = 150;

const FORBIDDEN_LAN_IP = ['10', '20', '148', '209'].join('.');
const FORBIDDEN_DEEP_PATTERNS = ['@swhi/system-ui', 'patterns', ''].join('/');
const FORBIDDEN_LEGACY_APP_ID = ['filesystem', 'workspace'].join('.');

export const DEEP_PATTERNS_ALLOWLIST = new Set([
  'eslint.config.js',
  'scripts/check-design-gates.mjs',
  'scripts/check-docs.mjs',
  'scripts/check-docs.test.mjs',
  'apps/files/src/__tests__/files-ux-stage3.test.tsx',
]);

const LEGACY_APP_ID_ALLOWLIST = new Set([
  'scripts/check-docs.mjs',
  'scripts/check-docs.test.mjs',
]);

const REPO_PATH_RE = /^(?:apps|packages|services|scripts|infra|contracts|examples)\/[A-Za-z0-9._/-]+$/;
const IGNORED_RUNTIME_MOUNT_RE =
  /^infra\/app-factory\/(?:template|skills|hidden-tests|distribution|ms-playwright)\b/;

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

    const { cleanLine } = parseInlineCodeLine(rawLine);
    const linkRe = /!?\[[^\]]*\]\(([^)\r\n]+(?:\([^)\r\n]*\)[^)\r\n]*)*)\)/g;
    let match;
    while ((match = linkRe.exec(cleanLine)) !== null) {
      let target = match[1].trim();
      if (!target) continue;

      if (target.startsWith('<')) {
        const endAngle = target.indexOf('>');
        if (endAngle !== -1) target = target.slice(1, endAngle).trim();
      } else {
        const titleSep = target.search(/\s+(?=["'(])/);
        if (titleSep !== -1) target = target.slice(0, titleSep).trim();
      }

      if (
        !target ||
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

function checkLivingDocsHygiene(rootDir, files, violations) {
  let checkedPathCount = 0;

  for (const { fullPath, relPosix } of files) {
    const ext = path.extname(relPosix).toLowerCase();
    const base = path.basename(relPosix);

    if (relPosix === 'docs/archive' || relPosix.startsWith('docs/archive/')) {
      violations.push({
        rule: 'archive-dir-forbidden',
        file: relPosix,
        line: 1,
        message: 'Forbidden "docs/archive/" file found; keep Living Docs Only in repo',
      });
      continue;
    }

    if (relPosix.startsWith('docs/') && DOCS_FORBIDDEN_MEDIA_EXTENSIONS.has(ext)) {
      violations.push({
        rule: 'docs-binary-forbidden',
        file: relPosix,
        line: 1,
        message: `Forbidden binary media "${ext}" inside docs/; use Mermaid diagrams`,
      });
      continue;
    }

    if (ext !== '.md') continue;

    if (!relPosix.includes('/') && !ALLOWED_ROOT_MARKDOWN.has(relPosix)) {
      violations.push({
        rule: 'transient-doc-forbidden',
        file: relPosix,
        line: 1,
        message: `Unauthorized root Markdown "${relPosix}"; allowed: ${[...ALLOWED_ROOT_MARKDOWN].join(', ')}`,
      });
    }

    if (/(?:^|[-_/])(?:plan|validation)\.md$/i.test(base)) {
      violations.push({
        rule: 'transient-doc-forbidden',
        file: relPosix,
        line: 1,
        message: 'Transient plan/validation Markdown is forbidden in repository',
      });
    }

    if (relPosix === 'AGENTS.md') {
      const byteLength = fs.statSync(fullPath).size;
      if (byteLength > AGENTS_MD_MAX_BYTES) {
        violations.push({
          rule: 'doc-size-budget',
          file: relPosix,
          line: 1,
          message: `AGENTS.md is ${byteLength} bytes (max ${AGENTS_MD_MAX_BYTES} bytes)`,
        });
      }
    }

    if (relPosix === 'docs/progress.md') {
      const lineCount = countLines(fs.readFileSync(fullPath, 'utf8'));
      if (lineCount > PROGRESS_MD_MAX_LINES) {
        violations.push({
          rule: 'doc-size-budget',
          file: relPosix,
          line: 1,
          message: `docs/progress.md has ${lineCount} lines (max ${PROGRESS_MD_MAX_LINES} lines)`,
        });
      }
    }

    if (
      relPosix.startsWith('docs/adr/') ||
      relPosix.startsWith('services/app-factory/engineering/') ||
      relPosix.startsWith('services/ai-api/skills/') ||
      relPosix.startsWith('services/ai-api/agents/')
    ) {
      continue;
    }

    const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;

    for (let idx = 0; idx < lines.length; idx += 1) {
      const rawLine = lines[idx];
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

      const { spans } = parseInlineCodeLine(rawLine);
      for (const span of spans) {
        if (!REPO_PATH_RE.test(span)) continue;
        if (
          span.includes('..') ||
          span.includes('/dist/') ||
          span.endsWith('/dist') ||
          span.includes('/distribution/') ||
          span.endsWith('/distribution/') ||
          IGNORED_RUNTIME_MOUNT_RE.test(span)
        ) {
          continue;
        }
        checkedPathCount += 1;
        if (!fs.existsSync(path.join(rootDir, span))) {
          violations.push({
            rule: 'stale-code-path',
            file: relPosix,
            line: idx + 1,
            message: `Inline code references non-existent repository path "${span}"`,
          });
        }
      }
    }
  }

  return { checkedPathCount };
}

function checkDeadLinks(rootDir, files, violations) {
  let mdCount = 0;
  let linkCount = 0;
  const resolvedRoot = path.resolve(rootDir);

  for (const { fullPath, relPosix } of files) {
    if (!relPosix.toLowerCase().endsWith('.md')) continue;
    mdCount += 1;

    const links = extractMarkdownLinks(fs.readFileSync(fullPath, 'utf8'));
    const baseDir = path.dirname(fullPath);

    for (const link of links) {
      linkCount += 1;
      const resolved = link.fileTarget.startsWith('/')
        ? path.resolve(resolvedRoot, `.${link.fileTarget}`)
        : path.resolve(baseDir, link.fileTarget);
      const relToRoot = path.relative(resolvedRoot, resolved);
      const escapesRepo = relToRoot.startsWith('..') || path.isAbsolute(relToRoot);

      if (escapesRepo || !fs.existsSync(resolved)) {
        violations.push({
          rule: 'dead-link',
          file: relPosix,
          line: link.line,
          message: escapesRepo
            ? `Relative link "${link.rawTarget}" escapes repository root`
            : `Broken relative link "${link.rawTarget}" (resolved to ${toPosix(relToRoot)})`,
        });
      }
    }
  }

  return { mdCount, linkCount };
}

function checkPackageScripts(rootDir, violations) {
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    violations.push({ rule: 'ghost-script', file: 'package.json', line: 1, message: 'Root package.json not found' });
    return { scriptRefCount: 0 };
  }

  const pkgText = fs.readFileSync(pkgPath, 'utf8');
  const pkgLines = pkgText.split(/\r?\n/);
  const scripts = JSON.parse(pkgText).scripts ?? {};
  const scriptRefRe = /(?:^|[\s"'`=])(scripts\/[A-Za-z0-9._/-]+\.(?:mjs|sh))\b/g;
  let scriptRefCount = 0;

  for (const [name, cmd] of Object.entries(scripts)) {
    if (typeof cmd !== 'string') continue;
    const lineIdx = pkgLines.findIndex((l) => l.includes(`"${name}"`));
    const line = lineIdx === -1 ? 1 : lineIdx + 1;
    let match;
    while ((match = scriptRefRe.exec(cmd)) !== null) {
      const scriptRel = match[1];
      scriptRefCount += 1;
      if (!fs.existsSync(path.join(rootDir, scriptRel))) {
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

function checkBlacklist(files, violations) {
  let scannedTextFiles = 0;

  for (const { fullPath, relPosix } of files) {
    if (
      relPosix === 'pnpm-lock.yaml' ||
      relPosix.endsWith('/pnpm-lock.yaml') ||
      relPosix === 'package-lock.json' ||
      relPosix.endsWith('/package-lock.json') ||
      BINARY_EXTENSIONS.has(path.extname(relPosix).toLowerCase())
    ) {
      continue;
    }

    let content;
    try {
      const buf = fs.readFileSync(fullPath);
      if (buf.includes(0)) continue;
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

    if (!hasLanIp && !hasDeepPatterns && !hasLegacyAppId) continue;

    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (hasLanIp && line.includes(FORBIDDEN_LAN_IP)) {
        violations.push({
          rule: 'blacklist-lan-ip',
          file: relPosix,
          line: i + 1,
          message: 'Forbidden hardcoded private LAN IP found; move private host config to .env.deploy.local',
        });
      }
      if (hasDeepPatterns && line.includes(FORBIDDEN_DEEP_PATTERNS)) {
        violations.push({
          rule: 'blacklist-deep-patterns',
          file: relPosix,
          line: i + 1,
          message: `Forbidden deep import path "${FORBIDDEN_DEEP_PATTERNS}*" found; use "@swhi/system-ui" or "@swhi/system-ui/patterns"`,
        });
      }
      if (hasLegacyAppId && line.includes(FORBIDDEN_LEGACY_APP_ID)) {
        violations.push({
          rule: 'blacklist-legacy-app-id',
          file: relPosix,
          line: i + 1,
          message: `Forbidden retired identifier "${FORBIDDEN_LEGACY_APP_ID}" found; use "files.workspace"`,
        });
      }
    }
  }

  return { scannedTextFiles };
}

export function runDocChecks(rootDir = DEFAULT_ROOT) {
  const startedAt = performance.now();
  const violations = [];
  const files = collectRepoFiles(rootDir);
  const { checkedPathCount } = checkLivingDocsHygiene(rootDir, files, violations);
  const { mdCount, linkCount } = checkDeadLinks(rootDir, files, violations);
  const { scriptRefCount } = checkPackageScripts(rootDir, violations);
  const { scannedTextFiles } = checkBlacklist(files, violations);
  checkLivingDocsCompleteness(rootDir, violations);

  if (fs.existsSync(path.join(rootDir, 'docs', 'operations'))) {
    violations.push({
      rule: 'ops-dir-boundary',
      file: 'docs/operations',
      line: 1,
      message: 'Forbidden directory "docs/operations/" exists; consolidate operational docs under "docs/ops/"',
    });
  }

  return {
    ok: violations.length === 0,
    violations,
    stats: {
      mdCount,
      linkCount,
      checkedPathCount,
      scriptRefCount,
      scannedTextFiles,
      durationMs: Math.round(performance.now() - startedAt),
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

  const { mdCount, linkCount, checkedPathCount, scriptRefCount, scannedTextFiles, durationMs } =
    result.stats;
  console.log(
    `Docs gate passed (${mdCount} living Markdown files, ${linkCount} links, ${checkedPathCount} code paths, ${scriptRefCount} root script refs, ${scannedTextFiles} text files in ${durationMs}ms).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
