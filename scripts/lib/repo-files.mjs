import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const IGNORED_DIR_NAMES = new Set([
  '.git',
  'node_modules',
  'dist',
  '.turbo',
  'coverage',
  'test-results',
  'playwright-report',
  '.cache',
  '.factory-dev',
  '.factory-runtime',
  '.tools',
  '.impeccable',
  '.pnpm-store',
  'vendor',
]);

/** Root-relative ignored directories (never matched by bare basename so nested `src/runtime` stays scanned). */
export const IGNORED_ROOT_REL_PREFIXES = [
  'runtime/',
  'infra/app-factory/template/',
  'infra/app-factory/skills/',
  'infra/app-factory/hidden-tests/',
  'infra/app-factory/distribution/',
  'infra/app-factory/ms-playwright/',
];

const GIT_MAX_BUFFER = 32 * 1024 * 1024;

export function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

/**
 * Counts lines identically to POSIX `wc -l` / editor line numbers without
 * inflating trailing-newline POSIX files by +1 ("" -> 0, "a\nb\n" -> 2, "a\nb" -> 2).
 */
export function countLines(text) {
  if (!text) return 0;
  return text.replace(/\r?\n$/, '').split(/\r?\n/).length;
}

function isIgnoredRelDir(relPosix) {
  const withSlash = `${relPosix}/`;
  return IGNORED_ROOT_REL_PREFIXES.some((prefix) => withSlash.startsWith(prefix));
}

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
      if (seen.has(relPosix) || isIgnoredRelDir(relPosix)) continue;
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

      files.push({ fullPath: path.resolve(fullPath), relPosix });
    }
    return files;
  } catch {
    return null;
  }
}

function walkFallbackFiles(rootDir, currentDir = rootDir, out = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPosix = toPosix(path.relative(rootDir, fullPath));

    if (entry.isDirectory()) {
      if (IGNORED_DIR_NAMES.has(entry.name) || isIgnoredRelDir(relPosix)) {
        continue;
      }
      walkFallbackFiles(rootDir, fullPath, out);
    } else if (entry.isFile()) {
      out.push({ fullPath: path.resolve(fullPath), relPosix });
    }
  }
  return out;
}

export function collectRepoFiles(rootDir) {
  return listGitFiles(rootDir) ?? walkFallbackFiles(rootDir);
}

/**
 * Parses multi-backtick inline code spans on a single line, returning both:
 *  - `cleanLine`: line with inline code replaced by spaces (preserving column offsets)
 *  - `spans`: extracted trimmed inline code span strings
 */
export function parseInlineCodeLine(line) {
  let cleanLine = '';
  const spans = [];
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
        spans.push(line.slice(i + ticks, closeIdx).trim());
        cleanLine += ' '.repeat(closeIdx + ticks - i);
        i = closeIdx + ticks;
        continue;
      }
    }
    cleanLine += line[i];
    i += 1;
  }

  return { cleanLine, spans };
}
