import path from 'node:path';

/**
 * Join a relative key under root and reject traversal before realpath (sync guard).
 * Callers should still `fs.realpath` in I/O paths (see file-api adapter).
 */
export function resolveInsideRoot(rootDir: string, relativeKey: string): string {
  const root = path.resolve(rootDir);
  const normalized = relativeKey.replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized.includes('\0')) {
    throw new Error('PATH_INVALID');
  }
  const candidate = path.resolve(root, normalized);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (candidate !== root && !candidate.startsWith(rootWithSep)) {
    throw new Error('PATH_ESCAPE');
  }
  return candidate;
}
