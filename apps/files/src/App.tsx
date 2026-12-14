import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import {
  AppPage,
  AppShell,
  Button,
  ContentSurface,
  DropOverlay,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FloatingActionBar,
  IconButton,
  PageBody,
  PageHeader,
  PageToolbar,
  PreviewModal,
  SearchInput,
  SegmentedControl,
  SelectControl,
  SideInspectorPanel,
  Spinner,
  SplitButton,
  StageTransition,
  ToneBadge,
  ToolbarGroup,
  cn,
  notify,
} from '@swhi/system-ui';
import { Empty } from '@swhi/system-ui/patterns';
import {
  ArrowUpDown,
  CheckSquare,
  ClipboardPaste,
  Columns,
  Eye,
  FolderOpen,
  FolderPlus,
  FolderUp,
  HardDrive,
  Info,
  KeyRound,
  LayoutGrid,
  List,
  MoreHorizontal,
  RefreshCw,
  SlidersHorizontal,
  Upload,
} from '@swhi/system-ui/icons';
import {
  disconnectRemoteLocation,
  fetchFolderShortcuts,
  fetchLocations,
  testRemoteLocation,
  updateFolderShortcut,
  type FolderShortcut,
} from './api';
import { QuickLookModal } from './components/QuickLookModal';
import { useFilesSession } from './features/auth/useFilesSession';
import { FilesLoadingSkeleton } from './features/browser/FilesLoadingSkeleton';
import { NodesBrowser } from './features/browser/NodesBrowser';
import { useFileDrag } from './features/browser/useFileDrag';
import { FileContextMenu } from './features/file-operations/FileContextMenu';
import { FileOperationDialogs } from './features/file-operations/FileOperationDialogs';
import { useFileOperations } from './features/file-operations/useFileOperations';
import { FileInspector } from './features/inspector/FileInspector';
import { LocalLocationsView } from './features/local-files/LocalLocationsView';
import { useLocalLocations } from './features/local-files/useLocalLocations';
import { NasConnectDialog } from './features/mounts/NasConnectDialog';
import {
  isRemoteNetworkLocation,
  scanInProgress,
  StorageLocationsDialog,
} from './features/mounts/StorageLocationsDialog';
import { FilesBreadcrumb } from './features/navigator/FilesBreadcrumb';
import { FilesSidebar } from './features/navigator/FilesSidebar';
import { useDirectoryListing } from './features/navigator/useDirectoryListing';
import {
  personalRoot,
  smartViewLabels,
  useFilesNavigation,
  type Directory,
} from './features/navigator/useFilesNavigation';
import { useFilePreview } from './features/preview/useFilePreview';
import { FileSearchDialog } from './features/search/FileSearchDialog';
import { useFileSelection } from './features/selection/useFileSelection';
import { readDroppedUploads } from './features/transfers/directoryUploads';
import { TransferDialog } from './features/transfers/TransferDialog';
import { useDownloads } from './features/transfers/useDownloads';
import { useUploads } from './features/transfers/useUploads';
import { useFilesShortcuts } from './hooks/useFilesShortcuts';
import {
  buildLocalMountFromFileList,
  localDirectoryMode,
  pickLocalDirectoryNative,
} from './local-fs';

const DocumentViewer = lazy(() =>
  import('./features/preview/DocumentViewer').then((module) => ({ default: module.DocumentViewer }))
);

type ViewMode = 'list' | 'grid' | 'split';
type SortOrder = 'view-default' | 'name' | 'updated' | 'size' | 'relevance';

const defaultSortLabels: Partial<Record<keyof typeof smartViewLabels, string>> = {
  shared: '按共享时间',
  recent: '按访问时间',
  trash: '按删除时间',
};

export const App: React.FC = () => {
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [shortcuts, setShortcuts] = useState<FolderShortcut[]>([]);
  const [locationError, setLocationError] = useState<string | null>(null);

  const { directory: section, visit, go, canGoBack, canGoForward } = useFilesNavigation();
  const parentId = section.kind === 'location' ? section.parentId ?? null : null;
  const focusId = section.kind !== 'local' ? section.focusId : undefined;
  const localFolderPath = section.kind === 'local' ? section.path ?? '' : '';

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOrder>('view-default');
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [gridColumns, setGridColumns] = useState(2);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [mountsOpen, setMountsOpen] = useState(false);
  const [connectNasTarget, setConnectNasTarget] = useState<StorageLocation | null>(null);
  const [transfersOpen, setTransfersOpen] = useState(false);
  const [showDirectoryFallback, setShowDirectoryFallback] = useState(false);
  const directoryMode = localDirectoryMode();

  const {
    ids: selectionIds,
    active: selectedId,
    select: setSelectedId,
    selectAll,
    remove: removeFromSelection,
    toggle: toggleSelection,
  } = useFileSelection();
  const [allSelectedNodes, setAllSelectedNodes] = useState<FileNode[]>([]);
  const [selectingAll, setSelectingAll] = useState(false);
  const [browserFocusNonce, setBrowserFocusNonce] = useState(0);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const directoryUploadRef = useRef<HTMLInputElement>(null);
  const localFallbackInputRef = useRef<HTMLInputElement>(null);
  const abortRouteRef = useRef<() => void>(() => {});
  const clearPreviewRef = useRef<() => void>(() => {});

  const showToast = useCallback((msg: string) => {
    notify.info(msg);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedId(null);
    setAllSelectedNodes([]);
  }, [setSelectedId]);

  const clearNavigationState = useCallback(() => {
    clearSelection();
    clearPreviewRef.current();
    setSearchInput('');
    setSearchQuery('');
    setSortBy((sort) => (sort === 'relevance' ? 'view-default' : sort));
  }, [clearSelection]);

  const navigate = useCallback(
    (directory: Directory) => {
      abortRouteRef.current();
      clearNavigationState();
      visit(directory);
      if (directory.kind !== 'local') setSelectedId(directory.focusId ?? null);
    },
    [clearNavigationState, setSelectedId, visit]
  );

  const navigateLocal = useCallback(
    (path = '', mountId = section.kind === 'local' ? section.mountId : undefined) =>
      navigate({ kind: 'local', path, mountId }),
    [navigate, section]
  );

  const stepNavigation = useCallback(
    (direction: -1 | 1) => {
      abortRouteRef.current();
      clearNavigationState();
      go(direction);
    },
    [clearNavigationState, go]
  );

  useEffect(() => {
    if (section.kind !== 'local' && section.focusId) setSelectedId(section.focusId);
    if (section.kind === 'smart' && section.view === 'search') {
      const nextQuery = section.query ?? '';
      setSearchInput(nextQuery);
      setSearchQuery(nextQuery);
      setSortBy('relevance');
    }
  }, [section, setSelectedId]);

  const localLocations = useLocalLocations(
    section.kind === 'local' ? section.mountId : undefined,
    localFolderPath,
    showToast
  );
  const localMount = localLocations.mount;

  const currentLocation = useMemo(
    () =>
      section.kind === 'location'
        ? locations.find((l) => l.id === section.locationId) ?? null
        : null,
    [locations, section]
  );

  const { authState, authMessage, userSummary, abortRouteRequest } = useFilesSession({
    section,
    currentLocation,
    localMount,
    onNavigate: navigate,
    onNotify: showToast,
  });
  abortRouteRef.current = abortRouteRequest;

  const refreshLocations = useCallback(async () => {
    try {
      const [locs, shortcutItems] = await Promise.all([fetchLocations(), fetchFolderShortcuts()]);
      setLocations(locs);
      setShortcuts(shortcutItems);
      setLocationError(null);
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : '加载存储空间失败');
    }
  }, []);

  useEffect(() => {
    if (authState === 'authenticated') void refreshLocations();
  }, [authState, refreshLocations]);

  const needsRemoteAuth = Boolean(
    section.kind === 'location' &&
      currentLocation?.authMode === 'per_user' &&
      (currentLocation.connectionStatus === 'needs_credentials' ||
        currentLocation.connectionStatus === 'auth_failed')
  );

  const defaultSortLabel = section.kind === 'smart' ? defaultSortLabels[section.view] : undefined;
  const directoryQuery =
    authState !== 'authenticated' || section.kind === 'local' || needsRemoteAuth
      ? null
      : {
          view: section.kind === 'smart' ? section.view : ('browse' as const),
          locationId: section.kind === 'location' ? section.locationId : undefined,
          parentId,
          focusId: searchQuery ? undefined : focusId,
          search: searchQuery,
          ...(section.kind === 'smart' && section.view === 'search' ? section.filters : {}),
          sort: sortBy === 'view-default' ? undefined : sortBy,
          pageSize: 80,
        };

  const {
    listing,
    loading,
    error: directoryError,
    refresh: refreshNodes,
    loadPrevious,
    loadNext,
    collectAll,
    findAdjacentImage,
    focusNode,
  } = useDirectoryListing(directoryQuery);

  const nodes = useMemo(() => listing?.items ?? [], [listing?.items]);
  const breadcrumbs = listing?.breadcrumbs ?? [];
  const total = listing?.total ?? 0;
  const errorMsg = directoryError ?? locationError;
  const canWriteHere = section.kind === 'location' && Boolean(listing?.canCreate);
  const currentDestination =
    section.kind === 'location' ? { locationId: section.locationId, parentId } : null;

  useEffect(() => {
    if (searchInput === searchQuery) return;
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput);
      setSelectedId(null);
      setAllSelectedNodes([]);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput, searchQuery, setSelectedId]);

  const localVisibleEntries = useMemo(() => {
    const text = searchQuery.trim().toLowerCase();
    return (localLocations.listing?.entries ?? [])
      .filter((entry) => !text || entry.name.toLowerCase().includes(text))
      .sort((a, b) =>
        a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'folder' ? -1 : 1
      );
  }, [localLocations.listing, searchQuery]);

  const transferOwner = authState === 'authenticated' ? userSummary?.id ?? null : null;
  const uploads = useUploads(transferOwner, () => {
    void Promise.all([refreshNodes(), refreshLocations()]);
  });
  const downloads = useDownloads(transferOwner);
  const activeTransfers =
    uploads.tasks.filter((task) => task.status === 'queued' || task.status === 'uploading').length +
    downloads.tasks.filter((task) => ['queued', 'waiting', 'downloading'].includes(task.status)).length;

  const preview = useFilePreview({
    transferOwner,
    section,
    locations,
    nodes,
    localVisibleEntries,
    selectedId,
    setSelectedId,
    navigate,
    navigateLocal,
    findAdjacentImage,
    focusNode,
    notify: showToast,
  });
  clearPreviewRef.current = preview.clearPreview;

  const ops = useFileOperations({
    section,
    parentId,
    canWriteHere,
    currentDestination,
    enqueueDownload: downloads.enqueue,
    setSelectedId,
    removeFromSelection,
    refreshNodes,
    refreshLocations,
    notify: showToast,
  });

  const mountWorkPending = locations.some(scanInProgress);
  useEffect(() => {
    if (!mountWorkPending) return;
    const timer = window.setInterval(() => void refreshLocations(), 1200);
    return () => window.clearInterval(timer);
  }, [mountWorkPending, refreshLocations]);

  const locationScanPhase = currentLocation?.scan?.phase;
  const locationIndexTime = currentLocation?.lastIndexedAt;
  const lastIndexedRef = useRef<string | null>(null);
  useEffect(() => {
    if (locationScanPhase === 'complete' && locationIndexTime && currentLocation) {
      const token = `${currentLocation.id}:${locationIndexTime}`;
      if (lastIndexedRef.current && lastIndexedRef.current.startsWith(`${currentLocation.id}:`) && lastIndexedRef.current !== token) {
        void refreshNodes();
      }
      lastIndexedRef.current = token;
    }
  }, [currentLocation, locationScanPhase, locationIndexTime, refreshNodes]);

  const handleUploadFiles = (files: FileList | File[], directory = false) => {
    if (!canWriteHere || section.kind !== 'location') {
      showToast('请选择可写目录后上传。');
      return;
    }
    if (!files.length) return;
    uploads.enqueue(files, { locationId: section.locationId, parentId }, directory);
    showToast(`已加入上传队列，共 ${files.length} 个文件`);
  };

  const handleConnectLocalDirectory = async () => {
    if (directoryMode === 'native') {
      try {
        const mounted = await pickLocalDirectoryNative();
        localLocations.addMount(mounted);
        navigateLocal('', mounted.id);
        showToast(`已授权读取 ${mounted.rootName}`);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setShowDirectoryFallback(true);
          showToast('当前环境无法授予目录访问权限，请使用兼容目录选择。');
        }
      }
    } else {
      localFallbackInputRef.current?.click();
    }
  };

  const selectedSet = useMemo(() => new Set(selectionIds), [selectionIds]);
  const selectedNodes = useMemo(
    () =>
      [...new Map([...allSelectedNodes, ...nodes].map((node) => [node.id, node])).values()].filter(
        (node) => selectedSet.has(node.id)
      ),
    [allSelectedNodes, nodes, selectedSet]
  );
  const selectedNode = useMemo(
    () => (section.kind === 'local' ? null : nodes.find((n) => n.id === selectedId) ?? null),
    [nodes, selectedId, section.kind]
  );

  const selectCurrentDirectory = useCallback(async () => {
    if (section.kind === 'local') {
      selectAll(localVisibleEntries.map((entry) => entry.id));
      return;
    }
    if (selectingAll || !listing) return;
    setSelectingAll(true);
    try {
      const items = nodes.length === total ? nodes : await collectAll();
      setAllSelectedNodes(items);
      selectAll(items.map((item) => item.id));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        showToast(error instanceof Error ? error.message : '无法选中全部项目');
      }
    } finally {
      setSelectingAll(false);
    }
  }, [collectAll, listing, localVisibleEntries, nodes, section.kind, selectAll, selectingAll, showToast, total]);

  const selectionFor = (node: FileNode) => (selectionIds.includes(node.id) ? selectedNodes : [node]);
  const fileDrag = useFileDrag((items, destination) => void ops.transferFiles({ mode: 'move', items }, destination));

  const rowSelection = (node: FileNode, event: React.MouseEvent) => {
    toggleSelection(node.id, nodes.map((item) => item.id), event.shiftKey, event.metaKey || event.ctrlKey);
  };

  const dragStart = (node: FileNode, event: React.DragEvent) => {
    if (fileDrag.start(event, node, selectionFor(node)) && !selectedSet.has(node.id)) {
      setSelectedId(node.id);
    }
  };

  useFilesShortcuts({
    disabled: Boolean(
      preview.previewTarget || ops.hasOpenOperationDialog || transfersOpen || mountsOpen || Boolean(connectNasTarget) || searchDialogOpen
    ),
    section,
    viewMode,
    gridColumns,
    nodes,
    localVisibleEntries,
    selectedId,
    selectedNodes,
    clipboard: ops.clipboard,
    currentDestination,
    canWriteHere,
    canGoBack,
    canGoForward,
    onStepNavigation: stepNavigation,
    onSelectAll: selectCurrentDirectory,
    onClearSelection: clearSelection,
    onCopyOrCut: ops.rememberFiles,
    onPaste: (clipboard, destination) => ops.transferFiles(clipboard, destination),
    onToggleSelection: toggleSelection,
    onKeyboardNavigate: () => setBrowserFocusNonce((nonce) => nonce + 1),
    onOpenLocal: preview.openLocalPreview,
    onOpenRemote: preview.openRemotePreview,
    onTrash: (items) => ops.removeFiles(items, false),
    onPurge: ops.setPurgeTarget,
  });

  const [cachedInspectedNode, setCachedInspectedNode] = useState<FileNode | null>(null);
  const [cachedSelectionCount, setCachedSelectionCount] = useState(0);

  const selectionCount = Math.max(selectionIds.length, selectedNodes.length);
  if (selectionCount > 0 && selectionCount !== cachedSelectionCount) {
    setCachedSelectionCount(selectionCount);
  }
  if (selectedNode && selectedNode !== cachedInspectedNode) {
    setCachedInspectedNode(selectedNode);
  }

  const enterpriseSpaces = locations.filter((l) => l.category !== 'location');
  const externalLocations = locations.filter((l) => l.category === 'location');
  const sortOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    if (defaultSortLabel) opts.push({ value: 'view-default', label: defaultSortLabel });
    if (section.kind === 'smart' && section.view === 'search') {
      opts.push({ value: 'relevance', label: '相关性' });
    }
    opts.push(
      { value: 'name', label: '按名称' },
      { value: 'updated', label: '按更新时间' },
      { value: 'size', label: '按大小' }
    );
    return opts;
  }, [defaultSortLabel, section]);

  if (authState === 'connecting') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-canvas text-foreground">
        <RefreshCw className="h-5 w-5 animate-spin text-primary" />
        <p className="text-caption text-muted-foreground">{authMessage}</p>
      </div>
    );
  }

  if (authState === 'error') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-canvas p-6 text-center text-foreground">
        <HardDrive className="h-8 w-8 text-danger" />
        <h1 className="text-section-title font-semibold">无法连接企业文件服务</h1>
        <p className="max-w-md text-caption text-muted-foreground">{authMessage}</p>
      </div>
    );
  }

  const downloadPreview = () => {
    if (!preview.previewTarget?.allowDownload) return;
    downloads.enqueue({ kind: 'file', id: preview.previewTarget.id }, preview.previewTarget.name);
    showToast('已加入下载队列');
  };

  const currentPageTitle =
    section.kind === 'local'
      ? localMount
        ? `本地电脑 · ${localMount.rootName}`
        : '本地电脑'
      : section.kind === 'smart'
        ? section.label
        : breadcrumbs.length > 0
          ? breadcrumbs[breadcrumbs.length - 1]!.name
          : currentLocation?.name ?? '文件资源';

  const currentCount = section.kind === 'local' ? localVisibleEntries.length : total;
  const showInspector = Boolean(selectedNode && (viewMode === 'split' || inspectorOpen));
  const showSplitPlaceholder = Boolean(!selectedNode && viewMode === 'split' && section.kind !== 'local' && !needsRemoteAuth);
  const inspectorPanelOpen = showInspector || showSplitPlaceholder;
  const inspectorNode = selectedNode ?? cachedInspectedNode;
  const hasSelection = selectionCount > 0;

  return (
    <>
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            handleUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={directoryUploadRef}
        type="file"
        multiple
        {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.length) handleUploadFiles(event.target.files, true);
          else showToast('目录选择器只能读取文件。可以将整个文件夹拖入可写目录以保留空文件夹。');
          event.target.value = '';
        }}
      />
      <input
        ref={localFallbackInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            const mounted = buildLocalMountFromFileList(e.target.files);
            if (mounted) {
              localLocations.addMount(mounted);
              navigateLocal('', mounted.id);
              showToast(`已打开本地目录：${mounted.rootName}（文件仅保留在本地）`);
            }
            e.target.value = '';
          }
        }}
      />

      <AppShell
        testId="files-app-root"
        scrollStage={false}
        appTitle="文件资源"
        appSubtitle="统一资源与存储"
        appIcon={<FolderOpen size={18} strokeWidth={2} aria-hidden="true" />}
        storageKey="swhi-files-sidebar-collapsed"
        onBrandClick={() => navigate(personalRoot)}
        user={
          userSummary
            ? {
                displayName: userSummary.displayName,
                login: userSummary.enterpriseLogin ?? userSummary.login,
              }
            : null
        }
        breadcrumb={
          <FilesBreadcrumb
            section={section}
            localMount={localMount}
            localFolderPath={localFolderPath}
            breadcrumbs={breadcrumbs}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            canWriteLocation={Boolean(currentLocation?.canCreate)}
            dropHandlers={fileDrag.dropHandlers}
            onStepNavigation={stepNavigation}
            onNavigate={navigate}
            onNavigateLocal={navigateLocal}
          />
        }
        onDragOver={(e) => {
          if (!canWriteHere || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!canWriteHere || section.kind !== 'location' || !e.dataTransfer.types.includes('Files')) return;
          const destination = { locationId: section.locationId, parentId };
          void readDroppedUploads(e.dataTransfer)
            .then((sources) => {
              if (!sources.length) return;
              uploads.enqueueSources(sources, destination);
              showToast(`已加入上传队列，共 ${sources.length} 项`);
            })
            .catch((error: unknown) => showToast(error instanceof Error ? error.message : '无法读取拖入的文件夹'));
        }}
        renderNavigation={(collapsed, closeMobile) => (
          <FilesSidebar
            collapsed={collapsed}
            closeMobile={closeMobile}
            section={section}
            parentId={parentId}
            shortcuts={shortcuts}
            enterpriseSpaces={enterpriseSpaces}
            externalLocations={externalLocations}
            localMounts={localLocations.mounts}
            localMount={localMount}
            dropHandlers={fileDrag.dropHandlers}
            onNavigate={navigate}
          />
        )}
      >
        <AppPage layout="viewport">
          <PageHeader
            title={currentPageTitle}
            meta={
              <>
                <span
                  data-testid="files-item-count"
                  className="tabular shrink-0 text-supporting text-muted-foreground"
                >
                  {section.kind === 'local'
                    ? `${currentCount} 项`
                    : nodes.length < total
                      ? `${nodes.length} / ${total} 项`
                      : `${total} 项`}
                </span>
                {currentLocation?.mode === 'external_ro' && (
                  <ToneBadge
                    tone={
                      currentLocation.connectionStatus === 'auth_failed' ||
                      currentLocation.status === 'offline' ||
                      currentLocation.status === 'degraded'
                        ? 'danger'
                        : currentLocation.connectionStatus === 'needs_credentials'
                          ? 'brand'
                          : 'neutral'
                    }
                  >
                    {currentLocation.connectionStatus === 'needs_credentials'
                      ? '待绑定'
                      : currentLocation.connectionStatus === 'auth_failed'
                        ? '认证失效'
                        : currentLocation.status === 'offline'
                          ? '离线'
                          : currentLocation.status === 'degraded'
                            ? '状态异常'
                            : '只读'}
                  </ToneBadge>
                )}
              </>
            }
            actions={
              <ToolbarGroup aria-label="页面操作">
                {canWriteHere && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      data-testid="btn-new-folder"
                      onClick={() => ops.setFolderDialogOpen(true)}
                    >
                      <FolderPlus className="size-4" />
                      新建文件夹
                    </Button>
                    <SplitButton
                      primaryTestId="btn-upload-file"
                      menuTestId="btn-upload-menu"
                      menuAriaLabel="更多上传选项"
                      menuContentClassName="w-40"
                      onClick={() => uploadInputRef.current?.click()}
                      menuContent={
                        <>
                          <DropdownMenuItem onSelect={() => uploadInputRef.current?.click()}>
                            <Upload className="size-4" />
                            上传文件
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => directoryUploadRef.current?.click()}>
                            <FolderUp className="size-4" />
                            上传文件夹
                          </DropdownMenuItem>
                        </>
                      }
                    >
                      <Upload className="size-4" />
                      上传
                    </SplitButton>
                  </>
                )}

                {activeTransfers > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="btn-active-transfers"
                    className="tabular"
                    onClick={() => setTransfersOpen(true)}
                  >
                    <ArrowUpDown className="size-4" />
                    传输 {activeTransfers}
                  </Button>
                )}

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton
                      type="button"
                      variant="outline"
                      aria-label="更多操作"
                      data-testid="files-more-actions"
                    >
                      <MoreHorizontal className="size-4" />
                    </IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    {ops.clipboard && currentDestination && canWriteHere && (
                      <>
                        <DropdownMenuItem
                          data-testid="menu-paste-files"
                          onSelect={() => void ops.transferFiles(ops.clipboard!, currentDestination)}
                        >
                          <ClipboardPaste className="size-4" />
                          粘贴 {ops.clipboard.items.length} 项
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                      </>
                    )}
                    <DropdownMenuItem data-testid="menu-advanced-search" onSelect={() => setSearchDialogOpen(true)}>
                      <SlidersHorizontal className="size-4" />
                      高级搜索
                    </DropdownMenuItem>
                    {((section.kind === 'local' && localVisibleEntries.length > 0) ||
                      (section.kind !== 'local' && nodes.length > 0)) && (
                      <DropdownMenuItem
                        disabled={selectingAll}
                        data-testid="menu-select-all"
                        onSelect={() => void selectCurrentDirectory()}
                      >
                        <CheckSquare className="size-4" />
                        {selectingAll ? '正在选择…' : '全选当前目录'}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem data-testid="menu-transfers" onSelect={() => setTransfersOpen(true)}>
                      <ArrowUpDown className="size-4" />
                      文件传输{activeTransfers > 0 ? ` · ${activeTransfers}` : ''}
                    </DropdownMenuItem>
                    <DropdownMenuItem data-testid="menu-storage-locations" onSelect={() => setMountsOpen(true)}>
                      <HardDrive className="size-4" />
                      存储位置
                    </DropdownMenuItem>
                    {section.kind === 'location' &&
                      currentLocation?.mode === 'external_ro' &&
                      !isRemoteNetworkLocation(currentLocation) && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            data-testid="nas-sync-button"
                            disabled={ops.syncingNas || scanInProgress(currentLocation)}
                            onSelect={() => void ops.handleSyncNas(currentLocation.id)}
                          >
                            <RefreshCw className={cn('size-4', ops.syncingNas && 'animate-spin')} />
                            {scanInProgress(currentLocation) ? '正在同步索引…' : '同步目录索引'}
                          </DropdownMenuItem>
                        </>
                      )}
                    {section.kind === 'location' && currentLocation?.authMode === 'per_user' && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          data-testid="nas-account-button"
                          onSelect={() => setConnectNasTarget(currentLocation)}
                        >
                          <KeyRound className="size-4" />
                          {currentLocation.connectedAccount
                            ? `NAS 账号：${currentLocation.connectedAccount}`
                            : '绑定 NAS 账号'}
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </ToolbarGroup>
            }
          />

          {errorMsg && (
            <div role="alert" className="shrink-0 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2 text-control text-danger">
              {errorMsg}
            </div>
          )}

          <ContentSurface variant="card" className="relative">
            <DropOverlay
              open={dragOver}
              icon={<Upload className="size-8" aria-hidden="true" />}
              title="松开鼠标即可上传到当前目录"
              description="支持批量文件与文件夹拖入上传"
              testId="files-drop-overlay"
              className="rounded-2xl"
            />

            <PageToolbar
              variant="attached"
              data-testid="files-primary-toolbar"
              aria-label="浏览工具"
              search={
                <SearchInput
                  value={searchInput}
                  onChange={setSearchInput}
                  placeholder="搜索文件名…"
                  aria-label="搜索文件名"
                  clearLabel="清除搜索"
                />
              }
              filters={
                section.kind !== 'local' ? (
                  <SelectControl
                    label="排序方式"
                    width="compact"
                    value={sortBy === 'view-default' && !defaultSortLabel ? 'name' : sortBy}
                    onChange={(val) => setSortBy(val as SortOrder)}
                    options={sortOptions}
                  />
                ) : undefined
              }
              end={
                section.kind !== 'local' ? (
                  <SegmentedControl<ViewMode>
                    ariaLabel="切换文件视图"
                    value={viewMode}
                    onValueChange={setViewMode}
                    options={[
                      { value: 'list', label: '列表视图', iconOnly: true, icon: <List size={15} aria-hidden="true" /> },
                      { value: 'grid', label: '图标视图', iconOnly: true, icon: <LayoutGrid size={15} aria-hidden="true" /> },
                      { value: 'split', label: '分栏视图', iconOnly: true, icon: <Columns size={15} aria-hidden="true" /> },
                    ]}
                  />
                ) : undefined
              }
            />

            <PageBody>
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                {section.kind === 'local' ? (
                  <LocalLocationsView
                    directoryMode={directoryMode}
                    showDirectoryFallback={showDirectoryFallback}
                    mounts={localLocations.mounts}
                    mount={localMount}
                    permissions={localLocations.permissions}
                    entries={localVisibleEntries}
                    loading={localLocations.loading}
                    listingError={localLocations.listing?.error}
                    requiresPermission={localLocations.listing?.requiresPermission}
                    selectedIds={selectionIds}
                    activeId={selectedId}
                    focusNonce={browserFocusNonce}
                    onSelectMount={(mountId) => navigate({ kind: 'local', mountId })}
                    onConnectDirectory={() => void handleConnectLocalDirectory()}
                    onPickFallback={() => localFallbackInputRef.current?.click()}
                    onRefresh={localLocations.refresh}
                    onRemoveMount={(target) => {
                      void localLocations.removeMount(target).then(() => {
                        if (localMount?.id === target.id) navigate({ kind: 'local' });
                      });
                    }}
                    onSelectEntry={(entry, event) =>
                      toggleSelection(
                        entry.id,
                        localVisibleEntries.map((item) => item.id),
                        event.shiftKey,
                        event.metaKey || event.ctrlKey
                      )
                    }
                    onClearSelection={clearSelection}
                    onOpenEntry={(entry) => preview.openLocalPreview(entry, 'document')}
                    onNotify={showToast}
                  />
                ) : needsRemoteAuth && currentLocation ? (
                  <div className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-2xl border border-border bg-surface-secondary/50 p-8 text-center">
                    <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
                      <HardDrive className="size-6" />
                    </div>
                    <h2 className="text-detail-title font-semibold text-foreground">
                      {currentLocation.connectionStatus === 'auth_failed'
                        ? `${currentLocation.name} 账号认证已失效`
                        : `连接 ${currentLocation.name}`}
                    </h2>
                    <p className="mt-2 text-body leading-relaxed text-muted-foreground">
                      请使用您的个人 NAS 账号登录，以只读方式浏览授权范围内的共享目录与文件。
                      凭据将加密保存，也可选择仅本次会话有效或随时解绑。
                    </p>
                    <Button
                      type="button"
                      data-testid="btn-connect-nas"
                      className="mt-5"
                      onClick={() => setConnectNasTarget(currentLocation)}
                    >
                      {currentLocation.connectionStatus === 'auth_failed' ? '重新输入 NAS 账号' : '输入个人 NAS 账号'}
                    </Button>
                  </div>
                ) : loading && nodes.length === 0 ? (
                  <FilesLoadingSkeleton mode={viewMode === 'grid' ? 'grid' : 'list'} />
                ) : nodes.length === 0 ? (
                  <Empty
                    fill
                    variant={searchQuery.trim() ? 'search' : 'empty'}
                    title={searchQuery.trim() ? '没有匹配的文件' : '当前目录为空'}
                    detail={
                      searchQuery.trim()
                        ? '请尝试调整或清除搜索关键词'
                        : canWriteHere
                          ? '点击「新建文件夹」或将文件拖入此处上传'
                          : '暂无匹配的文件资源'
                    }
                    action={
                      searchQuery.trim() ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => setSearchInput('')}>
                          清除搜索
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <StageTransition
                    transitionKey={viewMode}
                    className="flex min-h-0 flex-1 flex-col"
                  >
                    <NodesBrowser
                      nodes={nodes}
                      mode={viewMode === 'grid' ? 'grid' : 'list'}
                      selected={selectionIds}
                      activeId={selectedId}
                      focusNonce={browserFocusNonce}
                      total={total}
                      onSelect={rowSelection}
                      onClearSelection={clearSelection}
                      onColumnsChange={setGridColumns}
                      onOpen={(node) => preview.openRemotePreview(node, 'document')}
                      onContextSelect={(node) => {
                        if (!selectionIds.includes(node.id)) setSelectedId(node.id);
                      }}
                      onDragStart={dragStart}
                      onDragEnd={fileDrag.end}
                      dropHandlers={(node) =>
                        fileDrag.dropHandlers({ locationId: node.locationId, parentId: node.id }, node.virtualPath)
                      }
                      renderMenu={(node) => (
                        <FileContextMenu
                          node={node}
                          selection={selectionFor(node)}
                          shortcuts={shortcuts}
                          clipboard={ops.clipboard}
                          currentDestination={currentDestination}
                          canWriteHere={canWriteHere}
                          onQuickLook={(target) => preview.openRemotePreview(target, 'quick')}
                          onOpen={(target) => preview.openRemotePreview(target, 'document')}
                          onInspect={(target) => {
                            setSelectedId(target.id);
                            setInspectorOpen(true);
                          }}
                          onToggleFavorite={(target) => void ops.handleToggleFavorite(target)}
                          onToggleShortcut={(target, enabled) => {
                            void updateFolderShortcut(target.id, enabled)
                              .then(refreshLocations)
                              .catch((error: unknown) =>
                                showToast(error instanceof Error ? error.message : '无法更新快捷方式')
                              );
                          }}
                          onCopyOrCut={ops.rememberFiles}
                          onMoveDialog={ops.setMoveTarget}
                          onPasteInto={(destination, destinationPath) => {
                            if (ops.clipboard) void ops.transferFiles(ops.clipboard, destination, 'fail', destinationPath);
                          }}
                          onDuplicate={(items) => {
                            if (currentDestination) void ops.transferFiles({ mode: 'copy', items }, currentDestination, 'keepBoth');
                          }}
                          onCopyResourceRef={(target) => {
                            void navigator.clipboard
                              ?.writeText(JSON.stringify(target.resourceRef, null, 2))
                              .then(() => showToast('已复制资源引用'))
                              .catch(() => {});
                          }}
                          onShare={ops.setShareTarget}
                          onDownload={ops.downloadFiles}
                          onCompress={ops.compressFiles}
                          onExtract={ops.extractFile}
                          onRename={ops.startRename}
                          onTrash={(items) => void ops.removeFiles(items, false)}
                          onRestore={(target) => void ops.handleRestore(target)}
                          onPurge={ops.setPurgeTarget}
                        />
                      )}
                      thumbnail={preview.getThumbnail}
                      onPreview={preview.openRemotePreview}
                      onFavorite={(node) => void ops.handleToggleFavorite(node)}
                      onTrash={(node) => void ops.removeFiles([node], false)}
                      onPurge={(node) => ops.setPurgeTarget([node])}
                      onRestore={(node) => void ops.handleRestore(node)}
                    />
                  </StageTransition>
                )}
              </div>

              <SideInspectorPanel
                open={inspectorPanelOpen}
                width={288}
                ariaLabel={showSplitPlaceholder ? '文件属性预览' : '文件属性'}
                testId="files-side-inspector"
                className={cn(
                  'max-lg:max-h-80 max-lg:w-full! max-lg:border-s-0 max-lg:border-t',
                  showSplitPlaceholder && 'hidden lg:block bg-card/50'
                )}
                contentClassName="max-lg:w-full!"
              >
                {showSplitPlaceholder ? (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center text-supporting text-muted-foreground">
                    <Info className="mb-2 size-6 opacity-50" />
                    <p>选择一个文件或文件夹以查看属性、标签与历史版本</p>
                  </div>
                ) : inspectorNode ? (
                  <FileInspector
                    key={inspectorNode.id}
                    embedded
                    node={inspectorNode}
                    location={locations.find((location) => location.id === inspectorNode.locationId)?.name ?? inspectorNode.locationId}
                    onPreview={() => preview.openRemotePreview(inspectorNode)}
                    onChange={refreshNodes}
                    onClose={
                      viewMode === 'split'
                        ? undefined
                        : () => setInspectorOpen(false)
                    }
                    onVersionDownload={(version) => {
                      downloads.enqueue({ kind: 'file', id: inspectorNode.id, version }, inspectorNode.name);
                      showToast('已加入下载队列');
                    }}
                    onVersionUpload={(file) => {
                      uploads.enqueue([file], { locationId: inspectorNode.locationId, parentId: inspectorNode.parentId }, false, inspectorNode.id);
                      setTransfersOpen(true);
                    }}
                  />
                ) : null}
              </SideInspectorPanel>
            </div>

            {(loadPrevious || loadNext) && (
              <div className="flex shrink-0 items-center justify-center gap-2 border-t border-border/80 px-3.5 py-1.5">
                {loadPrevious && (
                  <Button type="button" variant="outline" size="xs" disabled={loading} onClick={() => void loadPrevious()}>
                    上一页
                  </Button>
                )}
                <span className="tabular text-supporting text-muted-foreground">
                  已加载 {nodes.length} / {total} 项
                </span>
                {loadNext && (
                  <Button type="button" variant="outline" size="xs" disabled={loading} onClick={() => void loadNext()}>
                    {loading ? '正在加载…' : '加载更多'}
                  </Button>
                )}
              </div>
            )}

            <FloatingActionBar
              open={hasSelection}
              variant="docked"
              controlSize="sm"
              ariaLabel="选中项操作"
              testId="files-selection-bar"
              className="min-h-12 shrink-0 justify-start gap-1.5 border-border/80 bg-accent/35 px-3.5 py-1.5 shadow-none"
            >
              <span className="tabular shrink-0 text-caption font-medium text-accent-foreground">
                已选 {selectionCount > 0 ? selectionCount : cachedSelectionCount} 项
              </span>
              {section.kind === 'local' && localVisibleEntries.some((entry) => selectionIds.includes(entry.id) && entry.file) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    ops.setLocalUploadTarget(
                      localVisibleEntries.flatMap((entry) =>
                        selectionIds.includes(entry.id) && entry.file ? [entry.file] : []
                      )
                    )
                  }
                >
                  上传所选本地文件…
                </Button>
              )}
              {selectedNodes.filter((node) => node.capabilities.includes('rename')).length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => ops.setBatchRename(selectedNodes.filter((node) => node.capabilities.includes('rename')))}
                >
                  批量重命名…
                </Button>
              )}
              {selectedNodes.length > 1 &&
                selectedNodes.some((node) => node.capabilities.includes('download') || (node.kind === 'folder' && node.capabilities.includes('open'))) && (
                <Button type="button" variant="outline" onClick={() => ops.downloadFiles(selectedNodes)}>下载所选项目</Button>
              )}
              {selectedNodes.length > 1 && canWriteHere && currentDestination && (
                <Button type="button" variant="outline" onClick={() => ops.compressFiles(selectedNodes)}>压缩为 ZIP…</Button>
              )}
              {selectedNodes.some((node) => node.capabilities.includes('restore')) && (
                <Button type="button" variant="outline" onClick={() => void ops.handleRestoreMany(selectedNodes)}>
                  {selectedNodes.length > 1 ? '批量恢复' : '恢复'}
                </Button>
              )}
              {selectedNodes.length > 1 && selectedNodes.some((node) => node.capabilities.includes('trash')) && (
                <Button type="button" variant="outline" onClick={() => void ops.removeFiles(selectedNodes, false)}>移至回收站</Button>
              )}
              {selectedNodes.length > 1 && selectedNodes.some((node) => node.capabilities.includes('purge')) && (
                <Button
                  type="button"
                  variant="outline"
                  className="text-destructive"
                  onClick={() => ops.setPurgeTarget(selectedNodes.filter((node) => node.capabilities.includes('purge')))}
                >
                  彻底删除…
                </Button>
              )}
              {selectedNode?.capabilities.includes('preview') && (
                <Button
                  type="button"
                  variant="secondary"
                  data-testid="btn-quicklook"
                  onClick={() => preview.openRemotePreview(selectedNode)}
                  className="bg-accent text-accent-foreground hover:bg-accent/80"
                >
                  <Eye className="size-4" />
                  快速预览
                </Button>
              )}
              {selectedNode && viewMode !== 'split' && (
                <Button
                  type="button"
                  variant={inspectorOpen ? 'secondary' : 'outline'}
                  aria-pressed={inspectorOpen}
                  onClick={() => setInspectorOpen((open) => !open)}
                >
                  <Info className="size-4" />
                  属性与版本
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className="ms-auto"
                onClick={clearSelection}
              >
                取消选择
              </Button>
            </FloatingActionBar>
            </PageBody>
          </ContentSurface>
        </AppPage>
      </AppShell>

      <FileOperationDialogs
        locations={locations}
        suggestedLocationId={section.kind === 'location' ? section.locationId : undefined}
        folderDialogOpen={ops.folderDialogOpen}
        onFolderDialogOpenChange={ops.setFolderDialogOpen}
        newFolderName={ops.newFolderName}
        onNewFolderNameChange={ops.setNewFolderName}
        folderBusy={ops.folderBusy}
        folderError={ops.folderError}
        onCreateFolderSubmit={(e) => void ops.handleCreateFolderSubmit(e)}
        renameTarget={ops.renameTarget}
        onCloseRename={() => ops.setRenameTarget(null)}
        renameValue={ops.renameValue}
        onRenameValueChange={ops.setRenameValue}
        renameBusy={ops.renameBusy}
        renameError={ops.renameError}
        onRenameSubmit={(e) => void ops.handleRenameSubmit(e)}
        shareTarget={ops.shareTarget}
        onCloseShare={() => ops.setShareTarget(null)}
        localUploadTarget={ops.localUploadTarget}
        onCloseLocalUpload={() => ops.setLocalUploadTarget([])}
        onUploadLocalFiles={async (files, destination) => {
          uploads.enqueue(files, destination);
          showToast(`已加入上传队列，共 ${files.length} 个文件`);
        }}
        batchRename={ops.batchRename}
        onCloseBatchRename={() => ops.setBatchRename([])}
        onBatchRename={ops.handleBatchRename}
        archiveTask={ops.archiveTask}
        onCloseArchive={() => ops.setArchiveTask(null)}
        onArchiveComplete={(id, kind) => {
          ops.setArchiveTask(null);
          setSelectedId(id);
          showToast(kind === 'compress' ? 'ZIP 已保存' : 'ZIP 已解压');
          void refreshNodes();
        }}
        moveTarget={ops.moveTarget}
        onCloseMove={() => ops.setMoveTarget([])}
        onMoveFiles={(items, destination, destinationPath) => ops.transferFiles({ mode: 'move', items }, destination, 'fail', destinationPath)}
        conflicts={ops.conflicts}
        onCloseConflicts={() => ops.setConflicts(null)}
        onResolveConflictsKeepBoth={(clipboard, destination) => {
          void ops.transferFiles(clipboard, destination, 'keepBoth');
        }}
        purgeTarget={ops.purgeTarget}
        purgeBusy={ops.purgeBusy}
        onClosePurge={() => ops.setPurgeTarget([])}
        onConfirmPurge={(items) => ops.removeFiles(items, true)}
      />

      {searchDialogOpen && (
        <FileSearchDialog
          locations={locations}
          initialText={searchInput}
          initialFilters={section.kind === 'smart' && section.view === 'search' ? section.filters : undefined}
          onClose={() => setSearchDialogOpen(false)}
          onApply={(text, filters) => {
            navigate({ kind: 'smart', view: 'search', label: smartViewLabels.search, filters, query: text });
            setSearchInput(text);
            setSearchQuery(text);
            setSortBy('relevance');
            setSearchDialogOpen(false);
          }}
        />
      )}
      <StorageLocationsDialog
        open={mountsOpen}
        onOpenChange={setMountsOpen}
        locations={locations}
        syncing={ops.syncingNas}
        onSync={(id) => void ops.handleSyncNas(id)}
        onRefresh={() => void refreshLocations()}
        onConnectRemote={(location) => {
          setMountsOpen(false);
          setConnectNasTarget(location);
        }}
        onDisconnectRemote={(location) => {
          void disconnectRemoteLocation(location.id)
            .then(async () => {
              showToast(`已解绑「${location.name}」的个人账号`);
              await refreshLocations();
            })
            .catch((err: unknown) => showToast(err instanceof Error ? err.message : '解绑失败'));
        }}
        onTestRemote={(location) => {
          void testRemoteLocation(location.id)
            .then(async (updated) => {
              showToast(
                updated.connectionStatus === 'connected'
                  ? `「${location.name}」连接正常`
                  : updated.connectionStatus === 'auth_failed'
                    ? `「${location.name}」凭据失效，请重新验证`
                    : `「${location.name}」当前离线或不可达`
              );
              await refreshLocations();
            })
            .catch((err: unknown) => showToast(err instanceof Error ? err.message : '连接检测失败'));
        }}
      />
      {connectNasTarget && (
        <NasConnectDialog
          location={connectNasTarget}
          onClose={() => setConnectNasTarget(null)}
          onConnected={() => {
            showToast(`已成功连接「${connectNasTarget.name}」`);
            void Promise.all([refreshLocations(), refreshNodes()]);
          }}
        />
      )}
      <TransferDialog
        open={transfersOpen}
        onOpenChange={setTransfersOpen}
        uploads={uploads}
        downloads={downloads}
      />

      {preview.previewMode === 'document' && preview.previewTarget ? (
        <Suspense
          fallback={
            <PreviewModal
              open
              onOpenChange={() => {}}
              ariaLabel="正在打开文件查看器"
              closeOnBackdropClick={false}
              closeOnEscape={false}
              panelClassName="h-auto w-auto rounded-xl px-5 py-3 sm:rounded-xl"
            >
              <div role="status" className="flex items-center gap-2 text-control text-foreground">
                <Spinner aria-hidden="true" />
                正在打开文件查看器…
              </div>
            </PreviewModal>
          }
        >
          <DocumentViewer
            target={preview.previewTarget}
            onDownload={downloadPreview}
            onFrame={preview.rememberPreviewFrame}
            onClose={preview.closePreview}
            onImageStep={preview.stepImage}
          />
        </Suspense>
      ) : (
        <QuickLookModal
          target={preview.previewTarget}
          onDownload={downloadPreview}
          onFrame={preview.rememberPreviewFrame}
          onOpenViewer={() => preview.setPreviewMode('document')}
          onStepItem={preview.stepQuickLook}
          canStepPrev={preview.canStepQuickLookPrev}
          canStepNext={preview.canStepQuickLookNext}
          onClose={preview.closePreview}
        />
      )}
    </>
  );
};
