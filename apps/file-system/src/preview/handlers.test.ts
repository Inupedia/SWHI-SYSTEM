import { describe, expect, it } from 'vitest';
import type { FsEntry } from '@swhi/file-system-contracts';
import { isPreviewableEntry, resolveFsPreviewHandler } from './handlers';

function entry(partial: Partial<FsEntry> & Pick<FsEntry, 'id' | 'name' | 'kind'>): FsEntry {
  return {
    parentId: null,
    sizeBytes: 0,
    ...partial,
  };
}

describe('resolveFsPreviewHandler', () => {
  it('maps folders and common media types', () => {
    expect(resolveFsPreviewHandler(null)).toBe('none');
    expect(resolveFsPreviewHandler(entry({ id: '1', name: 'a', kind: 'folder' }))).toBe('folder');
    expect(
      resolveFsPreviewHandler(entry({ id: '2', name: 'x.png', kind: 'file', mimeType: 'image/png' }))
    ).toBe('image');
    expect(resolveFsPreviewHandler(entry({ id: '3', name: 'doc.pdf', kind: 'file' }))).toBe('pdf');
    expect(resolveFsPreviewHandler(entry({ id: '4', name: 'readme.md', kind: 'file' }))).toBe(
      'markdown'
    );
    expect(
      resolveFsPreviewHandler(entry({ id: '5', name: 'a.txt', kind: 'file', mimeType: 'text/plain' }))
    ).toBe('text');
    expect(resolveFsPreviewHandler(entry({ id: '6', name: 'song.mp3', kind: 'file' }))).toBe(
      'audio'
    );
    expect(resolveFsPreviewHandler(entry({ id: '7', name: 'clip.mp4', kind: 'file' }))).toBe(
      'video'
    );
    expect(resolveFsPreviewHandler(entry({ id: '8', name: 'model.dwg', kind: 'file' }))).toBe(
      'cad'
    );
    expect(resolveFsPreviewHandler(entry({ id: '9', name: 'plan.dxf', kind: 'file' }))).toBe(
      'cad'
    );
    expect(resolveFsPreviewHandler(entry({ id: '10', name: 'a.docx', kind: 'file' }))).toBe(
      'docx'
    );
    expect(resolveFsPreviewHandler(entry({ id: '11', name: 'a.pptx', kind: 'file' }))).toBe(
      'pptx'
    );
    expect(resolveFsPreviewHandler(entry({ id: '12', name: 'a.xlsx', kind: 'file' }))).toBe(
      'sheet'
    );
    expect(resolveFsPreviewHandler(entry({ id: '13', name: 'a.doc', kind: 'file' }))).toBe(
      'office-legacy'
    );
    expect(resolveFsPreviewHandler(entry({ id: '14', name: 'a.ppt', kind: 'file' }))).toBe(
      'office-legacy'
    );
  });

  it('isPreviewableEntry excludes folder, unknown, DWG, and legacy Office', () => {
    expect(isPreviewableEntry(entry({ id: '1', name: 'a', kind: 'folder' }))).toBe(false);
    expect(isPreviewableEntry(entry({ id: '2', name: 'a.png', kind: 'file' }))).toBe(true);
    expect(isPreviewableEntry(entry({ id: '3', name: 'a.dwg', kind: 'file' }))).toBe(false);
    expect(isPreviewableEntry(entry({ id: '4', name: 'a.dxf', kind: 'file' }))).toBe(true);
    expect(isPreviewableEntry(entry({ id: '5', name: 'a.docx', kind: 'file' }))).toBe(true);
    expect(isPreviewableEntry(entry({ id: '6', name: 'a.xlsx', kind: 'file' }))).toBe(true);
    expect(isPreviewableEntry(entry({ id: '7', name: 'a.pptx', kind: 'file' }))).toBe(true);
    expect(isPreviewableEntry(entry({ id: '8', name: 'a.doc', kind: 'file' }))).toBe(false);
  });
});
