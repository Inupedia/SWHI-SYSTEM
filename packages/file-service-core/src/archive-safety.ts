import path from 'node:path';

export const ARCHIVE_ENTRY_LIMIT = 10_000;
export const ARCHIVE_MAX_TOTAL_BYTES = 4 * 1024 * 1024 * 1024;
export const ARCHIVE_MAX_FILE_BYTES = 512 * 1024 * 1024;

/** Reject zip-slip and absolute / backslash-escaped archive member paths. */
export function assertSafeArchiveEntryPath(entryName: string, destRoot: string): string {
  const cleaned = entryName.replace(/\\/g, '/');
  if (
    cleaned.startsWith('/') ||
    cleaned.includes('\0') ||
    cleaned.split('/').some((p) => p === '..')
  ) {
    throw new Error('ZIP_SLIP');
  }
  const target = path.resolve(destRoot, cleaned);
  const root = path.resolve(destRoot);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (target !== root && !target.startsWith(rootWithSep)) {
    throw new Error('ZIP_SLIP');
  }
  return target;
}
