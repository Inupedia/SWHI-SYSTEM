import { describe, expect, it } from 'vitest';
import type { FsEntry } from '@swhi/file-system-contracts';
import {
  encodeFsEntriesDrag,
  FS_ENTRIES_DRAG_MIME,
  parseFsEntriesDrag,
} from './fsDrag';

describe('fsDrag', () => {
  it('round-trips entry snapshots for shelf drop', () => {
    const entries: FsEntry[] = [
      {
        id: 'f1',
        name: 'a.pdf',
        kind: 'file',
        parentId: 'root',
        sizeBytes: 12,
        mimeType: 'application/pdf',
      },
      {
        id: 'd1',
        name: 'docs',
        kind: 'folder',
        parentId: 'root',
      },
    ];
    const raw = encodeFsEntriesDrag('personal', entries);
    const parsed = parseFsEntriesDrag(raw);
    expect(parsed?.section).toBe('personal');
    expect(parsed?.entries).toHaveLength(2);
    expect(parsed?.entries[0]?.name).toBe('a.pdf');
    expect(FS_ENTRIES_DRAG_MIME).toBe('application/x-swhi-fs-entries');
  });

  it('rejects trash-shaped malformed payloads', () => {
    expect(parseFsEntriesDrag('not-json')).toBeNull();
    expect(parseFsEntriesDrag(JSON.stringify({ version: 2, section: 'x', entries: [] }))).toBeNull();
  });
});
