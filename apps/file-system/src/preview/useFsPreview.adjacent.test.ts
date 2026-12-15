import { describe, expect, it } from 'vitest';
import type { FsEntry } from '@swhi/file-system-contracts';
import { findAdjacentPreviewable } from './useFsPreview';

const file = (id: string, name: string): FsEntry => ({
  id,
  name,
  kind: 'file',
  parentId: null,
  sizeBytes: 1,
});

describe('findAdjacentPreviewable', () => {
  const entries: FsEntry[] = [
    { id: 'd1', name: 'dir', kind: 'folder', parentId: null, sizeBytes: 0 },
    file('i1', 'a.png'),
    file('x1', 'cad.dwg'),
    file('i2', 'b.jpg'),
    file('p1', 'c.pdf'),
  ];

  it('steps among previewable entries only', () => {
    expect(findAdjacentPreviewable(entries, 'i1', 1)?.id).toBe('i2');
    expect(findAdjacentPreviewable(entries, 'i2', 1)?.id).toBe('p1');
    expect(findAdjacentPreviewable(entries, 'p1', 1)).toBeNull();
    expect(findAdjacentPreviewable(entries, 'i2', -1)?.id).toBe('i1');
    expect(findAdjacentPreviewable(entries, 'i1', -1)).toBeNull();
  });
});
