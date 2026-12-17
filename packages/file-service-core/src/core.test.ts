import { describe, expect, it } from 'vitest';
import { ARCHIVE_ENTRY_LIMIT, assertSafeArchiveEntryPath } from './archive-safety.js';
import { resolveInsideRoot } from './path-jail.js';

describe('file-service-core', () => {
  it('rejects path escape and zip-slip', () => {
    expect(() => resolveInsideRoot('/data/root', '../etc/passwd')).toThrow(/PATH_ESCAPE/);
    expect(() => assertSafeArchiveEntryPath('../evil.txt', '/tmp/out')).toThrow(/ZIP_SLIP/);
    expect(() => assertSafeArchiveEntryPath('/abs.txt', '/tmp/out')).toThrow(/ZIP_SLIP/);
    expect(ARCHIVE_ENTRY_LIMIT).toBe(10_000);
  });
});
