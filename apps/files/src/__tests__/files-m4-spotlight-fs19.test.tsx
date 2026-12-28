// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  SetSpotlightCommandsPayloadSchema,
  SpotlightCommandResultPayloadSchema,
  type FileNode,
  type SpotlightCancelCommandEvent,
  type SpotlightCommandItemInput,
  type SpotlightExecuteCommandEvent,
  type StorageLocation,
} from '@swhi/system-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import { AppShell, SystemUIProvider } from '@swhi/system-ui';
import * as fileApi from '../api';
import * as sdk from '@swhi/system-sdk';
import { NodesBrowser } from '../features/browser/NodesBrowser';
import { useFilesSession } from '../features/auth/useFilesSession';
import { FilesBreadcrumb } from '../features/navigator/FilesBreadcrumb';
import { FilesSidebar } from '../features/navigator/FilesSidebar';
import { personalRoot } from '../features/navigator/useFilesNavigation';
import {
  buildFilesSpotlightCommands,
  buildSpaceSpotlightCommandId,
  createFilesSpotlightController,
  SPOTLIGHT_CMD_RECENT,
  SPOTLIGHT_CMD_SEARCH,
  SPOTLIGHT_CMD_SHARED,
  SPOTLIGHT_CMD_TRANSFERS,
} from '../features/spotlight/filesSpotlight';
import {
  handleFilesShortcutKeyDown,
  type UseFilesShortcutsOptions,
} from '../hooks/useFilesShortcuts';

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.animate !== 'function') {
    HTMLElement.prototype.animate = (() => ({
      finished: Promise.resolve(),
      cancel: () => {},
      play: () => {},
      pause: () => {},
      onfinish: null,
    })) as unknown as typeof HTMLElement.prototype.animate;
  }
});

const USER_A_LOCATIONS: StorageLocation[] = [
  {
    id: 'space.personal',
    name: '我的文件',
    description: '个人托管文件空间',
    category: 'personal',
    mode: 'managed',
    status: 'online',
    readOnly: false,
    canCreate: true,
    itemCount: 18,
  },
  {
    id: 'space.project.water-a',
    name: '引江补汉工程资料库',
    description: '工程项目协同空间',
    category: 'project',
    mode: 'managed',
    status: 'online',
    readOnly: false,
    canCreate: true,
    itemCount: 42,
  },
];

const USER_B_LOCATIONS: StorageLocation[] = [
  {
    id: 'space.personal',
    name: '我的文件',
    description: '个人托管文件空间',
    category: 'personal',
    mode: 'managed',
    status: 'online',
    readOnly: false,
    canCreate: true,
    itemCount: 3,
  },
];

function makeNode(overrides: Partial<FileNode> = {}): FileNode {
  const id = overrides.id ?? 'node-1';
  const name =
    overrides.name ??
    '南水北调中线工程引江补汉标段初步设计阶段地质勘察报告及图纸汇总终审版_20261217.pdf';
  return {
    id,
    locationId: 'space.personal',
    parentId: null,
    kind: 'file',
    name,
    virtualPath: `/${name}`,
    mimeType: 'application/pdf',
    extension: 'pdf',
    sizeBytes: 102400,
    sha256: null,
    etag: null,
    version: 1,
    tags: [],
    ownerLogin: 'alice',
    status: 'active',
    isFavorite: false,
    readOnly: false,
    canBrowseLocation: true,
    capabilities: ['open', 'preview', 'download', 'trash', 'purge'],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-08T00:00:00Z',
    trashedAt: null,
    resourceRef: {
      resourceId: id,
      kind: 'file',
      appId: 'files.workspace',
      locationId: 'space.personal',
      name,
      route: `/location/space.personal?node=${id}`,
    },
    ...overrides,
  };
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

let mountedContainer: HTMLDivElement | null = null;
let mountedRoot: Root | null = null;

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
  vi.restoreAllMocks();
});

describe('Files M4 — Spotlight V1 Dynamic Commands, Execute/Cancel & Logout Isolation', () => {
  it('builds contract-valid dynamic commands from authorized spaces plus search, recent, shared, and transfers', () => {
    const commands = buildFilesSpotlightCommands(USER_A_LOCATIONS);
    const parsed = SetSpotlightCommandsPayloadSchema.safeParse({ commands });
    expect(parsed.success).toBe(true);

    const ids = commands.map((cmd) => cmd.id);
    expect(ids).toContain(buildSpaceSpotlightCommandId('space.personal'));
    expect(ids).toContain(buildSpaceSpotlightCommandId('space.project.water-a'));
    expect(ids).toContain(SPOTLIGHT_CMD_SEARCH);
    expect(ids).toContain(SPOTLIGHT_CMD_RECENT);
    expect(ids).toContain(SPOTLIGHT_CMD_SHARED);
    expect(ids).toContain(SPOTLIGHT_CMD_TRANSFERS);

    const searchCmd = commands.find((cmd) => cmd.id === SPOTLIGHT_CMD_SEARCH);
    expect(searchCmd?.mode).toBe('draft');

    // User B with no project space does NOT receive User A's space command
    const userBCommands = buildFilesSpotlightCommands(USER_B_LOCATIONS);
    expect(userBCommands.some((cmd) => cmd.title.includes('引江补汉'))).toBe(false);
  });

  it('enforces auth & space authorization in executeCommand and handles onCancelCommand cleanly', () => {
    let authenticated = true;
    let currentLocations = USER_A_LOCATIONS;
    const onNavigate = vi.fn();
    const onSearchQuery = vi.fn();
    const onOpenSearch = vi.fn();
    const onCloseSearch = vi.fn();
    const onOpenTransfers = vi.fn();
    const onCloseTransfers = vi.fn();

    const controller = createFilesSpotlightController({
      isAuthenticated: () => authenticated,
      getLocations: () => currentLocations,
      onNavigate,
      onSearchQuery,
      onOpenSearch,
      onCloseSearch,
      onOpenTransfers,
      onCloseTransfers,
    });

    // 1. Draft search with query -> returns draft_ready (without targetId/targetType)
    const searchRes = controller.executeCommand({
      invocationId: 'inv-search-1',
      commandId: SPOTLIGHT_CMD_SEARCH,
      mode: 'draft',
      input: { text: '施工图' },
    });
    expect(searchRes).toMatchObject({
      status: 'draft_ready',
      route: '/view/search?q=%E6%96%BD%E5%B7%A5%E5%9B%BE',
    });
    expect(
      SpotlightCommandResultPayloadSchema.safeParse({ ...searchRes, invocationId: 'inv-search-1' }).success
    ).toBe(true);
    expect(onSearchQuery).toHaveBeenCalledWith('施工图');

    // 2. Empty draft search opens search dialog, and cancelCommand rolls it back
    const emptySearchRes = controller.executeCommand({
      invocationId: 'inv-search-empty',
      commandId: SPOTLIGHT_CMD_SEARCH,
      mode: 'draft',
      input: { text: '' },
    });
    expect(emptySearchRes.status).toBe('draft_ready');
    expect(onOpenSearch).toHaveBeenCalledTimes(1);

    controller.cancelCommand({ invocationId: 'inv-search-empty', reason: 'aborted' });
    expect(onCloseSearch).toHaveBeenCalledTimes(1);

    // 3. Previously cancelled invocationId is rejected if invoked late
    controller.cancelCommand({ invocationId: 'inv-pre-cancelled', reason: 'timeout' });
    const cancelledRes = controller.executeCommand({
      invocationId: 'inv-pre-cancelled',
      commandId: SPOTLIGHT_CMD_TRANSFERS,
      mode: 'navigate',
    });
    expect(cancelledRes).toMatchObject({ status: 'rejected', code: 'REJECTED' });
    expect(onOpenTransfers).not.toHaveBeenCalled();

    // 4. Open transfers & recent & shared & authorized space
    expect(
      controller.executeCommand({
        invocationId: 'inv-transfers',
        commandId: SPOTLIGHT_CMD_TRANSFERS,
        mode: 'navigate',
      })
    ).toMatchObject({ status: 'accepted', route: '/transfers' });
    expect(onOpenTransfers).toHaveBeenCalledTimes(1);

    expect(
      controller.executeCommand({
        invocationId: 'inv-recent',
        commandId: SPOTLIGHT_CMD_RECENT,
        mode: 'navigate',
      })
    ).toMatchObject({ status: 'accepted', route: '/view/recent' });
    expect(onNavigate).toHaveBeenLastCalledWith({ kind: 'smart', view: 'recent', label: '最近使用' });

    expect(
      controller.executeCommand({
        invocationId: 'inv-shared',
        commandId: SPOTLIGHT_CMD_SHARED,
        mode: 'navigate',
      })
    ).toMatchObject({ status: 'accepted', route: '/view/shared' });
    expect(onNavigate).toHaveBeenLastCalledWith({ kind: 'smart', view: 'shared', label: '共享' });

    expect(
      controller.executeCommand({
        invocationId: 'inv-space',
        commandId: buildSpaceSpotlightCommandId('space.project.water-a'),
        mode: 'navigate',
      })
    ).toMatchObject({ status: 'accepted', route: '/location/space.project.water-a' });

    // 5. Revoked / unauthorized space rejects with TARGET_INVALID
    currentLocations = USER_B_LOCATIONS;
    expect(
      controller.executeCommand({
        invocationId: 'inv-space-revoked',
        commandId: buildSpaceSpotlightCommandId('space.project.water-a'),
        mode: 'navigate',
      })
    ).toMatchObject({ status: 'rejected', code: 'TARGET_INVALID' });

    // 6. Unauthenticated session rejects with UNAUTHORIZED
    authenticated = false;
    expect(
      controller.executeCommand({
        invocationId: 'inv-unauth',
        commandId: SPOTLIGHT_CMD_RECENT,
        mode: 'navigate',
      })
    ).toMatchObject({ status: 'rejected', code: 'UNAUTHORIZED' });
  });

  it('registers authorized Spotlight commands after iframe handshake and clears with setCommands([]) on unmount or session failure', async () => {
    const commandHistory: SpotlightCommandItemInput[][] = [];
    let executeHandler: ((inv: SpotlightExecuteCommandEvent) => unknown) | null = null;
    let cancelHandler: ((ev: SpotlightCancelCommandEvent) => void) | null = null;
    let connected = true;

    const fakeClient: WorkspaceClient = {
      app: {
        getBootInfo: vi.fn().mockResolvedValue({
          appId: 'files.workspace',
          instanceId: 'inst-1',
          windowId: 'win-1',
          initialRoute: '/',
          capabilities: ['session:summary', 'navigation:receive', 'window:control'],
        }),
        ready: vi.fn().mockResolvedValue(undefined),
      },
      window: {
        setTitle: vi.fn().mockResolvedValue(undefined),
        requestClose: vi.fn().mockResolvedValue(undefined),
        minimize: vi.fn().mockResolvedValue(undefined),
        focus: vi.fn().mockResolvedValue(undefined),
        setDirty: vi.fn().mockResolvedValue(undefined),
      },
      theme: {
        get: vi.fn().mockResolvedValue({
          tokenVersion: 3,
          revision: 1,
          resolvedTheme: 'light',
          themeId: 'panda',
          accentColor: 'theme',
          material: 'liquid-glass',
          density: 'regular',
          immersion: { frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
          reducedMotion: false,
          reducedTransparency: false,
          highContrast: false,
          fontScale: 'default',
          supportLevel: 'full',
        }),
        subscribe: vi.fn().mockReturnValue(() => {}),
      },
      notification: { create: vi.fn().mockResolvedValue({ id: 'n1' }) },
      context: {
        publish: vi.fn().mockResolvedValue(undefined),
        clear: vi.fn().mockResolvedValue(undefined),
        getActiveBusiness: vi.fn().mockResolvedValue(null),
        subscribeActiveBusiness: vi.fn().mockReturnValue(() => {}),
      },
      navigation: { onOpenRoute: vi.fn().mockReturnValue(() => {}), openApp: vi.fn().mockResolvedValue(undefined) },
      session: {
        getUserSummary: vi.fn().mockResolvedValue({
          id: '11111111-1111-4111-8111-111111111111',
          login: 'alice',
          displayName: 'Alice',
        }),
        onUserUpdated: vi.fn().mockReturnValue(() => {}),
        getLaunchTicket: vi.fn().mockResolvedValue({ ticket: 't'.repeat(40) }),
        getPermissions: vi.fn().mockResolvedValue([]),
      },
      lifecycle: {
        onStateChange: vi.fn().mockReturnValue(() => {}),
        onFocusChange: vi.fn().mockReturnValue(() => {}),
      },
      sync: {
        invalidate: vi.fn().mockResolvedValue(undefined),
        subscribe: vi.fn().mockReturnValue(() => {}),
      },
      clipboard: {
        open: vi.fn().mockResolvedValue(undefined),
        writeText: vi.fn().mockResolvedValue(undefined),
        recordCopy: vi.fn().mockResolvedValue(undefined),
        onPasteText: vi.fn().mockReturnValue(() => {}),
      },
      spotlight: {
        setCommands: vi.fn(async (cmds: SpotlightCommandItemInput[]) => {
          commandHistory.push(cmds);
        }),
        open: vi.fn().mockResolvedValue(undefined),
        onExecuteCommand: vi.fn((h) => {
          executeHandler = h;
          return () => {
            executeHandler = null;
          };
        }),
        onCancelCommand: vi.fn((l) => {
          cancelHandler = l;
          return () => {
            cancelHandler = null;
          };
        }),
      },
      factory: {
        refreshCatalog: vi.fn().mockResolvedValue(undefined),
        openPreview: vi.fn().mockResolvedValue(undefined),
      },
      contextMenu: {
        open: vi.fn().mockResolvedValue(null),
        close: vi.fn().mockResolvedValue(undefined),
        registerResolver: vi.fn().mockReturnValue(() => {}),
      },
      ai: {
        ...sdk.createAiBridgeClient(),
        getAvailability: vi.fn().mockResolvedValue({
          configured: false,
          appEnabled: false,
          supportsVision: false,
          supportsReasoning: false,
          provider: null,
          providerLabel: null,
          defaultModel: null,
        }),
        openHub: vi.fn().mockResolvedValue(undefined),
        registerTools: vi.fn().mockReturnValue(() => {}),
      },
      files: {
        ...sdk.createFilesBridgeClient(),
        pick: vi.fn() as WorkspaceClient['files']['pick'],
        open: vi.fn().mockResolvedValue(undefined),
        preview: vi.fn().mockResolvedValue(undefined),
        reveal: vi.fn().mockResolvedValue(undefined),
        resolveIntent: vi.fn().mockResolvedValue(undefined),
        cancelIntent: vi.fn().mockResolvedValue(undefined),
      },
      isConnected: () => connected,
      dispose: vi.fn(() => {
        connected = false;
      }),
    };

    const originalParent = window.parent;
    Object.defineProperty(window, 'parent', { value: {}, configurable: true });
    vi.spyOn(sdk, 'createWorkspaceClient').mockResolvedValue(fakeClient);
    vi.spyOn(fileApi, 'checkFileSession').mockResolvedValue({
      authenticated: true,
      businessSessionId: '22222222-2222-4222-8222-222222222222',
      csrfToken: 'csrf-spotlight-123456',
      grantedCapabilities: ['session:summary'],
      sessionExpiresAt: '2026-12-18T00:00:00.000Z',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        login: 'alice',
        displayName: 'Alice',
        roles: ['employee'],
      },
    });

    const onOpenTransfers = vi.fn();
    function Harness({ locations }: { locations: StorageLocation[] }) {
      useFilesSession({
        section: personalRoot,
        locations,
        locationsOwner: '11111111-1111-4111-8111-111111111111',
        currentLocation: locations[0] ?? null,
        localMount: undefined,
        onNavigate: vi.fn(),
        onOpenTransfers,
        onNotify: vi.fn(),
      });
      return null;
    }

    try {
      mountedContainer = document.createElement('div');
      document.body.appendChild(mountedContainer);
      mountedRoot = createRoot(mountedContainer);

      act(() => {
        mountedRoot!.render(<Harness locations={USER_A_LOCATIONS} />);
      });
      await flushMicrotasks();

      expect(commandHistory.length).toBeGreaterThan(0);
      expect(commandHistory.at(-1)!.some((cmd) => cmd.title.includes('引江补汉工程资料库'))).toBe(true);
      expect(executeHandler).not.toBeNull();
      expect(cancelHandler).not.toBeNull();

      // Execute command through registered handler
      const result = executeHandler!({
        invocationId: 'inv-live-1',
        commandId: SPOTLIGHT_CMD_TRANSFERS,
        mode: 'navigate',
      });
      expect(result).toMatchObject({ status: 'accepted', route: '/transfers' });
      expect(onOpenTransfers).toHaveBeenCalledTimes(1);

      // Unmount (logout / window close) MUST immediately call setCommands([]) BEFORE dispose!
      act(() => {
        mountedRoot!.unmount();
      });
      mountedRoot = null;
      expect(commandHistory.at(-1)).toEqual([]);
      expect(fakeClient.window.setDirty).toHaveBeenCalledWith(false);
    } finally {
      Object.defineProperty(window, 'parent', { value: originalParent, configurable: true });
    }
  });
});

describe('Files M4 — FS-19 Shortcut Safety, Narrow Sidebar Drawer Focus Restoration & Responsive Truncation', () => {
  it('blocks Delete shortcut inside inputs, textareas, contentEditable, searchboxes, and open dialogs', () => {
    const node = makeNode({ id: 'n-safe' });
    const onTrash = vi.fn();
    const onPurge = vi.fn();

    const baseOpts: UseFilesShortcutsOptions = {
      disabled: false,
      section: { kind: 'location', locationId: 'space.personal' },
      viewMode: 'list',
      gridColumns: 2,
      nodes: [node],
      localVisibleEntries: [],
      selectedId: node.id,
      selectedNodes: [node],
      clipboard: null,
      currentDestination: { locationId: 'space.personal', parentId: null },
      canWriteHere: true,
      canGoBack: false,
      canGoForward: false,
      onStepNavigation: vi.fn(),
      onSelectAll: vi.fn(),
      onClearSelection: vi.fn(),
      onCopyOrCut: vi.fn(),
      onPaste: vi.fn(),
      onToggleSelection: vi.fn(),
      onOpenLocal: vi.fn(),
      onOpenRemote: vi.fn(),
      onTrash,
      onPurge,
    };

    const inputEl = document.createElement('input');
    const textareaEl = document.createElement('textarea');
    const editableEl = document.createElement('div');
    editableEl.setAttribute('contenteditable', 'true');
    const searchboxEl = document.createElement('div');
    searchboxEl.setAttribute('role', 'searchbox');

    const dialogEl = document.createElement('div');
    dialogEl.setAttribute('role', 'dialog');
    const insideDialog = document.createElement('div');
    dialogEl.appendChild(insideDialog);

    for (const target of [inputEl, textareaEl, editableEl, searchboxEl, insideDialog]) {
      const preventDefault = vi.fn();
      handleFilesShortcutKeyDown(
        {
          defaultPrevented: false,
          isComposing: false,
          keyCode: 46,
          key: 'Delete',
          altKey: false,
          metaKey: false,
          ctrlKey: false,
          shiftKey: false,
          target,
          preventDefault,
        },
        baseOpts
      );
      expect(preventDefault).not.toHaveBeenCalled();
    }

    // Even if focus is on a file row while a modal dialog is open on the page, Delete MUST NOT fire
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
    try {
      const fileRow = document.createElement('div');
      fileRow.setAttribute('data-file-item', 'true');
      fileRow.setAttribute('data-node-id', node.id);
      handleFilesShortcutKeyDown(
        {
          defaultPrevented: false,
          isComposing: false,
          keyCode: 46,
          key: 'Delete',
          altKey: false,
          metaKey: false,
          ctrlKey: false,
          shiftKey: false,
          target: fileRow,
          preventDefault: vi.fn(),
        },
        baseOpts
      );
    } finally {
      modal.remove();
    }

    expect(onTrash).not.toHaveBeenCalled();
    expect(onPurge).not.toHaveBeenCalled();
  });

  it('folds narrow-window sidebar into a drawer and restores focus to the trigger button upon closing (FS-19)', async () => {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);

    act(() => {
      mountedRoot!.render(
        <SystemUIProvider>
          <AppShell
            appTitle="文件资源"
            appIcon={<span />}
            breadcrumb={<span>我的文件</span>}
            renderNavigation={(collapsed, closeMobile) => (
              <FilesSidebar
                collapsed={collapsed}
                closeMobile={closeMobile}
                section={personalRoot}
                parentId={null}
                shortcuts={[]}
                enterpriseSpaces={USER_A_LOCATIONS}
                externalLocations={[]}
                localMounts={[]}
                dropHandlers={() => ({ onDragOver: vi.fn(), onDrop: vi.fn() })}
                onNavigate={vi.fn()}
              />
            )}
          >
            <div>stage</div>
          </AppShell>
        </SystemUIProvider>
      );
    });

    const trigger = mountedContainer.querySelector('button[aria-label="打开导航"]') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    // Open mobile drawer
    act(() => {
      trigger.focus();
      trigger.click();
    });
    await flushMicrotasks();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Verify drawer renders sidebar navigation inside dialog
    const drawerDialog = document.querySelector('[role="dialog"]');
    expect(drawerDialog).not.toBeNull();
    const navBtn = drawerDialog!.querySelector('[data-testid="sidebar-smart-recent"]') as HTMLButtonElement;
    expect(navBtn).not.toBeNull();

    // Focus item inside drawer and click to navigate & close drawer -> focus MUST restore to trigger!
    act(() => {
      navBtn.focus();
      navBtn.click();
    });
    await flushMicrotasks();

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('truncates long Chinese filenames and deep Chinese breadcrumbs cleanly without horizontal overflow classes', () => {
    const longNode = makeNode();
    const browserHtml = renderToStaticMarkup(
      <SystemUIProvider>
        <NodesBrowser
          mode="list"
          nodes={[longNode]}
          activeId={null}
          total={1}
          selected={[]}
          onSelect={vi.fn()}
          onOpen={vi.fn()}
          onContextSelect={vi.fn()}
          onDragStart={vi.fn()}
          onDragEnd={vi.fn()}
          dropHandlers={() => ({ onDragOver: vi.fn(), onDrop: vi.fn() })}
          renderMenu={() => null}
          onPreview={vi.fn()}
          onFavorite={vi.fn()}
          onPurge={vi.fn()}
          onRestore={vi.fn()}
        />
      </SystemUIProvider>
    );

    expect(browserHtml).toContain('table-fixed');
    expect(browserHtml).toContain('flex min-w-0 items-center gap-2');
    expect(browserHtml).toContain('data-slot="middle-truncate"');
    expect(browserHtml).toContain('.pdf</span>');

    const breadcrumbHtml = renderToStaticMarkup(
      <SystemUIProvider>
        <FilesBreadcrumb
          section={{ kind: 'location', locationId: 'space.project.water-a', parentId: 'f2' }}
          localFolderPath=""
          breadcrumbs={[
            { id: null, name: '引江补汉工程项目总资料空间' },
            { id: 'f1', name: '初步设计阶段地质勘察与水文专项审查目录' },
            { id: 'f2', name: '最终归档签章版施工图纸全集' },
          ]}
          canGoBack={true}
          canGoForward={false}
          canWriteLocation={true}
          dropHandlers={() => ({ onDragOver: vi.fn(), onDrop: vi.fn() })}
          onStepNavigation={vi.fn()}
          onNavigate={vi.fn()}
          onNavigateLocal={vi.fn()}
        />
      </SystemUIProvider>
    );

    expect(breadcrumbHtml).toContain('overflow-hidden');
    expect(breadcrumbHtml).toContain('data-slot="middle-truncate"');
    expect(breadcrumbHtml).toContain('最终归档签章版施工图纸全集');
    expect(breadcrumbHtml).toContain('truncate');
  });
});
