import { describe, expect, it } from 'vitest';
import {
  backgroundMenuIds,
  buildBackgroundMenu,
  buildEntryMenu,
  buildPathMenu,
  buildShelfMenu,
  entryMenuIds,
  menuSourceFromSection,
  pathMenuIds,
  shelfMenuIds,
} from './buildFsMenu';

describe('menuSourceFromSection', () => {
  it('maps browser sections', () => {
    expect(menuSourceFromSection('personal')).toBe('enterprise');
    expect(menuSourceFromSection('trash')).toBe('trash');
    expect(menuSourceFromSection('local')).toBe('local');
    expect(menuSourceFromSection('nas')).toBe('nas');
    expect(menuSourceFromSection('home')).toBeNull();
  });
});

describe('buildEntryMenu', () => {
  it('enterprise writable: action row + trash label path', () => {
    const built = buildEntryMenu({
      source: 'enterprise',
      entryKind: 'file',
      selectionCount: 1,
      canWrite: true,
      hasClipboard: false,
    });
    expect(entryMenuIds(built)).toEqual({
      actionRow: ['cut', 'copy', 'rename', 'delete'],
      items: ['preview', 'open', 'download', 'shelf', 'inspect', 'copyRef', 'trash'],
    });
    expect(built.items.find((i) => i.id === 'trash')?.label).toBe('移入企业回收站');
  });

  it('enterprise folder offers tab and split', () => {
    const built = buildEntryMenu({
      source: 'enterprise',
      entryKind: 'folder',
      selectionCount: 1,
      canWrite: true,
      hasClipboard: false,
    });
    expect(entryMenuIds(built).items).toEqual([
      'open',
      'openTab',
      'openSplit',
      'shelf',
      'inspect',
      'copyRef',
      'trash',
    ]);
  });

  it('enterprise multi-select uses batch rename on action row', () => {
    const built = buildEntryMenu({
      source: 'enterprise',
      entryKind: 'file',
      selectionCount: 3,
      canWrite: true,
      hasClipboard: false,
    });
    expect(entryMenuIds(built).actionRow).toEqual(['cut', 'copy', 'batchRename', 'delete']);
    expect(entryMenuIds(built).items).toContain('batchRename');
  });

  it('enterprise split + peer write offers peer actions', () => {
    const built = buildEntryMenu({
      source: 'enterprise',
      entryKind: 'file',
      selectionCount: 1,
      canWrite: true,
      hasClipboard: false,
      splitActive: true,
      peerCanWrite: true,
    });
    expect(entryMenuIds(built).items).toContain('copyPeer');
    expect(entryMenuIds(built).items).toContain('movePeer');
  });

  it('enterprise read-only hides write actions', () => {
    const built = buildEntryMenu({
      source: 'enterprise',
      entryKind: 'file',
      selectionCount: 1,
      canWrite: false,
      hasClipboard: false,
    });
    expect(entryMenuIds(built)).toEqual({
      actionRow: ['copy'],
      items: ['preview', 'open', 'download', 'shelf', 'inspect', 'copyRef'],
    });
  });

  it('trash: restore + purge + copyRef', () => {
    const built = buildEntryMenu({
      source: 'trash',
      entryKind: 'file',
      selectionCount: 1,
      canWrite: false,
      hasClipboard: false,
    });
    expect(entryMenuIds(built)).toEqual({
      actionRow: ['restore', 'purge'],
      items: ['inspect', 'copyRef', 'restore', 'purge'],
    });
  });

  it('local hides enterprise trash and download', () => {
    const built = buildEntryMenu({
      source: 'local',
      entryKind: 'file',
      selectionCount: 1,
      canWrite: false,
      hasClipboard: false,
    });
    expect(entryMenuIds(built).actionRow).toEqual(['copy']);
    expect(entryMenuIds(built).items).not.toContain('trash');
    expect(entryMenuIds(built).items).not.toContain('download');
    expect(entryMenuIds(built).items).not.toContain('localDelete');
  });

  it('local mount root offers remove location', () => {
    const built = buildEntryMenu({
      source: 'local',
      entryKind: 'folder',
      selectionCount: 1,
      canWrite: false,
      hasClipboard: false,
      isLocalMountRoot: true,
    });
    expect(entryMenuIds(built).items).toContain('removeLocalMount');
  });

  it('local with FS-N2 capabilities exposes write/shell items', () => {
    const built = buildEntryMenu({
      source: 'local',
      entryKind: 'file',
      selectionCount: 1,
      canWrite: false,
      hasClipboard: false,
      capabilities: {
        localDisks: true,
        nativeRecycleBin: true,
        openWithNativeApp: true,
      },
    });
    const ids = entryMenuIds(built);
    expect(ids.actionRow).toContain('localRename');
    expect(ids.actionRow).toContain('localDelete');
    expect(ids.items).toContain('openWith');
    expect(ids.items).toContain('revealInOs');
    expect(ids.items).toContain('localDelete');
  });

  it('nas folder offers openTab without peer move', () => {
    const built = buildEntryMenu({
      source: 'nas',
      entryKind: 'folder',
      selectionCount: 1,
      canWrite: false,
      hasClipboard: false,
      splitActive: true,
      peerCanWrite: true,
    });
    expect(entryMenuIds(built).items).toEqual([
      'open',
      'openTab',
      'openSplit',
      'shelf',
      'inspect',
      'copy',
    ]);
  });
});

describe('buildBackgroundMenu', () => {
  it('enterprise writable with clipboard offers paste', () => {
    const ids = backgroundMenuIds(
      buildBackgroundMenu({
        source: 'enterprise',
        canWrite: true,
        hasClipboard: true,
        hasLocalMount: false,
      })
    );
    expect(ids[0]).toBe('paste');
    expect(ids).toContain('refresh');
    expect(ids).not.toContain('newFolder');
  });

  it('local offers add directory', () => {
    const built = buildBackgroundMenu({
      source: 'local',
      canWrite: false,
      hasClipboard: false,
      hasLocalMount: false,
    });
    expect(backgroundMenuIds(built)[0]).toBe('authorizeLocal');
    expect(built.items[0]?.label).toBe('添加本地目录…');
  });

  it('local with active mount offers remove location', () => {
    const ids = backgroundMenuIds(
      buildBackgroundMenu({
        source: 'local',
        canWrite: false,
        hasClipboard: false,
        hasLocalMount: true,
        hasActiveLocalMount: true,
      })
    );
    expect(ids).toContain('authorizeLocal');
    expect(ids).toContain('removeLocalMount');
  });
});

describe('buildPathMenu / buildShelfMenu', () => {
  it('path menu includes clear history when available', () => {
    expect(pathMenuIds(buildPathMenu({ hasHistory: true }))).toEqual([
      'copyLocationLabel',
      'editPath',
      'clearHistory',
    ]);
    expect(pathMenuIds(buildPathMenu({ hasHistory: false }))).toEqual([
      'copyLocationLabel',
      'editPath',
    ]);
  });

  it('shelf menu reveal + remove', () => {
    expect(shelfMenuIds(buildShelfMenu({}))).toEqual(['shelfReveal', 'shelfRemove']);
    expect(shelfMenuIds(buildShelfMenu({ inactive: true }))).toEqual(['shelfRemove']);
  });
});
