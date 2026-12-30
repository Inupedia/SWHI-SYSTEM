// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileNode } from '@swhi/system-contracts';
import {
  ContextMenuContent,
  ContextMenuItem,
  SystemUIProvider,
} from '@swhi/system-ui';
import { FileInspector } from '../features/inspector/FileInspector';
import { FileInspectorDialog } from '../features/inspector/FileInspectorDialog';
import { NodePermissionsDialog } from '../features/inspector/NodePermissionsDialog';
import { NodesBrowser } from '../features/browser/NodesBrowser';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    fetchFileVersions: vi.fn(async () => []),
    fetchFileShares: vi.fn(async () => []),
    fetchNodeResourceLinks: vi.fn(async () => []),
    fetchResourceAccessExplanation: vi.fn(async () => ({
      resourceId: 'node-datahub-1',
      allowed: true,
      effectiveActions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'manage'],
      effectiveTier: 'full',
      watermark: false,
      via: [{ path: 'container', summary: '目录规则：[dept] 数据中台' }],
      policy: {
        sensitivityLevel: 'internal',
        noExternalShare: false,
        maxAccessTier: 'full',
      },
    })),
    fetchNodeAcl: vi.fn(async () => ({
      nodeId: 'node-datahub-1',
      aclInherit: false,
      effectiveActions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'manage'],
      entries: [
        {
          id: 'acl-1',
          nodeId: 'node-datahub-1',
          principalType: 'dept',
          principalId: 'dept-datahub-01',
          principalLabel: '数据中台',
          effect: 'allow',
          actions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'manage'],
          inherit: true,
          createdByUserId: 'admin',
          createdAt: '2026-12-30T00:00:00.000Z',
          updatedAt: '2026-12-30T00:00:00.000Z',
        },
      ],
      policy: {
        sensitivityLevel: 'internal',
        noExternalShare: false,
        maxAccessTier: 'full',
      },
    })),
    fetchAclPrincipals: vi.fn(async () => ({
      users: [{ id: 'u-zhouyu', login: 'enterprise.zy', enterpriseLogin: 'zhouyu', displayName: '周钰' }],
      departments: [{ deptId: 'dept-datahub-01', name: '数据中台' }],
      roles: [{ roleId: 'datahub_member', label: '数据中台成员 (datahub_member)' }],
      projectRoles: [],
    })),
    fetchNodeStoragePolicy: vi.fn(async () => ({
      nodeId: 'node-datahub-1',
      canConfigureStorage: true,
      storagePolicy: {
        explicitBackendId: 'backend-datahub',
        explicitQuotaBytes: 536_870_912_000,
        effectiveBackendId: 'backend-datahub',
        effectiveBackendLabel: '数据中台专项存储桶',
        effectiveBucket: 'swhi-datahub',
        effectiveQuotaBytes: 536_870_912_000,
        subtreeUsedBytes: 1048576,
      },
      availableBackends: [
        { id: 'backend-core', kind: 's3', label: '核心业务桶', bucket: 'swhi-core', isDefault: true },
        { id: 'backend-datahub', kind: 's3', label: '数据中台专项存储桶', bucket: 'swhi-datahub', isDefault: false },
      ],
    })),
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

function makeFileNode(overrides: Partial<FileNode> = {}): FileNode {
  return {
    id: 'node-inspect-1',
    locationId: 'space.personal',
    parentId: null,
    kind: 'file',
    name: '大坝地质剖面图.pdf',
    virtualPath: '/设计图纸/大坝地质剖面图.pdf',
    mimeType: 'application/pdf',
    extension: 'pdf',
    sizeBytes: 4096,
    sha256: null,
    etag: null,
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
    ],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-08T00:00:00Z',
    trashedAt: null,
    resourceRef: {
      resourceId: 'node-inspect-1',
      kind: 'file',
      appId: 'files.workspace',
      locationId: 'space.personal',
      name: '大坝地质剖面图.pdf',
      route: '/location/space.personal?node=node-inspect-1',
    },
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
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

describe('FileInspectorDialog & context-menu portal click safety', () => {
  it('renders dialog header with file identity and expands versions by default for files', async () => {
    const node = makeFileNode();
    const onPreview = vi.fn();
    const onClose = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <FileInspectorDialog
            node={node}
            location="我的空间"
            onPreview={onPreview}
            onVersionUpload={() => {}}
            onVersionDownload={() => {}}
            onChange={async () => {}}
            onClose={onClose}
          />
        </SystemUIProvider>
      );
      await Promise.resolve();
    });

    const dialog = document.querySelector('[data-testid="file-inspector-dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('大坝地质剖面图.pdf');
    expect(dialog?.textContent).toContain('V3');
    expect(dialog?.textContent).toContain('可编辑');

    const versionsToggle = document.querySelector('[data-testid="inspector-versions-toggle"]');
    expect(versionsToggle?.getAttribute('aria-expanded')).toBe('true');
  });

  it('does not clear selection when clicking a menuitem inside a Radix ContextMenu portal', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset?.testid === 'files-browser-viewport' ? 480 : 44;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(960);
    const node = makeFileNode();
    const onClearSelection = vi.fn();
    const onInspect = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <NodesBrowser
            mode="list"
            nodes={[node]}
            activeId={node.id}
            total={1}
            selected={[node.id]}
            onSelect={() => {}}
            onClearSelection={onClearSelection}
            onOpen={() => {}}
            onContextSelect={() => {}}
            onDragStart={() => {}}
            onDragEnd={() => {}}
            dropHandlers={() => ({ onDragOver: () => {}, onDrop: () => {} })}
            renderMenu={(target) => (
              <ContextMenuContent>
                <ContextMenuItem onSelect={() => onInspect(target)}>
                  显示简介与版本
                </ContextMenuItem>
              </ContextMenuContent>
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

    const row = container.querySelector<HTMLElement>(`[data-node-id="${node.id}"]`);
    expect(row).toBeTruthy();

    // Open row context menu and click "显示简介与版本"
    await act(async () => {
      row!.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })
      );
      await new Promise((r) => setTimeout(r, 0));
    });

    const inspectItem = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (el) => el.textContent?.includes('显示简介与版本')
    );
    expect(inspectItem).toBeTruthy();

    await act(async () => {
      inspectItem!.click();
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(onInspect).toHaveBeenCalledTimes(1);
    expect(onInspect).toHaveBeenCalledWith(node);
    expect(onClearSelection).not.toHaveBeenCalled();
  });

  it('displays dedicated storageBucket badge on FileInspector and renders subfolder ACL & bucket controls in NodePermissionsDialog', async () => {
    const folderNode = makeFileNode({
      id: 'node-datahub-1',
      locationId: 'space.project',
      kind: 'folder',
      name: '数据中台',
      virtualPath: '/数据中台',
      storageBucket: 'swhi-datahub',
      quotaBytes: 536_870_912_000,
      capabilities: ['open', 'rename', 'manageAcl'],
    });

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SystemUIProvider>
          <FileInspector
            node={folderNode}
            location="项目空间"
            onPreview={() => {}}
            onVersionUpload={() => {}}
            onVersionDownload={() => {}}
            onChange={async () => {}}
          />
          <NodePermissionsDialog
            node={folderNode}
            onClose={() => {}}
            onChange={async () => {}}
          />
        </SystemUIProvider>
      );
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(container.textContent).toContain('桶：swhi-datahub');
    const storagePolicySection = document.querySelector(
      '[data-testid="node-storage-policy-section"]'
    );
    expect(storagePolicySection).toBeTruthy();
    expect(storagePolicySection?.textContent).toContain('桶：swhi-datahub');
    expect(storagePolicySection?.textContent).toContain('子目录专属分桶');
    expect(document.body.textContent).toContain('子目录独立权限规则');
    expect(document.body.textContent).toContain('[部门] 数据中台');
  });
});
