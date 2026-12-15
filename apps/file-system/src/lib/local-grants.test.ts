import { describe, expect, it } from 'vitest';
import {
  buildLocalMountFromFileList,
  isLocalMountRootEntryId,
  listVirtualLocalRoots,
  localAuthorizeCopy,
  localMountRootEntryId,
  localRelativeFromEntryId,
  mountIdFromLocalEntryId,
  storeLocalMount,
  type LocalMount,
} from './local-grants';

function fakeFile(relativePath: string, size = 10): File {
  const name = relativePath.split('/').at(-1) ?? relativePath;
  const file = new File([new Uint8Array(size)], name, { type: 'text/plain' });
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  return file;
}

describe('local-grants', () => {
  it('builds snapshot mount from webkitdirectory FileList', () => {
    const list = {
      length: 2,
      0: fakeFile('Docs/a/readme.txt'),
      1: fakeFile('Docs/b/note.txt'),
      item(i: number) {
        return (this as unknown as Record<number, File>)[i] ?? null;
      },
      [Symbol.iterator]: function* () {
        yield fakeFile('Docs/a/readme.txt');
        yield fakeFile('Docs/b/note.txt');
      },
    } as unknown as FileList;

    const mount = buildLocalMountFromFileList(list);
    expect(mount).not.toBeNull();
    if (!mount || mount.mode !== 'snapshot') throw new Error('expected snapshot mount');
    expect(mount.rootName).toBe('Docs');
    const folders = mount.entries.filter((e) => e.kind === 'folder');
    const files = mount.entries.filter((e) => e.kind === 'file');
    expect(folders.map((f) => f.name).sort()).toEqual(['a', 'b']);
    expect(files).toHaveLength(2);
  });

  it('exposes authorize copy per mode', () => {
    expect(localAuthorizeCopy('native').primaryLabel).toContain('添加');
    expect(localAuthorizeCopy('native').detail).toContain('非整盘');
    expect(localAuthorizeCopy('compatibility').primaryLabel).toContain('兼容');
    expect(localAuthorizeCopy('unsupported').primaryLabel).toBeNull();
  });

  it('strips local entry id prefix', () => {
    expect(localRelativeFromEntryId('local:abc:sub/file.txt', 'abc')).toBe('sub/file.txt');
    expect(localRelativeFromEntryId('local:abc:', 'abc')).toBe('');
    expect(mountIdFromLocalEntryId('local:abc:sub/file.txt')).toBe('abc');
  });

  it('lists virtual local roots for multi-mount', () => {
    const mounts: LocalMount[] = [
      {
        id: 'm1',
        rootName: 'Desktop',
        mode: 'snapshot',
        entries: [],
      },
      {
        id: 'm2',
        rootName: 'Docs',
        mode: 'snapshot',
        entries: [],
      },
    ];
    const roots = listVirtualLocalRoots(mounts);
    expect(roots).toHaveLength(2);
    expect(roots[0]?.id).toBe(localMountRootEntryId('m1'));
    expect(roots[0]?.name).toContain('本次');
    expect(roots[1]?.name).toContain('Docs');
    expect(isLocalMountRootEntryId('local:m1:', mounts)).toBe(true);
    expect(isLocalMountRootEntryId('local:m1:sub', mounts)).toBe(false);
  });

  it('skips IndexedDB for snapshot mounts (no throw)', async () => {
    await expect(
      storeLocalMount({
        id: 'snap',
        rootName: 'Tmp',
        mode: 'snapshot',
        entries: [],
      })
    ).resolves.toBeUndefined();
  });
});
