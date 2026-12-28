// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  SystemUIProvider,
} from '@swhi/system-ui';
import { Empty } from '@swhi/system-ui/patterns';
import {
  useFilesBlankContextMenu,
  type FilesBlankContextMenuInput,
} from '../features/file-operations/useFilesBlankContextMenu';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BlankStageHarness: React.FC<Partial<FilesBlankContextMenuInput>> = (overrides) => {
  useFilesBlankContextMenu({
    section: { kind: 'location', locationId: 'loc-1', parentId: null },
    hasReferenceView: false,
    needsRemoteAuth: false,
    canWriteHere: true,
    currentDestination: { locationId: 'loc-1', parentId: null },
    clipboard: {
      mode: 'copy',
      items: [
        {
          id: '00000000-0000-4000-8000-000000000010',
          locationId: 'loc-1',
          parentId: null,
          kind: 'file',
          name: '初步设计报告.pdf',
          virtualPath: '/初步设计报告.pdf',
          mimeType: 'application/pdf',
          extension: 'pdf',
          sizeBytes: 1024,
          sha256: null,
          etag: '"v1"',
          version: 1,
          tags: [],
          ownerLogin: 'alice',
          ownerDisplayName: '林知夏',
          status: 'active',
          isFavorite: false,
          readOnly: false,
          canBrowseLocation: true,
          capabilities: ['download'],
          createdAt: '2026-12-28T00:00:00.000Z',
          updatedAt: '2026-12-28T00:00:00.000Z',
          trashedAt: null,
          resourceRef: {
            resourceId: '00000000-0000-4000-8000-000000000010',
            kind: 'file',
            appId: 'files.workspace',
            locationId: 'loc-1',
            name: '初步设计报告.pdf',
            route: '/location/loc-1?node=00000000-0000-4000-8000-000000000010',
          },
        },
      ],
    },
    viewMode: 'list',
    itemCount: 0,
    selectionCount: 1,
    inPickerMode: false,
    pickerAllowsMultiple: false,
    hasLocalMount: false,
    purgeableTrashNodes: [],
    onNewFolder: vi.fn(),
    onUploadFile: vi.fn(),
    onUploadDirectory: vi.fn(),
    onPasteInAppClipboard: vi.fn(),
    onChangeViewMode: vi.fn(),
    onRefresh: vi.fn(),
    ...overrides,
  });

  return (
    <div data-files-stage="true" data-testid="files-stage">
      <div data-testid="empty-region">
        <Empty fill variant="empty" title="当前目录为空" detail="点击新建文件夹或拖入上传" />
      </div>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div data-file-item="true" data-testid="file-row">
            初步设计报告.pdf
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent data-testid="file-item-context-menu">
          <ContextMenuItem>打开文件</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </div>
  );
};

describe('Files directory blank-area System SDK context menu', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class MockResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    }
    if (typeof Element.prototype.getAnimations !== 'function') {
      Element.prototype.getAnimations = () => [];
    }
    if (typeof Element.prototype.animate !== 'function') {
      Element.prototype.animate = () =>
        ({ cancel: () => {}, finish: () => {}, finished: Promise.resolve() }) as unknown as Animation;
    }

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = '';
  });

  it('opens directory actions on Empty / blank stage right-click, clears selection, and never interferes with FileContextMenu on file items', async () => {
    const onNewFolder = vi.fn();
    const onClearSelection = vi.fn();
    const onPasteInAppClipboard = vi.fn();

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <BlankStageHarness
            onNewFolder={onNewFolder}
            onClearSelection={onClearSelection}
            onPasteInAppClipboard={onPasteInAppClipboard}
          />
        </SystemUIProvider>
      );
    });

    const emptyRegion = document.querySelector<HTMLElement>('[data-testid="empty-region"]')!;
    let blankEvt!: MouseEvent;
    await act(async () => {
      blankEvt = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 160,
        clientY: 200,
      });
      emptyRegion.dispatchEvent(blankEvt);
    });

    expect(blankEvt.defaultPrevented).toBe(true);
    expect(onClearSelection).toHaveBeenCalledTimes(1);

    const sysMenu = document.querySelector('[data-testid="system-context-menu"][data-state="open"]');
    expect(sysMenu).not.toBeNull();
    expect(sysMenu?.textContent).toContain('新建文件夹');
    expect(sysMenu?.textContent).toContain('上传文件…');
    expect(sysMenu?.textContent).toContain('粘贴到此目录');
    expect(sysMenu?.textContent).toContain('刷新当前目录');

    const newFolderItem = document.querySelector<HTMLElement>(
      '[data-menu-item-id="files:new-folder"]'
    )!;
    await act(async () => {
      newFolderItem.click();
    });
    expect(onNewFolder).toHaveBeenCalledTimes(1);

    // Right-clicking an actual file row opens local FileContextMenu without firing blank menu again
    const fileRow = document.querySelector<HTMLElement>('[data-testid="file-row"]')!;
    let itemEvt!: MouseEvent;
    await act(async () => {
      itemEvt = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 80,
        clientY: 90,
      });
      fileRow.dispatchEvent(itemEvt);
    });

    expect(itemEvt.defaultPrevented).toBe(true);
    expect(onClearSelection).toHaveBeenCalledTimes(1);
    expect(
      document.querySelector('[data-testid="file-item-context-menu"][data-state="open"]')
    ).not.toBeNull();
  });
});
