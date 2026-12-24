// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileNode } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import * as api from '../api';
import { NodeListRowActions } from '../features/browser/NodeListRowActions';
import { FileInspectorDialog } from '../features/inspector/FileInspectorDialog';
import { FilesHeaderActions } from '../features/workspace/FilesHeaderActions';
import { FilesSelectionBar } from '../features/workspace/FilesSelectionBar';

const deleteFileVersionMock = vi.fn().mockResolvedValue(undefined);
const fetchFileVersionsMock = vi.fn();

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    deleteFileVersion: (...args: unknown[]) => deleteFileVersionMock(...args),
    fetchFileVersions: (...args: unknown[]) => fetchFileVersionsMock(...args),
    fetchNodeResourceLinks: vi.fn().mockResolvedValue([]),
  };
});

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof Element.prototype.animate !== 'function') {
  Element.prototype.animate = (() => ({
    cancel() {},
    finish() {},
    pause() {},
    play() {},
    addEventListener() {},
    removeEventListener() {},
    finished: Promise.resolve(),
  })) as unknown as typeof Element.prototype.animate;
}
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

function makeNode(overrides: Partial<FileNode> = {}): FileNode {
  return {
    id: 'node-ptr-1',
    locationId: 'space.personal',
    parentId: null,
    kind: 'file',
    name: '施工组织设计.pdf',
    virtualPath: '/施工组织设计.pdf',
    mimeType: 'application/pdf',
    extension: 'pdf',
    sizeBytes: 8192,
    sha256: null,
    etag: '"v3"',
    version: 3,
    tags: [],
    ownerLogin: 'alice',
    ownerDisplayName: '林知夏',
    status: 'active',
    isFavorite: false,
    readOnly: false,
    canBrowseLocation: true,
    capabilities: [
      'open',
      'preview',
      'download',
      'copy',
      'move',
      'rename',
      'favorite',
      'trash',
      'version',
      'share',
    ],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
    trashedAt: null,
    resourceRef: {
      resourceId: 'node-ptr-1',
      kind: 'file',
      appId: 'files.workspace',
      locationId: 'space.personal',
      name: '施工组织设计.pdf',
      route: '/location/space.personal?node=node-ptr-1',
    },
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  deleteFileVersionMock.mockClear();
  fetchFileVersionsMock.mockReset();
});

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
});

describe('Files pointer-only deletion UX (row actions, bulk bar, empty trash, version cleanup)', () => {
  it('renders explicit row trash button only when node has trash capability (hidden for read-only share recipients)', async () => {
    const onTrash = vi.fn();
    const writableNode = makeNode({ id: 'node-writable' });
    const sharedReadOnlyNode = makeNode({
      id: 'node-shared-ro',
      capabilities: ['open', 'preview', 'download', 'favorite'],
    });

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <div>
            <NodeListRowActions
              node={writableNode}
              inPickerMode={false}
              actionTabIndex={0}
              onPreview={() => {}}
              onFavorite={() => {}}
              onPurge={() => {}}
              onRestore={() => {}}
              onTrash={onTrash}
            />
            <NodeListRowActions
              node={sharedReadOnlyNode}
              inPickerMode={false}
              actionTabIndex={0}
              onPreview={() => {}}
              onFavorite={() => {}}
              onPurge={() => {}}
              onRestore={() => {}}
              onTrash={onTrash}
            />
          </div>
        </SystemUIProvider>
      );
    });

    const writableTrashBtn = container.querySelector<HTMLButtonElement>('[data-testid="row-trash-node-writable"]');
    const roTrashBtn = container.querySelector('[data-testid="row-trash-node-shared-ro"]');
    expect(writableTrashBtn).toBeTruthy();
    expect(roTrashBtn).toBeNull();

    await act(async () => {
      writableTrashBtn!.click();
    });
    expect(onTrash).toHaveBeenCalledWith(writableNode);
  });

  it('renders FilesSelectionBar for active multi-select and Trash multi-select, plus Empty Trash button in header', async () => {
    const n1 = makeNode({ id: 'n1', name: '文件A.pdf' });
    const n2 = makeNode({ id: 'n2', name: '文件B.pdf' });
    const t1 = makeNode({
      id: 't1',
      name: '已删文件.pdf',
      status: 'trashed',
      capabilities: ['restore', 'purge'],
    });
    const onTrash = vi.fn();
    const onPurge = vi.fn();
    const onEmptyTrash = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <FilesHeaderActions
            section={{ kind: 'smart', view: 'trash', label: '回收站' }}
            currentLocation={null}
            canWriteHere={false}
            activeTransfers={0}
            clipboard={null}
            currentDestination={null}
            hasSelectableItems
            selectingAll={false}
            syncingNas={false}
            purgeableNodesCount={1}
            onEmptyTrash={onEmptyTrash}
            onNewFolder={() => {}}
            onUploadFileClick={() => {}}
            onUploadDirectoryClick={() => {}}
            onOpenTransfers={() => {}}
            onPasteClipboard={() => {}}
            onOpenSearch={() => {}}
            onSelectAll={() => {}}
            onOpenMounts={() => {}}
            onSyncNas={() => {}}
            onConnectNas={() => {}}
          />
          <FilesSelectionBar
            selectedNodes={[n1, n2]}
            onClearSelection={() => {}}
            onDownload={() => {}}
            onShare={() => {}}
            onMove={() => {}}
            onRename={() => {}}
            onBatchRename={() => {}}
            onTrash={onTrash}
            onRestore={() => {}}
            onRestoreMany={() => {}}
            onPurge={() => {}}
          />
          <FilesSelectionBar
            selectedNodes={[t1]}
            onClearSelection={() => {}}
            onDownload={() => {}}
            onShare={() => {}}
            onMove={() => {}}
            onRename={() => {}}
            onBatchRename={() => {}}
            onTrash={() => {}}
            onRestore={() => {}}
            onRestoreMany={() => {}}
            onPurge={onPurge}
          />
        </SystemUIProvider>
      );
    });

    const emptyTrashBtn = container.querySelector<HTMLButtonElement>('[data-testid="btn-empty-trash"]');
    expect(emptyTrashBtn?.textContent).toContain('清空回收站');
    await act(async () => {
      emptyTrashBtn!.click();
    });
    expect(onEmptyTrash).toHaveBeenCalledTimes(1);

    const bulkTrashBtn = container.querySelector<HTMLButtonElement>('[data-testid="bulk-btn-trash"]');
    expect(bulkTrashBtn?.textContent).toContain('移至回收站 (2)');
    await act(async () => {
      bulkTrashBtn!.click();
    });
    expect(onTrash).toHaveBeenCalledWith([n1, n2]);

    const bulkPurgeBtn = container.querySelector<HTMLButtonElement>('[data-testid="bulk-btn-purge"]');
    expect(bulkPurgeBtn?.textContent).toContain('彻底删除');
    await act(async () => {
      bulkPurgeBtn!.click();
    });
    expect(onPurge).toHaveBeenCalledWith([t1]);
  });

  it('allows deleting only non-current standard historical version pointers in FileInspectorDialog and never exposes revokeGrants in frontend api', async () => {
    fetchFileVersionsMock.mockResolvedValue([
      {
        versionId: 'ver-3',
        version: 3,
        sizeBytes: 8192,
        sha256: 'a'.repeat(64),
        authorLogin: 'alice',
        authorDisplayName: '林知夏',
        retentionState: 'standard',
        createdAt: '2026-12-20T00:00:00Z',
      },
      {
        versionId: 'ver-2',
        version: 2,
        sizeBytes: 7168,
        sha256: 'b'.repeat(64),
        authorLogin: 'alice',
        authorDisplayName: '林知夏',
        retentionState: 'pinned_submission',
        createdAt: '2026-12-10T00:00:00Z',
      },
      {
        versionId: 'ver-1',
        version: 1,
        sizeBytes: 6144,
        sha256: 'c'.repeat(64),
        authorLogin: 'alice',
        authorDisplayName: '林知夏',
        retentionState: 'standard',
        createdAt: '2026-12-01T00:00:00Z',
      },
    ]);

    const node = makeNode({ version: 3 });
    const onTrash = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <FileInspectorDialog
            node={node}
            location="个人空间"
            onPreview={() => {}}
            onTrash={onTrash}
            onVersionUpload={() => {}}
            onVersionDownload={() => {}}
            onChange={async () => {}}
            onClose={() => {}}
          />
        </SystemUIProvider>
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    // Current version (V3) and pinned submission version (V2) must NOT show delete button
    expect(document.querySelector('[data-testid="version-delete-3"]')).toBeNull();
    expect(document.querySelector('[data-testid="version-delete-2"]')).toBeNull();

    // Standard historical version (V1) exposes pointer delete button with confirmation
    const v1DeleteBtn = document.querySelector<HTMLButtonElement>('[data-testid="version-delete-1"]');
    expect(v1DeleteBtn).toBeTruthy();

    await act(async () => {
      v1DeleteBtn!.click();
      await Promise.resolve();
    });

    const confirmBtn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('删除版本')
    );
    expect(confirmBtn).toBeTruthy();

    await act(async () => {
      confirmBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(deleteFileVersionMock).toHaveBeenCalledWith('node-ptr-1', 1);

    // Verify frontend deleteNode signature strictly accepts (id, permanent) with no revokeGrants parameter
    expect(api.deleteNode.length).toBeLessThanOrEqual(2);
  });
});
