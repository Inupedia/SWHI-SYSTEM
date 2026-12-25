// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileNode } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import * as api from '../api';
import { buildSortOptions } from '../app/filesWorkspaceHelpers';
import { NodeListRowActions } from '../features/browser/NodeListRowActions';
import { NodesBrowser } from '../features/browser/NodesBrowser';
import { FileContextMenu } from '../features/file-operations/FileContextMenu';
import { FileInspectorDialog } from '../features/inspector/FileInspectorDialog';
import { FilesHeaderActions } from '../features/workspace/FilesHeaderActions';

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
globalThis.ResizeObserver = class {
  private cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
  }
  observe(target: Element) {
    queueMicrotask(() => {
      const el = target as HTMLElement;
      const height = el.dataset?.testid === 'files-browser-viewport' ? 480 : 44;
      this.cb(
        [
          {
            target,
            contentRect: { width: 960, height } as DOMRectReadOnly,
            borderBoxSize: [{ inlineSize: 960, blockSize: height }] as unknown as ResizeObserverSize[],
            contentBoxSize: [{ inlineSize: 960, blockSize: height }] as unknown as ResizeObserverSize[],
            devicePixelContentBoxSize: [],
          },
        ],
        this as unknown as ResizeObserver
      );
    });
  }
  unobserve() {}
  disconnect() {}
};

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
  vi.restoreAllMocks();
});

describe('Files clean row actions, right-click batch operations, empty trash, and version cleanup', () => {
  it('keeps active row actions limited to quick preview and favorite (no inline delete or overflow menu)', async () => {
    const onPreview = vi.fn();
    const onFavorite = vi.fn();
    const writableNode = makeNode({ id: 'node-writable' });

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <NodeListRowActions
            node={writableNode}
            inPickerMode={false}
            actionTabIndex={0}
            onPreview={onPreview}
            onFavorite={onFavorite}
            onPurge={() => {}}
            onRestore={() => {}}
          />
        </SystemUIProvider>
      );
    });

    expect(container.querySelector('[aria-label="快速预览 施工组织设计.pdf"]')).toBeTruthy();
    expect(container.querySelector('[aria-label="收藏 施工组织设计.pdf"]')).toBeTruthy();
    expect(container.querySelector('[aria-label*="移至回收站"]')).toBeNull();
    expect(container.querySelector('[aria-label*="更多操作"]')).toBeNull();
  });

  it('omits top FilesSelectionBar and routes multi-select clear/trash/batch actions through right-click FileContextMenu plus Empty Trash header action', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset?.testid === 'files-browser-viewport' ? 480 : 44;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(960);

    const appSource = fs.readFileSync(path.resolve(import.meta.dirname, '../App.tsx'), 'utf8');
    expect(appSource).not.toContain('FilesSelectionBar');
    expect(appSource).not.toContain('files-selection-bar');

    const n1 = makeNode({ id: 'n1', name: '文件A.pdf' });
    const n2 = makeNode({ id: 'n2', name: '文件B.pdf' });
    const onTrash = vi.fn();
    const onClearSelection = vi.fn();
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
          <NodesBrowser
            mode="list"
            nodes={[n1, n2]}
            activeId={n1.id}
            total={2}
            selected={[n1.id, n2.id]}
            onSelect={() => {}}
            onClearSelection={onClearSelection}
            onOpen={() => {}}
            onContextSelect={() => {}}
            onDragStart={() => {}}
            onDragEnd={() => {}}
            dropHandlers={() => ({ onDragOver: () => {}, onDrop: () => {} })}
            renderMenu={(target) => (
              <FileContextMenu
                node={target}
                selection={[n1, n2]}
                shortcuts={[]}
                clipboard={null}
                currentDestination={{ locationId: 'space.personal', parentId: null }}
                canWriteHere
                onClearSelection={onClearSelection}
                onQuickLook={() => {}}
                onOpen={() => {}}
                onInspect={() => {}}
                onToggleFavorite={() => {}}
                onToggleShortcut={() => {}}
                onCopyOrCut={() => {}}
                onMoveDialog={() => {}}
                onPasteInto={() => {}}
                onDuplicate={() => {}}
                onShare={() => {}}
                onDownload={() => {}}
                onCompress={() => {}}
                onExtract={() => {}}
                onRename={() => {}}
                onBatchRename={() => {}}
                onTrash={onTrash}
                onRestore={() => {}}
                onRestoreMany={() => {}}
                onPurge={() => {}}
              />
            )}
            onPreview={() => {}}
            onFavorite={() => {}}
            onPurge={() => {}}
            onRestore={() => {}}
          />
        </SystemUIProvider>
      );
      await new Promise((r) => setTimeout(r, 0));
    });

    const emptyTrashBtn = container.querySelector<HTMLButtonElement>('[data-testid="btn-empty-trash"]');
    expect(emptyTrashBtn?.textContent).toContain('清空回收站');
    await act(async () => {
      emptyTrashBtn!.click();
    });
    expect(onEmptyTrash).toHaveBeenCalledTimes(1);

    const row = container.querySelector<HTMLElement>('[data-node-id="n1"]');
    expect(row).toBeTruthy();

    await act(async () => {
      row!.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })
      );
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(document.body.textContent).toContain('已选 2 项');
    const clearItem = document.querySelector<HTMLElement>('[data-testid="ctx-clear-selection"]');
    expect(clearItem?.textContent).toContain('取消选择');

    const trashItem = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (el) => el.textContent?.includes('移至回收站（2 项）')
    );
    expect(trashItem).toBeTruthy();

    await act(async () => {
      trashItem!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(onTrash).toHaveBeenCalledWith([n1, n2]);
  });

  it('renders unclipped scrollable right-click menu with single-file delete & multi-select entry, supports checkbox multi-select mode and marquee drag selection', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset?.testid === 'files-browser-viewport' ? 480 : 44;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(960);

    const contextMenuSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../../../../packages/system-ui/src/ui/context-menu.tsx'),
      'utf8'
    );
    expect(contextMenuSource).not.toContain('24rem');
    expect(contextMenuSource).toContain('<ScrollArea');

    const n1 = makeNode({ id: 'n1', name: '文件A.pdf' });
    const n2 = makeNode({ id: 'n2', name: '文件B.pdf' });
    const onTrash = vi.fn();
    const onEnterMultiSelect = vi.fn();
    const onToggleItem = vi.fn();
    const onSelectMany = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <NodesBrowser
            mode="list"
            nodes={[n1, n2]}
            activeId={n1.id}
            total={2}
            selected={[n1.id]}
            multiSelectMode={false}
            onSelect={() => {}}
            onToggleItem={onToggleItem}
            onSelectMany={onSelectMany}
            onClearSelection={() => {}}
            onOpen={() => {}}
            onContextSelect={() => {}}
            onDragStart={() => {}}
            onDragEnd={() => {}}
            dropHandlers={() => ({ onDragOver: () => {}, onDrop: () => {} })}
            renderMenu={(target) => (
              <FileContextMenu
                node={target}
                selection={[target]}
                shortcuts={[]}
                clipboard={null}
                currentDestination={{ locationId: 'space.personal', parentId: null }}
                canWriteHere
                multiSelectMode={false}
                onEnterMultiSelect={onEnterMultiSelect}
                onClearSelection={() => {}}
                onQuickLook={() => {}}
                onOpen={() => {}}
                onInspect={() => {}}
                onViewSources={() => {}}
                onToggleFavorite={() => {}}
                onToggleShortcut={() => {}}
                onCopyOrCut={() => {}}
                onMoveDialog={() => {}}
                onPasteInto={() => {}}
                onDuplicate={() => {}}
                onShare={() => {}}
                onDownload={() => {}}
                onCompress={() => {}}
                onExtract={() => {}}
                onRename={() => {}}
                onBatchRename={() => {}}
                onTrash={onTrash}
                onRestore={() => {}}
                onRestoreMany={() => {}}
                onPurge={() => {}}
              />
            )}
            onPreview={() => {}}
            onFavorite={() => {}}
            onPurge={() => {}}
            onRestore={() => {}}
          />
        </SystemUIProvider>
      );
      await new Promise((r) => setTimeout(r, 0));
    });

    // Idle single-select mode hides checkboxes completely
    expect(container.querySelector('[data-testid="select-check-n1"]')).toBeNull();

    const row1 = container.querySelector<HTMLElement>('[data-node-id="n1"]');
    expect(row1).toBeTruthy();

    await act(async () => {
      row1!.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })
      );
      await new Promise((r) => setTimeout(r, 0));
    });

    // Single-file right-click exposes scrollable ScrollArea, "多选", and "移至回收站", and omits redundant "复制资源引用"
    const singleTrash = document.querySelector<HTMLElement>('[data-testid="ctx-trash"]');
    const enterMulti = document.querySelector<HTMLElement>('[data-testid="ctx-enter-multiselect"]');
    expect(singleTrash?.textContent).toContain('移至回收站');
    expect(enterMulti?.textContent).toContain('多选');
    expect(document.body.textContent).not.toContain('复制资源引用');

    // Default sort order prioritizes update time newest-to-oldest across views
    expect(buildSortOptions(undefined, { kind: 'location', locationId: 'space.personal' })[0]).toEqual({
      value: 'updated',
      label: '按更新时间',
    });
    const workspaceHookSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../app/useFilesWorkspace.ts'),
      'utf8'
    );
    expect(workspaceHookSource).toContain("useState<FilesSortOrder>('updated')");

    await act(async () => {
      enterMulti!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(onEnterMultiSelect).toHaveBeenCalledWith(n1);

    // Re-render in multiSelectMode: checkboxes appear and clicking toggle badge toggles item
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <NodesBrowser
            mode="list"
            nodes={[n1, n2]}
            activeId={n1.id}
            total={2}
            selected={[n1.id]}
            multiSelectMode
            onSelect={() => {}}
            onToggleItem={onToggleItem}
            onSelectMany={onSelectMany}
            onClearSelection={() => {}}
            onOpen={() => {}}
            onContextSelect={() => {}}
            onDragStart={() => {}}
            onDragEnd={() => {}}
            dropHandlers={() => ({ onDragOver: () => {}, onDrop: () => {} })}
            renderMenu={() => null}
            onPreview={() => {}}
            onFavorite={() => {}}
            onPurge={() => {}}
            onRestore={() => {}}
          />
        </SystemUIProvider>
      );
      await new Promise((r) => setTimeout(r, 0));
    });

    const check2 = container.querySelector<HTMLElement>('[data-testid="select-check-n2"]');
    expect(check2).toBeTruthy();
    await act(async () => {
      check2!.click();
    });
    expect(onToggleItem).toHaveBeenCalledWith(n2);

    // Marquee drag from empty viewport space selects intersecting rows
    const viewport = container.querySelector<HTMLElement>('[data-testid="files-browser-viewport"]')!;
    Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 960 });
    Object.defineProperty(viewport, 'scrollHeight', { configurable: true, value: 480 });
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 960, bottom: 480, width: 960, height: 480, x: 0, y: 0, toJSON: () => ({}),
    });
    const mountedRows = viewport.querySelectorAll<HTMLElement>('[data-file-item="true"][data-node-id]');
    mountedRows.forEach((el, idx) => {
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
        left: 0, top: 40 + idx * 44, right: 900, bottom: 84 + idx * 44, width: 900, height: 44, x: 0, y: 40 + idx * 44, toJSON: () => ({}),
      });
    });

    await act(async () => {
      viewport.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 20, clientY: 200 }));
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 400, clientY: 45 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 400, clientY: 45 }));
    });
    expect(onSelectMany).toHaveBeenCalledWith(['n1', 'n2']);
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
