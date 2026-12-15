import { describe, expect, it } from 'vitest';
import type { FsEntry } from '@swhi/file-system-contracts';
import { DirModel, MAX_INLINE_DELTA_COST } from './dir-model.js';
import { SelectionModel } from './selection.js';
import { parseSearchQuery } from './search-query.js';
import { compareFolders } from './compare.js';
import { ShelfStore } from './shelf.js';

function entry(id: string, name: string, size = 1): FsEntry {
  return { id, name, kind: 'file', parentId: 'root', sizeBytes: size };
}

describe('file-system-core', () => {
  it('DirModel applies deltas and requests rescan over cost budget', () => {
    const model = new DirModel('loc:1');
    const gen = model.bumpGeneration();
    model.applySnapshot(gen, [entry('a', 'a.txt')], true);
    expect(model.applyDelta({
      locationKey: 'loc:1',
      generation: gen,
      added: [entry('b', 'b.txt')],
      updated: [],
      removedIds: [],
    })).toBe('Applied');
    expect(model.entries).toHaveLength(2);

    const heavy = Array.from({ length: MAX_INLINE_DELTA_COST + 1 }, (_, i) =>
      entry(`n${i}`, `n${i}.txt`)
    );
    expect(
      model.applyDelta({
        locationKey: 'loc:1',
        generation: gen,
        added: heavy,
        updated: [],
        removedIds: [],
      })
    ).toBe('NeedsRescan');
  });

  it('SelectionModel supports range and invert', () => {
    const sel = new SelectionModel();
    const ids = ['a', 'b', 'c', 'd'];
    sel.setCursor('a', true);
    sel.selectRange(ids, 'c');
    expect([...sel.selectedIds]).toEqual(['a', 'b', 'c']);
    sel.invert(ids);
    expect([...sel.selectedIds].sort()).toEqual(['d']);
  });

  it('parseSearchQuery extracts tokens', () => {
    const ast = parseSearchQuery('图纸 ext:pdf;dwg size:>10mb dm:7d content:"坝体"');
    expect(ast.ext).toEqual(['pdf', 'dwg']);
    expect(ast.sizeMin).toBe(10 * 1024 * 1024);
    expect(ast.modifiedAfter).toBeTruthy();
    expect(ast.content).toBe('坝体');
    expect(ast.freeText).toContain('图纸');
  });

  it('compareFolders marks unique and newer', () => {
    const left = [
      { ...entry('1', 'a.txt', 10), modifiedAt: '2026-01-02T00:00:00.000Z' },
      entry('2', 'only-left.txt'),
    ];
    const right = [
      { ...entry('3', 'a.txt', 10), modifiedAt: '2026-01-01T00:00:00.000Z' },
      entry('4', 'only-right.txt'),
    ];
    const marks = compareFolders(left, right);
    expect(marks.get('1')).toBe('Newer');
    expect(marks.get('2')).toBe('Unique');
    expect(marks.get('4')).toBe('Unique');
  });

  it('ShelfStore never exposes paths and can rebind fingerprint', () => {
    const shelf = new ShelfStore();
    shelf.add({
      sourceKind: 'local_browser',
      fingerprint: { sizeBytes: 10, digest: 'abc', algorithm: 'sha256-head-tail' },
      displayName: 'local.pdf',
    });
    shelf.markMissing(shelf.list()[0]!.bindingId);
    const rebound = shelf.rebindByFingerprint('abc', {
      resourceId: 'r1',
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: 'personal',
      name: 'local.pdf',
    });
    expect(rebound?.status).toBe('ok');
    expect(shelf.toPublicBindings()[0]?.resourceId).toBe('r1');
    expect(JSON.stringify(shelf.toPublicBindings())).not.toMatch(/[A-Za-z]:\\/);
  });
});
