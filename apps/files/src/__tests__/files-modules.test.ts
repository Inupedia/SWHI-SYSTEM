import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import { formatBytes, resolveFileHandler } from '../file-handlers';
import {
  applySelectionRemove,
  applySelectionToggle,
  emptySelection,
} from '../features/selection/useFileSelection';
import {
  personalRoot,
  pushNavigationHistory,
  resolveFilesRoute,
  stepNavigationHistory,
  type NavigationHistoryState,
} from '../features/navigator/useFilesNavigation';
import { canDropItemsAt, filterDropCandidates } from '../features/browser/useFileDrag';
import { isFolderBlockedForMove } from '../features/file-operations/DestinationDialog';
import { validateFileName } from '../features/file-operations/useFileOperations';
import { filesToUpload, readDroppedUploads } from '../features/transfers/directoryUploads';
import { scanInProgress } from '../features/mounts/StorageLocationsDialog';
import {
  buildLocalMountFromFileList,
  queryLocalDirectoryPermission,
  readLocalDirectory,
  type LocalMountState,
} from '../local-fs';

function makeNode(overrides: Partial<FileNode> = {}): FileNode {
  return {
    id: 'node-1',
    locationId: 'space.personal',
    parentId: null,
    kind: 'file',
    name: 'report.pdf',
    virtualPath: '/report.pdf',
    mimeType: 'application/pdf',
    extension: 'pdf',
    sizeBytes: 1024,
    sha256: null,
    etag: null,
    version: 1,
    tags: [],
    ownerLogin: 'alice',
    status: 'active',
    isFavorite: false,
    readOnly: false,
    canBrowseLocation: true,
    capabilities: ['open', 'preview', 'download', 'copy', 'move', 'rename', 'trash'],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-08T00:00:00Z',
    trashedAt: null,
    resourceRef: {
      resourceId: 'node-1',
      kind: 'file',
      appId: 'files.workspace',
      locationId: 'space.personal',
      name: 'report.pdf',
      route: '/location/space.personal?node=node-1',
    },
    ...overrides,
  };
}

describe('useFileSelection pure transitions', () => {
  const ordered = ['a', 'b', 'c', 'd', 'e'];

  it('handles single click, shift range (forward/backward), and additive toggle', () => {
    let state = applySelectionToggle(emptySelection, 'b', ordered, false, false);
    expect(state).toEqual({ ids: ['b'], active: 'b', anchor: 'b' });

    // Shift-click forward to d
    state = applySelectionToggle(state, 'd', ordered, true, false);
    expect(state).toEqual({ ids: ['b', 'c', 'd'], active: 'd', anchor: 'b' });

    // Shift-click backward to a (keeps anchor b)
    state = applySelectionToggle(state, 'a', ordered, true, false);
    expect(state).toEqual({ ids: ['a', 'b'], active: 'a', anchor: 'b' });

    // Additive Cmd/Ctrl click e
    state = applySelectionToggle(state, 'e', ordered, false, true);
    expect(state).toEqual({ ids: ['a', 'b', 'e'], active: 'e', anchor: 'e' });

    // Additive Cmd/Ctrl toggle off b
    state = applySelectionToggle(state, 'b', ordered, false, true);
    expect(state.ids).toEqual(['a', 'e']);
  });

  it('updates active and anchor cleanly when selected items are removed', () => {
    const removed = applySelectionRemove(
      { ids: ['a', 'b', 'c'], active: 'b', anchor: 'b' },
      new Set(['b'])
    );
    expect(removed).toEqual({ ids: ['a', 'c'], active: 'a', anchor: 'a' });

    const unchanged = applySelectionRemove(
      { ids: ['a', 'c'], active: 'a', anchor: 'a' },
      new Set(['z'])
    );
    expect(unchanged.ids).toEqual(['a', 'c']);
  });
});

describe('useFilesNavigation history & deep-link routing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tracks history, deduplicates identical visits, truncates forward branch, and caps at 100 entries', () => {
    let state: NavigationHistoryState = { history: [personalRoot], index: 0 };
    const project = { kind: 'location' as const, locationId: 'space.project' };
    const trash = { kind: 'smart' as const, view: 'trash' as const, label: '回收站' };

    state = pushNavigationHistory(state, personalRoot);
    expect(state.history).toHaveLength(1);

    state = pushNavigationHistory(state, project);
    state = pushNavigationHistory(state, trash);
    expect(state.index).toBe(2);

    state = stepNavigationHistory(state, -1);
    expect(state.history[state.index]).toEqual(project);

    // Visiting a new location discards the forward entry (trash)
    state = pushNavigationHistory(state, { kind: 'local' });
    expect(state.history).toHaveLength(3);
    expect(state.history[2]).toEqual({ kind: 'local' });

    // History cap at 100
    for (let i = 0; i < 120; i += 1) {
      state = pushNavigationHistory(state, { kind: 'location', locationId: 'space.personal', parentId: `dir-${i}` });
    }
    expect(state.history).toHaveLength(100);
    expect(state.index).toBe(99);
  });

  it('resolves location, smart view, local, and deep-link node routes accurately', async () => {
    const signal = new AbortController().signal;
    expect(await resolveFilesRoute('/local', signal)).toEqual({ kind: 'local' });
    expect(await resolveFilesRoute('/view/favorites', signal)).toEqual({
      kind: 'smart',
      view: 'favorites',
      label: '收藏',
    });
    expect(await resolveFilesRoute('/view/unknown', signal)).toBeNull();
    expect(await resolveFilesRoute('/location/space.project', signal)).toEqual({
      kind: 'location',
      locationId: 'space.project',
    });

    // Deep link to a node inside a browsable location
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            node: makeNode({ id: 'n-9', locationId: 'space.project', parentId: 'folder-2', canBrowseLocation: true }),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
    );
    expect(await resolveFilesRoute('/location/space.personal?node=n-9', signal)).toEqual({
      kind: 'location',
      locationId: 'space.project',
      parentId: 'folder-2',
      focusId: 'n-9',
    });

    // Deep link to a shared-only node (user cannot browse the source location)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            node: makeNode({ id: 'n-shared', locationId: 'space.personal', parentId: 'folder-x', canBrowseLocation: false }),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
    );
    expect(await resolveFilesRoute('/location/space.personal?node=n-shared', signal)).toEqual({
      kind: 'smart',
      view: 'shared',
      label: '与我共享',
      focusId: 'n-shared',
    });
  });
});

describe('useFileDrag drop candidate guards', () => {
  it('blocks dropping into self, current parent, or own descendant folder, and checks relocate permission', () => {
    const folder = makeNode({
      id: 'dir-1',
      kind: 'folder',
      name: 'Design',
      virtualPath: '/Design',
      locationId: 'space.personal',
      parentId: null,
      capabilities: ['open', 'move'],
    });
    const relocatable = makeNode({
      id: 'file-2',
      locationId: 'space.personal',
      parentId: 'dir-1',
      virtualPath: '/Design/spec.pdf',
      capabilities: ['open', 'move', 'relocate'],
    });

    // Self drop blocked
    expect(filterDropCandidates([folder], { locationId: 'space.personal', parentId: 'dir-1' }, '/Design')).toEqual([]);
    // Descendant drop blocked
    expect(filterDropCandidates([folder], { locationId: 'space.personal', parentId: 'dir-child' }, '/Design/Sub')).toEqual([]);
    // Same parent drop blocked
    expect(filterDropCandidates([relocatable], { locationId: 'space.personal', parentId: 'dir-1' }, '/Design')).toEqual([]);
    // Cross-location requires relocate capability
    expect(canDropItemsAt([folder], { locationId: 'space.project', parentId: null })).toBe(false);
    expect(canDropItemsAt([relocatable], { locationId: 'space.project', parentId: null })).toBe(true);
    // Same-location different folder allowed
    expect(canDropItemsAt([folder], { locationId: 'space.personal', parentId: 'dir-other' }, '/Other')).toBe(true);
  });
});

describe('directoryUploads & local-fs helpers', () => {
  it('extracts relative directory structure and preserves dropped empty directories', async () => {
    const file = new File(['hello'], 'plan.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'ProjectA/Docs/plan.pdf' });

    expect(filesToUpload([file], false)).toEqual([{ file, directories: [] }]);
    expect(filesToUpload([file], true)).toEqual([{ file, directories: ['ProjectA', 'Docs'] }]);

    const emptyDirEntry = {
      isFile: false,
      isDirectory: true,
      name: 'EmptySub',
      createReader: () => ({
        readEntries: (cb: (entries: FileSystemEntry[]) => void) => cb([]),
      }),
    } as unknown as FileSystemDirectoryEntry;

    let readOnce = false;
    const rootDirEntry = {
      isFile: false,
      isDirectory: true,
      name: 'RootFolder',
      createReader: () => ({
        readEntries: (cb: (entries: FileSystemEntry[]) => void) => {
          if (!readOnce) {
            readOnce = true;
            cb([emptyDirEntry]);
          } else {
            cb([]);
          }
        },
      }),
    } as unknown as FileSystemDirectoryEntry;

    const transfer = {
      items: [{ kind: 'file', webkitGetAsEntry: () => rootDirEntry, getAsFile: () => null }],
      files: [],
    } as unknown as DataTransfer;

    const dropped = await readDroppedUploads(transfer);
    expect(dropped).toEqual([{ directories: ['RootFolder', 'EmptySub'] }]);
  });

  it('builds snapshot local mounts excluding dotfiles, reads on-demand by parentPath, and queries permissions', async () => {
    const f1 = new File(['abc'], 'a.txt', { type: 'text/plain', lastModified: 1_700_000_000_000 });
    Object.defineProperty(f1, 'webkitRelativePath', { value: 'Work/Sub/a.txt' });
    const hidden = new File(['secret'], '.DS_Store', { type: 'application/octet-stream' });
    Object.defineProperty(hidden, 'webkitRelativePath', { value: 'Work/.DS_Store' });
    const hiddenDirFile = new File(['x'], 'config', { type: 'text/plain' });
    Object.defineProperty(hiddenDirFile, 'webkitRelativePath', { value: 'Work/.git/config' });

    const mount = buildLocalMountFromFileList([f1, hidden, hiddenDirFile] as unknown as FileList);
    expect(mount).not.toBeNull();
    expect(mount?.rootName).toBe('Work');
    expect(await queryLocalDirectoryPermission(mount!)).toBe('granted');

    const rootEntries = await readLocalDirectory(mount!, '', new AbortController().signal);
    expect(rootEntries.map((e) => `${e.kind}:${e.name}`)).toEqual(['folder:Sub']);

    const subEntries = await readLocalDirectory(mount!, 'Sub', new AbortController().signal);
    expect(subEntries.map((e) => `${e.kind}:${e.name}`)).toEqual(['file:a.txt']);

    // Native mount rejects with NotAllowedError when permission is prompt
    const nativeMount: LocalMountState = {
      id: 'native-1',
      mode: 'native',
      rootName: 'Drawings',
      handle: {
        kind: 'directory',
        name: 'Drawings',
        queryPermission: async () => 'prompt',
        entries: async function* () {},
      } as unknown as Extract<LocalMountState, { mode: 'native' }>['handle'],
    };
    expect(await queryLocalDirectoryPermission(nativeMount)).toBe('prompt');
    await expect(readLocalDirectory(nativeMount, '', new AbortController().signal)).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
  });
});

describe('file-handlers & mount scan helpers', () => {
  it('resolves built-in renderers across document, media, worksheet, CAD, and BIM formats', () => {
    expect(resolveFileHandler('pdf', '')?.renderer).toBe('pdf');
    expect(resolveFileHandler('xlsx', '')?.renderer).toBe('worksheet');
    expect(resolveFileHandler('docx', '')?.renderer).toBe('office');
    expect(resolveFileHandler('pptx', '')?.renderer).toBe('office');
    expect(resolveFileHandler('dwg', '')?.renderer).toBe('cad');
    expect(resolveFileHandler('ifc', '')?.renderer).toBe('bim');
    expect(resolveFileHandler('', 'image/png')?.renderer).toBe('image');
    expect(resolveFileHandler('bin', 'application/octet-stream')).toBeNull();

    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(2 * 1024 ** 4)).toBe('2.00 TB');
  });

  it('identifies active mount scan phases accurately', () => {
    const base = { id: 'loc.nas', name: 'NAS', category: 'location', mode: 'external_ro', status: 'online' } as StorageLocation;
    expect(scanInProgress({ ...base, scan: { phase: 'queued', scanned: 0, indexed: 0, missing: 0, errorCode: null } })).toBe(true);
    expect(scanInProgress({ ...base, scan: { phase: 'scanning', scanned: 10, indexed: 0, missing: 0, errorCode: null } })).toBe(true);
    expect(scanInProgress({ ...base, scan: { phase: 'indexing', scanned: 10, indexed: 5, missing: 0, errorCode: null } })).toBe(true);
    expect(scanInProgress({ ...base, scan: { phase: 'complete', scanned: 10, indexed: 10, missing: 0, errorCode: null } })).toBe(false);
    expect(scanInProgress({ ...base, scan: { phase: 'failed', scanned: 10, indexed: 0, missing: 0, errorCode: 'ERR' } })).toBe(false);
    expect(scanInProgress(base)).toBe(false);
  });
});

describe('file operation validation & canonical history regressions', () => {
  it('validates folder and file names against empty, overlong, and path-separator inputs', () => {
    expect(validateFileName('')).toBeTruthy();
    expect(validateFileName('   ')).toBeTruthy();
    expect(validateFileName('.')).toBeTruthy();
    expect(validateFileName('..')).toBeTruthy();
    expect(validateFileName('a/b')).toBeTruthy();
    expect(validateFileName('a\\b')).toBeTruthy();
    expect(validateFileName('x'.repeat(201))).toBeTruthy();
    expect(validateFileName('设计图纸 v2.dwg')).toBeNull();
  });

  it('blocks moving a folder into itself or any of its descendants in the same location', () => {
    const src = makeNode({
      id: 'dir-root',
      kind: 'folder',
      locationId: 'space.personal',
      virtualPath: '/Projects',
    });
    expect(
      isFolderBlockedForMove({ id: 'dir-root', locationId: 'space.personal', virtualPath: '/Projects' }, [src])
    ).toBe(true);
    expect(
      isFolderBlockedForMove({ id: 'dir-sub', locationId: 'space.personal', virtualPath: '/Projects/Sub' }, [src])
    ).toBe(true);
    expect(
      isFolderBlockedForMove({ id: 'dir-sib', locationId: 'space.personal', virtualPath: '/ProjectsArchive' }, [src])
    ).toBe(false);
    expect(
      isFolderBlockedForMove({ id: 'dir-other-loc', locationId: 'space.project', virtualPath: '/Projects/Sub' }, [src])
    ).toBe(false);
  });

  it('deduplicates canonical root locations and preserves search queries in history', () => {
    let state: NavigationHistoryState = {
      history: [{ kind: 'location', locationId: 'space.personal', parentId: undefined }],
      index: 0,
    };
    state = pushNavigationHistory(state, { kind: 'location', locationId: 'space.personal', parentId: null });
    expect(state.history).toHaveLength(1);

    state = pushNavigationHistory(state, { kind: 'smart', view: 'search', label: '搜索结果', query: '水库' });
    state = pushNavigationHistory(state, { kind: 'smart', view: 'search', label: '搜索结果', query: '水库' });
    expect(state.history).toHaveLength(2);
    expect(state.history[1]).toEqual({ kind: 'smart', view: 'search', label: '搜索结果', query: '水库' });
  });
});
