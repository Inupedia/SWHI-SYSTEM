import { describe, expect, it } from 'vitest';
import type { FsEntry } from '@swhi/file-system-contracts';
import { DirListCache } from './dirListCache';

const sample = (id: string): FsEntry => ({
  id,
  name: id,
  kind: 'file',
  parentId: null,
  sizeBytes: 1,
});

describe('DirListCache', () => {
  it('builds stable keys and LRU-evicts past capacity', () => {
    const cache = new DirListCache();
    expect(DirListCache.key('personal', null)).toBe('personal|root');
    expect(DirListCache.key('local:m1', 'local:m1:a')).toBe('local:m1|local:m1:a');

    for (let i = 0; i < 45; i += 1) {
      cache.set(DirListCache.key('s', `p${i}`), [sample(`f${i}`)]);
    }
    expect(cache.get(DirListCache.key('s', 'p0'))).toBeUndefined();
    expect(cache.get(DirListCache.key('s', 'p44'))?.entries[0]?.id).toBe('f44');
  });

  it('promotes on get and invalidates by prefix', () => {
    const cache = new DirListCache();
    cache.set('personal|root', [sample('a')]);
    cache.set('personal|child', [sample('b')]);
    cache.set('trash|root', [sample('c')]);
    expect(cache.get('personal|root')?.entries[0]?.id).toBe('a');
    cache.invalidate('personal');
    expect(cache.get('personal|root')).toBeUndefined();
    expect(cache.get('trash|root')?.entries[0]?.id).toBe('c');
  });
});
