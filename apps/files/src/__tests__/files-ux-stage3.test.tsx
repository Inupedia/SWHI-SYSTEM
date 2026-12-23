import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FileNode } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { QuickLookModal } from '../components/QuickLookModal';
import { FilesLoadingSkeleton } from '../features/browser/FilesLoadingSkeleton';
import { focusBrowserNodeElement, NodesBrowser } from '../features/browser/NodesBrowser';
import { FileInspector } from '../features/inspector/FileInspector';
import {
  handleFilesShortcutKeyDown,
  resolveRovingTabStopId,
  type UseFilesShortcutsOptions,
} from '../hooks/useFilesShortcuts';

function makeNode(overrides: Partial<FileNode> = {}): FileNode {
  const id = overrides.id ?? 'node-1';
  const name = overrides.name ?? 'report.pdf';
  return {
    id,
    locationId: 'space.personal',
    parentId: null,
    kind: 'file',
    name,
    virtualPath: `/${name}`,
    mimeType: 'application/pdf',
    extension: 'pdf',
    sizeBytes: 2048,
    sha256: null,
    etag: null,
    version: 1,
    tags: [],
    ownerLogin: 'alice',
    status: 'active',
    isFavorite: false,
    readOnly: false,
    canBrowseLocation: true,
    capabilities: ['open', 'preview', 'download', 'copy', 'move', 'rename', 'favorite', 'trash'],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-08T00:00:00Z',
    trashedAt: null,
    resourceRef: {
      resourceId: id,
      kind: overrides.kind ?? 'file',
      appId: 'files.workspace',
      locationId: 'space.personal',
      name,
      route: `/location/space.personal?node=${id}`,
    },
    ...overrides,
  };
}

function makeFakeElement(opts: {
  id?: string;
  matches?: string[];
  nodeId?: string;
} = {}): HTMLElement {
  const selectors = opts.matches ?? [];
  const el = {
    id: opts.id ?? '',
    getAttribute(attr: string) {
      if (attr === 'data-node-id') return opts.nodeId ?? null;
      return null;
    },
    closest(selector: string) {
      const parts = selector.split(',').map((part) => part.trim());
      if (parts.includes('[data-node-id]') && opts.nodeId) return el;
      for (const matched of selectors) {
        if (parts.includes(matched)) return el;
      }
      return null;
    },
  };
  return el as unknown as HTMLElement;
}

function makeShortcutOptions(overrides: Partial<UseFilesShortcutsOptions> = {}): UseFilesShortcutsOptions {
  const nodes = overrides.nodes ?? [
    makeNode({ id: 'n1', name: 'alpha.pdf' }),
    makeNode({ id: 'n2', name: 'beta.pdf' }),
    makeNode({ id: 'n3', name: 'gamma-dir', kind: 'folder', extension: '', mimeType: 'inode/directory' }),
    makeNode({ id: 'n4', name: 'delta.pdf' }),
  ];
  return {
    disabled: false,
    section: { kind: 'location', locationId: 'space.personal' },
    viewMode: 'list',
    gridColumns: 2,
    nodes,
    localVisibleEntries: [],
    selectedId: null,
    selectedNodes: [],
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
    onKeyboardNavigate: vi.fn(),
    onOpenLocal: vi.fn(),
    onOpenRemote: vi.fn(),
    onTrash: vi.fn(),
    onPurge: vi.fn(),
    ...overrides,
  };
}

function makeBrowserProps(overrides: Partial<React.ComponentProps<typeof NodesBrowser>> = {}): React.ComponentProps<typeof NodesBrowser> {
  const nodes = overrides.nodes ?? [
    makeNode({ id: 'n1', name: 'alpha.pdf' }),
    makeNode({ id: 'n2', name: 'beta.pdf' }),
    makeNode({ id: 'n3', name: 'gamma.pdf' }),
  ];
  return {
    mode: 'list',
    nodes,
    activeId: null,
    total: nodes.length,
    selected: [],
    onSelect: vi.fn(),
    onOpen: vi.fn(),
    onContextSelect: vi.fn(),
    onDragStart: vi.fn(),
    onDragEnd: vi.fn(),
    dropHandlers: () => ({ onDragOver: vi.fn(), onDrop: vi.fn() }),
    renderMenu: () => null,
    onPreview: vi.fn(),
    onFavorite: vi.fn(),
    onPurge: vi.fn(),
    onRestore: vi.fn(),
    ...overrides,
  };
}

describe('roving tabIndex & ScrollArea integration in NodesBrowser', () => {
  it('resolves roving tab stop to activeId when present, or falls back to the first item', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(resolveRovingTabStopId([], null)).toBeNull();
    expect(resolveRovingTabStopId(items, null)).toBe('a');
    expect(resolveRovingTabStopId(items, 'missing')).toBe('a');
    expect(resolveRovingTabStopId(items, 'b')).toBe('b');
  });

  it('assigns tabIndex="0" only to the active (or first) row and its inline buttons in list mode', () => {
    const htmlDefault = renderToStaticMarkup(<NodesBrowser {...makeBrowserProps({ activeId: null })} />);
    expect(htmlDefault).toContain('data-scroll-area=""');
    expect(htmlDefault).toContain('data-slot="scroll-area-viewport"');
    expect(htmlDefault).toContain('data-testid="files-browser-viewport"');
    expect(htmlDefault).toContain('data-files-browser="true"');

    const rowsDefault = [...htmlDefault.matchAll(/<tr\b[^>]*data-file-item="true"[^>]*>[\s\S]*?<\/tr>/g)];
    expect(rowsDefault).toHaveLength(3);
    expect(rowsDefault[0]![0]).toMatch(/id="file-node-n1"[^>]*tabindex="0"/i);
    expect(rowsDefault[1]![0]).toMatch(/id="file-node-n2"[^>]*tabindex="-1"/i);
    expect(rowsDefault[2]![0]).toMatch(/id="file-node-n3"[^>]*tabindex="-1"/i);

    // Inline buttons inside non-active rows must also be tabIndex="-1"
    const row1Buttons = [...rowsDefault[0]![0].matchAll(/<button\b[^>]*>/g)];
    const row2Buttons = [...rowsDefault[1]![0].matchAll(/<button\b[^>]*>/g)];
    expect(row1Buttons.length).toBeGreaterThan(0);
    expect(row2Buttons.length).toBeGreaterThan(0);
    for (const btn of row1Buttons) expect(btn[0]).toContain('tabindex="0"');
    for (const btn of row2Buttons) expect(btn[0]).toContain('tabindex="-1"');

    // Moving activeId to n2 shifts the single roving tab stop to n2
    const htmlActive = renderToStaticMarkup(<NodesBrowser {...makeBrowserProps({ activeId: 'n2', selected: ['n2'] })} />);
    const rowsActive = [...htmlActive.matchAll(/<tr\b[^>]*data-file-item="true"[^>]*>/g)];
    expect(rowsActive[0]![0]).toContain('tabindex="-1"');
    expect(rowsActive[1]![0]).toContain('tabindex="0"');
    expect(rowsActive[2]![0]).toContain('tabindex="-1"');
  });

  it('assigns roving tabIndex across grid cards inside ScrollArea', () => {
    const html = renderToStaticMarkup(<NodesBrowser {...makeBrowserProps({ mode: 'grid', activeId: 'n3', selected: ['n3'] })} />);
    expect(html).toContain('data-scroll-area=""');
    expect(html).toContain('role="listbox"');

    const cards = [...html.matchAll(/<div\b[^>]*data-file-item="true"[^>]*>/g)];
    expect(cards).toHaveLength(3);
    expect(cards[0]![0]).toContain('tabindex="-1"');
    expect(cards[1]![0]).toContain('tabindex="-1"');
    expect(cards[2]![0]).toContain('tabindex="0"');
  });
});

describe('useFilesShortcuts arrow-key focus sync & Space/Enter safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('syncs selection and triggers onKeyboardNavigate on ArrowDown/ArrowUp/ArrowLeft/ArrowRight and Home/End', () => {
    const listOpts = makeShortcutOptions({ selectedId: 'n1', viewMode: 'list' });
    const row1Target = makeFakeElement({ nodeId: 'n1', matches: ['[data-file-item="true"]', '[data-files-browser="true"]'] });

    const pdDown = vi.fn();
    handleFilesShortcutKeyDown(
      { key: 'ArrowDown', defaultPrevented: false, isComposing: false, keyCode: 40, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: row1Target, preventDefault: pdDown },
      listOpts
    );
    expect(pdDown).toHaveBeenCalledOnce();
    expect(listOpts.onToggleSelection).toHaveBeenCalledWith('n2', ['n1', 'n2', 'n3', 'n4'], false, false);
    expect(listOpts.onKeyboardNavigate).toHaveBeenCalledWith('n2');

    // Grid navigation: ArrowRight + ArrowDown by gridColumns
    const gridOpts = makeShortcutOptions({ selectedId: 'n1', viewMode: 'grid', gridColumns: 2 });
    const pdRight = vi.fn();
    handleFilesShortcutKeyDown(
      { key: 'ArrowRight', defaultPrevented: false, isComposing: false, keyCode: 39, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: row1Target, preventDefault: pdRight },
      gridOpts
    );
    expect(gridOpts.onToggleSelection).toHaveBeenCalledWith('n2', ['n1', 'n2', 'n3', 'n4'], false, false);
    expect(gridOpts.onKeyboardNavigate).toHaveBeenCalledWith('n2');

    const pdGridDown = vi.fn();
    handleFilesShortcutKeyDown(
      { key: 'ArrowDown', defaultPrevented: false, isComposing: false, keyCode: 40, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: row1Target, preventDefault: pdGridDown },
      gridOpts
    );
    expect(gridOpts.onToggleSelection).toHaveBeenLastCalledWith('n3', ['n1', 'n2', 'n3', 'n4'], false, false);
    expect(gridOpts.onKeyboardNavigate).toHaveBeenLastCalledWith('n3');

    // Tab-focused unselected first row advances directly to row 2 on ArrowDown
    const unselectedOpts = makeShortcutOptions({ selectedId: null });
    handleFilesShortcutKeyDown(
      { key: 'ArrowDown', defaultPrevented: false, isComposing: false, keyCode: 40, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: row1Target, preventDefault: vi.fn() },
      unselectedOpts
    );
    expect(unselectedOpts.onToggleSelection).toHaveBeenCalledWith('n2', ['n1', 'n2', 'n3', 'n4'], false, false);
    expect(unselectedOpts.onKeyboardNavigate).toHaveBeenCalledWith('n2');

    // End jumps to last item when focus is inside browser
    const pdEnd = vi.fn();
    handleFilesShortcutKeyDown(
      { key: 'End', defaultPrevented: false, isComposing: false, keyCode: 35, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: row1Target, preventDefault: pdEnd },
      listOpts
    );
    expect(pdEnd).toHaveBeenCalledOnce();
    expect(listOpts.onKeyboardNavigate).toHaveBeenLastCalledWith('n4');

    // ArrowDown on a focused toolbar or sidebar button outside the browser must NOT hijack focus
    const toolbarBtn = makeFakeElement({ matches: ['button'] });
    const toolbarOpts = makeShortcutOptions({ selectedId: 'n1', viewMode: 'list' });
    const pdToolbarArrow = vi.fn();
    handleFilesShortcutKeyDown(
      { key: 'ArrowDown', defaultPrevented: false, isComposing: false, keyCode: 40, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: toolbarBtn, preventDefault: pdToolbarArrow },
      toolbarOpts
    );
    expect(pdToolbarArrow).not.toHaveBeenCalled();
    expect(toolbarOpts.onToggleSelection).not.toHaveBeenCalled();
    expect(toolbarOpts.onKeyboardNavigate).not.toHaveBeenCalled();
  });

  it('focusBrowserNodeElement focuses the mounted DOM row without scrolling', () => {
    const focus = vi.fn();
    const prevDoc = globalThis.document;
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        getElementById: (id: string) => (id === 'file-node-n2' ? { focus } : null),
      },
    });
    try {
      expect(focusBrowserNodeElement('n2')).toBe(true);
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(focusBrowserNodeElement('n-missing')).toBe(false);
    } finally {
      Object.defineProperty(globalThis, 'document', { configurable: true, value: prevDoc });
    }
  });

  it('handles Space/Enter safely: opens focused file row, never hijacks toolbar buttons or unrelated landmarks', () => {
    const opts = makeShortcutOptions({ selectedId: 'n1' });

    // 1. Toolbar button focused: Space & Enter MUST NOT trigger file preview
    const toolbarButton = makeFakeElement({ matches: ['button'] });
    const pdToolbarSpace = vi.fn();
    handleFilesShortcutKeyDown(
      { key: ' ', defaultPrevented: false, isComposing: false, keyCode: 32, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: toolbarButton, preventDefault: pdToolbarSpace },
      opts
    );
    expect(pdToolbarSpace).not.toHaveBeenCalled();
    expect(opts.onOpenRemote).not.toHaveBeenCalled();

    const pdToolbarEnter = vi.fn();
    handleFilesShortcutKeyDown(
      { key: 'Enter', defaultPrevented: false, isComposing: false, keyCode: 13, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: toolbarButton, preventDefault: pdToolbarEnter },
      opts
    );
    expect(pdToolbarEnter).not.toHaveBeenCalled();
    expect(opts.onOpenRemote).not.toHaveBeenCalled();

    // 2. Details summary or SegmentedControl radio focused: NOT hijacked
    const summaryEl = makeFakeElement({ matches: ['summary'] });
    handleFilesShortcutKeyDown(
      { key: 'Enter', defaultPrevented: false, isComposing: false, keyCode: 13, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: summaryEl, preventDefault: vi.fn() },
      opts
    );
    expect(opts.onOpenRemote).not.toHaveBeenCalled();

    // 3. Unrelated non-browser region (e.g., sidebar container): NOT hijacked
    const sidebarRegion = makeFakeElement({ matches: [] });
    handleFilesShortcutKeyDown(
      { key: ' ', defaultPrevented: false, isComposing: false, keyCode: 32, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: sidebarRegion, preventDefault: vi.fn() },
      opts
    );
    expect(opts.onOpenRemote).not.toHaveBeenCalled();

    // 4. Inline row button inside a file row: NOT hijacked
    const rowActionButton = makeFakeElement({ nodeId: 'n1', matches: ['button', '[data-file-item="true"]', '[data-files-browser="true"]'] });
    handleFilesShortcutKeyDown(
      { key: ' ', defaultPrevented: false, isComposing: false, keyCode: 32, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: rowActionButton, preventDefault: vi.fn() },
      opts
    );
    expect(opts.onOpenRemote).not.toHaveBeenCalled();

    // 5. Focused file row inside browser: Space opens Quick Look, Enter opens document viewer
    const fileRowTarget = makeFakeElement({ nodeId: 'n2', matches: ['[data-file-item="true"]', '[data-files-browser="true"]'] });
    const pdFileSpace = vi.fn();
    handleFilesShortcutKeyDown(
      { key: ' ', defaultPrevented: false, isComposing: false, keyCode: 32, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: fileRowTarget, preventDefault: pdFileSpace },
      opts
    );
    expect(pdFileSpace).toHaveBeenCalledOnce();
    expect(opts.onOpenRemote).toHaveBeenCalledWith(opts.nodes[1], 'quick');

    const pdFileEnter = vi.fn();
    handleFilesShortcutKeyDown(
      { key: 'Enter', defaultPrevented: false, isComposing: false, keyCode: 13, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: fileRowTarget, preventDefault: pdFileEnter },
      opts
    );
    expect(pdFileEnter).toHaveBeenCalledOnce();
    expect(opts.onOpenRemote).toHaveBeenLastCalledWith(opts.nodes[1], 'document');

    // 6. Focused folder row: Space prevents scroll without opening preview; Enter opens folder
    const folderTarget = makeFakeElement({ nodeId: 'n3', matches: ['[data-file-item="true"]', '[data-files-browser="true"]'] });
    const pdFolderSpace = vi.fn();
    (opts.onOpenRemote as ReturnType<typeof vi.fn>).mockClear();
    handleFilesShortcutKeyDown(
      { key: ' ', defaultPrevented: false, isComposing: false, keyCode: 32, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: folderTarget, preventDefault: pdFolderSpace },
      opts
    );
    expect(pdFolderSpace).toHaveBeenCalledOnce();
    expect(opts.onOpenRemote).not.toHaveBeenCalled();

    handleFilesShortcutKeyDown(
      { key: 'Enter', defaultPrevented: false, isComposing: false, keyCode: 13, altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, target: folderTarget, preventDefault: vi.fn() },
      opts
    );
    expect(opts.onOpenRemote).toHaveBeenCalledWith(opts.nodes[2], 'document');
  });
});

describe('FilesLoadingSkeleton, FileInspector ScrollArea, and App toolbar/copy contracts', () => {
  it('renders layout-matched list and grid skeletons with accessible status attributes', () => {
    const listHtml = renderToStaticMarkup(<FilesLoadingSkeleton mode="list" count={6} />);
    expect(listHtml).toContain('role="status"');
    expect(listHtml).toContain('aria-busy="true"');
    expect(listHtml).toContain('data-testid="files-loading-skeleton"');
    expect(listHtml).toContain('data-mode="list"');
    expect(listHtml).toContain('animate-pulse');
    expect(listHtml.match(/<tr\b/g)?.length).toBe(7); // 1 header row + 6 skeleton rows

    const gridHtml = renderToStaticMarkup(<FilesLoadingSkeleton mode="grid" count={8} />);
    expect(gridHtml).toContain('data-mode="grid"');
    expect(gridHtml).toContain('animate-pulse');
    expect(gridHtml.match(/rounded-xl border border-border bg-card p-3/g)?.length).toBe(8);
  });

  it('renders FileInspector with ScrollArea and AnimatedDisclosure (zero raw details)', () => {
    const html = renderToStaticMarkup(
      <SystemUIProvider>
        <FileInspector
          node={makeNode()}
          location="我的文件"
          onPreview={vi.fn()}
          onVersionUpload={vi.fn()}
          onVersionDownload={vi.fn()}
          onChange={vi.fn().mockResolvedValue(undefined)}
        />
      </SystemUIProvider>
    );
    expect(html).toContain('<aside');
    expect(html).toContain('aria-label="文件属性"');
    expect(html).toContain('data-scroll-area=""');
    expect(html).toContain('data-slot="animated-disclosure"');
    expect(html).toContain('高级属性');
    expect(html).not.toContain('<details');
    expect(html).not.toContain('overflow-y-auto');
  });

  it('renders QuickLookModal via SDK PreviewModal and keeps App.tsx free of raw details or fixed inset-0 shells', () => {
    const modalHtml = renderToStaticMarkup(
      <SystemUIProvider>
        <QuickLookModal
          target={{
            id: 'file-1',
            name: 'plan.txt',
            mimeType: 'text/plain',
            extension: 'txt',
            sizeBytes: 128,
            contentUrl: '/api/files/file-1/content',
            sourceLabel: '我的文件',
            allowDownload: true,
            readOnly: false,
          }}
          onClose={vi.fn()}
          onDownload={vi.fn()}
          onOpenViewer={vi.fn()}
        />
      </SystemUIProvider>
    );
    expect(modalHtml).toContain('data-slot="preview-modal"');
    expect(modalHtml).toContain('data-testid="quicklook-modal"');
    expect(modalHtml).toContain('快速预览 plan.txt');

    const appSource = fs.readFileSync(path.resolve(import.meta.dirname, '../App.tsx'), 'utf8');
    const modalsHostSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/workspace/FilesModalsHost.tsx'),
      'utf8'
    );
    const previewHostSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/workspace/FilesPreviewHost.tsx'),
      'utf8'
    );
    const headerActionsSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/workspace/FilesHeaderActions.tsx'),
      'utf8'
    );
    const quickLookSource = fs.readFileSync(path.resolve(import.meta.dirname, '../components/QuickLookModal.tsx'), 'utf8');
    const inspectorSource = fs.readFileSync(path.resolve(import.meta.dirname, '../features/inspector/FileInspector.tsx'), 'utf8');
    expect(appSource).not.toContain('<SideInspectorPanel');
    expect(modalsHostSource).toContain('<FileInspectorDialog');
    expect(appSource).not.toContain('<FloatingActionBar');
    expect(appSource).not.toContain('分栏视图');
    expect(appSource).toContain('<DropOverlay');
    expect(appSource).toContain('<StageTransition');
    expect(previewHostSource).toContain('<PreviewModal');
    expect(quickLookSource).toContain('<PreviewModal');
    expect(inspectorSource).toContain('<AnimatedDisclosure');
    for (const source of [appSource, previewHostSource, headerActionsSource, quickLookSource, inspectorSource]) {
      expect(source).not.toContain('<details');
      expect(source).not.toContain('fixed inset-0');
    }
  });

  it('renders human-readable share badges and owner display names instead of opaque enterprise logins, and omits row overflow buttons', () => {
    const sharedNode = makeNode({
      id: 'n-shared',
      name: 'Harness.pdf',
      ownerLogin: 'enterprise.24bd719e03220f0765e539bb86aabb11',
      ownerDisplayName: 'SWHI权限测试员',
      sharedBy: 'enterprise.24bd719e03220f0765e539bb86aabb11',
      sharedByDisplayName: 'SWHI权限测试员',
      shareDirection: 'received',
      shareSourceCount: 3,
      grantSourceType: 'message',
    });
    const sentNode = makeNode({
      id: 'n-sent',
      name: 'Plan.pdf',
      ownerLogin: 'enterprise.6cabad6c7fa8d06fe4ef35f82d9ba682',
      ownerDisplayName: '超级管理员',
      shareDirection: 'sent',
      shareTargetLabel: '测试',
    });

    const listHtml = renderToStaticMarkup(
      <NodesBrowser {...makeBrowserProps({ nodes: [sharedNode, sentNode] })} />
    );
    expect(listHtml).toContain('他人共享 · SWHI权限测试员');
    expect(listHtml).toContain('3 处来源');
    expect(listHtml).toContain('我共享的 · 测试');
    expect(listHtml).not.toContain('enterprise.24bd719e03220f0765e539bb86aabb11');
    expect(listHtml).not.toContain('更多操作');

    const inspectorHtml = renderToStaticMarkup(
      <SystemUIProvider>
        <FileInspector
          node={sharedNode}
          location="个人空间"
          onPreview={vi.fn()}
          onVersionUpload={vi.fn()}
          onVersionDownload={vi.fn()}
          onChange={vi.fn().mockResolvedValue(undefined)}
        />
      </SystemUIProvider>
    );
    expect(inspectorHtml).toContain('SWHI权限测试员');
    expect(inspectorHtml).not.toContain('enterprise.24bd719e03220f0765e539bb86aabb11');
  });

  it('keeps App.tsx on the SDK page skeleton, attached PageToolbar, SplitButton, overflow menu, skeleton loading, and clean copy', () => {
    const appSource = fs.readFileSync(path.resolve(import.meta.dirname, '../App.tsx'), 'utf8');
    const workspaceSources = [
      '../App.tsx',
      '../features/workspace/FilesHeaderActions.tsx',
      '../features/workspace/FilesToolbarFilters.tsx',
      '../features/workspace/FilesReferenceStage.tsx',
      '../features/workspace/FilesModalsHost.tsx',
      '../features/workspace/FilesPreviewHost.tsx',
    ].map((rel) => fs.readFileSync(path.resolve(import.meta.dirname, rel), 'utf8'));
    const combinedWorkspaceSource = workspaceSources.join('\n');
    const nasDialogSource = fs.readFileSync(
      path.resolve(import.meta.dirname, '../features/mounts/NasConnectDialog.tsx'),
      'utf8'
    );

    // Phase 2 SDK page skeleton & attached PageToolbar
    expect(appSource).toContain('<AppPage layout="viewport">');
    expect(appSource).toContain('<PageHeader');
    expect(appSource).toContain('<ContentSurface variant="card"');
    expect(appSource).toContain('<PageToolbar');
    expect(appSource).toContain('variant="attached"');
    expect(appSource).toContain('<PageBody>');
    expect(appSource).toContain('<SearchInput');
    expect(combinedWorkspaceSource).toContain('<SelectControl');
    expect(combinedWorkspaceSource).toContain('<SegmentedControl<ViewMode>');
    expect(combinedWorkspaceSource).toContain('<SplitButton');
    expect(combinedWorkspaceSource).toContain('<IconButton');
    for (const source of workspaceSources) {
      expect(source).not.toContain('@swhi/system-ui/patterns/');
      expect(source).not.toContain('surface-frame');
    }

    // Primary toolbar + SplitButton upload + overflow menu
    expect(combinedWorkspaceSource).toContain('data-testid="files-primary-toolbar"');
    expect(combinedWorkspaceSource).toContain('data-testid="btn-new-folder"');
    expect(combinedWorkspaceSource).toContain('primaryTestId="btn-upload-file"');
    expect(combinedWorkspaceSource).toContain('menuTestId="btn-upload-menu"');
    expect(combinedWorkspaceSource).toContain('data-testid="files-more-actions"');
    expect(combinedWorkspaceSource).toContain('<MoreHorizontal');
    expect(combinedWorkspaceSource).toContain('data-testid="menu-storage-locations"');
    expect(combinedWorkspaceSource).toContain('data-testid="menu-transfers"');
    expect(combinedWorkspaceSource).toContain('data-testid="menu-advanced-search"');

    // Stage 1 AppShell skeleton loading & no redundant SWHI auth badge
    expect(combinedWorkspaceSource).not.toContain('SWHI 统一认证');
    expect(appSource).toContain('<FilesLoadingSkeleton');
    expect(combinedWorkspaceSource).not.toContain('正在加载文件列表…');

    // No permanent 44px footer & no engineering/protocol jargon
    for (const source of workspaceSources) {
      expect(source).not.toContain('<footer');
      expect(source).not.toContain('HTTP Range');
      expect(source).not.toContain('SWHI-Managed');
      expect(source).not.toContain('AES-256-GCM');
      expect(source).not.toContain('流式上传');
    }
    expect(nasDialogSource).not.toContain('AES-256-GCM');
    expect(nasDialogSource).not.toContain('不落库');
  });
});
