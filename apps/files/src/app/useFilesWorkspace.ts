import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import { notify, useFeedbackDialog } from '@swhi/system-ui';
import {
  fetchFolderShortcuts,
  fetchLocations,
  type FolderShortcut,
} from '../api';
import { useFilesSession } from '../features/auth/useFilesSession';
import { useFileDrag } from '../features/browser/useFileDrag';
import { useFilesClipboardDropAndPaste } from '../features/file-operations/clipboardFileDrop';
import { useFileOperations } from '../features/file-operations/useFileOperations';
import type { FilesIntentRoute } from '../features/intents/files-intent';
import { fetchProjectFileSpace } from '../features/intents/project-space-api';
import { useFilesPicker } from '../features/intents/useFilesPicker';
import { useReferenceIntent } from '../features/intents/useReferenceIntent';
import { useLocalLocations } from '../features/local-files/useLocalLocations';
import { scanInProgress } from '../features/mounts/StorageLocationsDialog';
import { useDirectoryListing } from '../features/navigator/useDirectoryListing';
import { useFileEvents } from '../features/navigator/useFileEvents';
import {
  personalRoot,
  smartViewLabels,
  useFilesNavigation,
  type Directory,
} from '../features/navigator/useFilesNavigation';
import { useFilePreview } from '../features/preview/useFilePreview';
import { useFileSelection } from '../features/selection/useFileSelection';
import { useDownloads } from '../features/transfers/useDownloads';
import { useUploads } from '../features/transfers/useUploads';
import { useFilesShortcuts } from '../hooks/useFilesShortcuts';
import {
  buildLocalMountFromFileList,
  localDirectoryMode,
  pickLocalDirectoryNative,
} from '../local-fs';
import {
  buildSortOptions,
  defaultSortLabels,
  resolveCurrentPageTitle,
  resolvePickerIneligibleHint,
  triggerDirectDownload,
  useFilesContextPublisher,
} from './filesWorkspaceHelpers';

export { triggerDirectDownload };
export type FilesViewMode = 'list' | 'grid';
export type FilesShareDirectionFilter = 'all' | 'received' | 'sent';
export type FilesSortOrder = 'view-default' | 'name' | 'updated' | 'size' | 'relevance';

export function useFilesWorkspace() {
  const [locationsState, setLocationsState] = useState<{
    owner: string | null;
    items: StorageLocation[];
  }>({ owner: null, items: [] });
  const [shortcuts, setShortcuts] = useState<FolderShortcut[]>([]);
  const [locationError, setLocationError] = useState<string | null>(null);
  const activeOwnerRef = useRef<string | null>(null);

  const {
    directory: section,
    visit,
    go,
    reset: resetNavigation,
    canGoBack,
    canGoForward,
  } = useFilesNavigation();
  const parentId = section.kind === 'location' ? section.parentId ?? null : null;
  const focusId = section.kind !== 'local' ? section.focusId : undefined;
  const localFolderPath = section.kind === 'local' ? section.path ?? '' : '';

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [shareDirectionFilter, setShareDirectionFilter] = useState<FilesShareDirectionFilter>('all');
  const [shareUserFilter, setShareUserFilter] = useState('');
  const [sourcesTarget, setSourcesTarget] = useState<FileNode | null>(null);
  const [sortBy, setSortBy] = useState<FilesSortOrder>('updated');
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [viewMode, setViewMode] = useState<FilesViewMode>('list');
  const [gridColumns, setGridColumns] = useState(2);
  const [inspectorTarget, setInspectorTarget] = useState<FileNode | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [mountsOpen, setMountsOpen] = useState(false);
  const [connectNasTarget, setConnectNasTarget] = useState<StorageLocation | null>(null);
  const [transfersOpen, setTransfersOpen] = useState(false);
  const [showDirectoryFallback, setShowDirectoryFallback] = useState(false);
  const directoryMode = localDirectoryMode();

  const {
    ids: selectionIds, active: selectedId, multiSelectMode,
    select: setSelectedId, selectAll, selectMany, enterMultiSelect,
    remove: removeFromSelection, toggle: toggleSelection,
  } = useFileSelection();
  const [allSelectedNodes, setAllSelectedNodes] = useState<FileNode[]>([]);
  const [selectingAll, setSelectingAll] = useState(false);
  const [browserFocusNonce, setBrowserFocusNonce] = useState(0);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const directoryUploadRef = useRef<HTMLInputElement>(null);
  const localFallbackInputRef = useRef<HTMLInputElement>(null);
  const abortRouteRef = useRef<() => void>(() => {});
  const clearPreviewRef = useRef<() => void>(() => {});
  const openDirectPreviewRef = useRef<
    (target: import('../features/preview/types').PreviewTarget, mode?: 'quick' | 'document') => void
  >(() => {});
  const handleIntentRouteRef = useRef<(intent: FilesIntentRoute) => void>(() => {});
  const refreshNodesRef = useRef<() => Promise<void>>(async () => {});

  const feedbackDialog = useFeedbackDialog();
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
    setShareDirectionFilter('all');
    setShareUserFilter('');
    setSortBy((sort) => (sort === 'relevance' || sort === 'view-default' ? 'updated' : sort));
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
      setSortBy('updated');
    }
  }, [section, setSelectedId]);

  const localLocations = useLocalLocations(
    section.kind === 'local' ? section.mountId : undefined,
    localFolderPath,
    showToast
  );
  const localMount = localLocations.mount;

  const locations = useMemo(
    () => (locationsState.owner === activeOwnerRef.current ? locationsState.items : []),
    [locationsState]
  );

  const currentLocation = useMemo(
    () =>
      section.kind === 'location'
        ? locations.find((l) => l.id === section.locationId) ?? null
        : null,
    [locations, section]
  );

  const locationsById = useMemo(
    () => new Map(locations.map((loc) => [loc.id, loc])),
    [locations]
  );

  const handleSpotlightSearchQuery = useCallback((query: string) => {
    navigate({ kind: 'smart', view: 'search', label: smartViewLabels.search, query });
    setSearchInput(query);
    setSearchQuery(query);
    setSortBy('updated');
    setSearchDialogOpen(false);
  }, [navigate]);

  const { authState, authMessage, userSummary, sdkClientRef, hostConnected, abortRouteRequest, setWindowDirty, resolveIntent, cancelIntent, openApp, publishWorkspaceContext } = useFilesSession({
    section, locations: locationsState.items, locationsOwner: locationsState.owner, currentLocation, localMount,
    onNavigate: navigate, onIntentRoute: (intent) => handleIntentRouteRef.current(intent),
    onOpenTransfers: () => setTransfersOpen(true), onCloseTransfers: () => setTransfersOpen(false),
    onOpenSearch: () => setSearchDialogOpen(true), onCloseSearch: () => setSearchDialogOpen(false),
    onSearchQuery: handleSpotlightSearchQuery, onNotify: showToast,
  });
  abortRouteRef.current = abortRouteRequest;

  const transferOwner = authState === 'authenticated' ? userSummary?.id ?? null : null;
  activeOwnerRef.current = transferOwner;

  const refreshLocations = useCallback(async () => {
    const ownerAtStart = activeOwnerRef.current;
    if (!ownerAtStart) return;
    try {
      const [locs, shortcutItems] = await Promise.all([fetchLocations(), fetchFolderShortcuts()]);
      if (activeOwnerRef.current !== ownerAtStart) return;
      setLocationsState({ owner: ownerAtStart, items: locs });
      setShortcuts(shortcutItems);
      setLocationError(null);
    } catch (err) {
      if (activeOwnerRef.current !== ownerAtStart) return;
      setLocationError(err instanceof Error ? err.message : '加载存储空间失败');
    }
  }, []);

  useEffect(() => {
    if (authState === 'authenticated' && transferOwner) void refreshLocations();
  }, [authState, transferOwner, refreshLocations]);

  const picker = useFilesPicker({
    locationsById,
    resolveIntent,
    cancelIntent,
    onNotify: showToast,
    onRefreshNodes: () => refreshNodesRef.current(),
  });

  const reference = useReferenceIntent({
    locationsById,
    clearPreview: () => clearPreviewRef.current(),
    openDirectPreview: (target, mode) => openDirectPreviewRef.current(target, mode),
    navigate,
    setSelectedId,
    onNotify: showToast,
  });

  const activePickerSessionIdRef = useRef<string | null>(null);
  activePickerSessionIdRef.current = picker.pickerSession?.intentSessionId ?? null;

  handleIntentRouteRef.current = (intent: FilesIntentRoute) => {
    if (intent.kind === 'picker') {
      reference.clearReferenceView();
      clearPreviewRef.current();
      activePickerSessionIdRef.current = intent.intentSessionId;
      picker.startPickerSession(intent);
      const isCurrentIneligible =
        section.kind === 'local' ||
        (section.kind === 'smart' && section.view === 'trash') ||
        (section.kind === 'location' && currentLocation?.mode === 'external_ro');
      if (intent.projectId) {
        const projectSpace = locations.find((l) => l.category === 'project' && l.mode === 'managed');
        if (projectSpace) navigate({ kind: 'location', locationId: projectSpace.id });
        else if (isCurrentIneligible) navigate(personalRoot);
        const sessionIdAtStart = intent.intentSessionId;
        void fetchProjectFileSpace(intent.projectId, intent.category)
          .then((mapped) => {
            if (!mapped || activePickerSessionIdRef.current !== sessionIdAtStart) return;
            navigate({
              kind: 'location',
              locationId: mapped.locationId,
              parentId: mapped.targetNodeId ?? mapped.rootNodeId,
            });
          })
          .catch(() => {});
      } else if (isCurrentIneligible) {
        navigate(personalRoot);
      }
      return;
    }
    if (intent.kind === 'picker-cancel') {
      picker.handleHostCancelPicker(intent.intentSessionId, intent.reason);
      return;
    }
    if (intent.kind === 'invalid-reference') {
      reference.showInvalidReference(intent.message);
      return;
    }
    void reference.runResolveReferenceIntent(intent);
  };

  const needsRemoteAuth = Boolean(
    section.kind === 'location' &&
      currentLocation?.authMode === 'per_user' &&
      (currentLocation.connectionStatus === 'needs_credentials' ||
        currentLocation.connectionStatus === 'auth_failed')
  );

  const defaultSortLabel = section.kind === 'smart' ? defaultSortLabels[section.view] : undefined;
  const useCursorPagination = Boolean(
    section.kind === 'location' &&
      currentLocation?.mode !== 'external_ro' &&
      !focusId &&
      sortBy !== 'relevance'
  );
  const directoryQuery =
    authState !== 'authenticated' || section.kind === 'local' || needsRemoteAuth
      ? null
      : {
          view: section.kind === 'smart' ? section.view : ('browse' as const),
          locationId: section.kind === 'location' ? section.locationId : undefined,
          parentId,
          focusId: searchQuery ? undefined : focusId,
          search: searchQuery,
          ...(section.kind === 'smart' && section.view === 'shared'
            ? {
                ...(shareDirectionFilter !== 'all' ? { shareDirection: shareDirectionFilter } : {}),
                ...(shareUserFilter ? { shareUser: shareUserFilter } : {}),
              }
            : {}),
          ...(section.kind === 'smart' && section.view === 'search' ? section.filters : {}),
          sort: sortBy === 'view-default' ? undefined : sortBy,
          ...(useCursorPagination ? { limit: 100 } : { pageSize: 80 }),
        };

  const {
    listing,
    loading, showSkeleton,
    loadingMore,
    hasMore,
    error: directoryError,
    refresh: refreshNodes,
    loadPrevious,
    loadNext,
    collectAll,
    findAdjacentImage,
    focusNode,
  } = useDirectoryListing(directoryQuery, transferOwner);
  refreshNodesRef.current = refreshNodes;

  useFileEvents({
    enabled: authState === 'authenticated' && !needsRemoteAuth,
    owner: transferOwner,
    section,
    onInvalidate: () => {
      void refreshNodes();
      void refreshLocations();
    },
  });

  const nodes = useMemo(() => listing?.items ?? [], [listing?.items]);
  const sharedUsers = useMemo(() => listing?.facets?.users ?? [], [listing?.facets?.users]);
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
      .sort((a, b) => a.kind === b.kind ? ((Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || a.name.localeCompare(b.name)) : (a.kind === 'folder' ? -1 : 1));
  }, [localLocations.listing, searchQuery]);

  const uploads = useUploads(
    transferOwner,
    () => {
      void Promise.all([refreshNodes(), refreshLocations()]);
    },
    { onDirtyChange: setWindowDirty }
  );
  const downloads = useDownloads(transferOwner);
  const activeTransfers =
    uploads.tasks.filter(
      (task) => task.status === 'queued' || task.status === 'uploading' || task.status === 'verifying'
    ).length +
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
  openDirectPreviewRef.current = preview.openDirectPreview;

  // FS-05: Purge all workspace caches cleanly on logout or account switch
  const lastOwnerRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastOwnerRef.current !== null && lastOwnerRef.current !== transferOwner) {
      reference.clearReferenceView();
      setLocationsState({ owner: null, items: [] });
      setShortcuts([]);
      setLocationError(null);
      resetNavigation();
      clearSelection();
      setSearchInput('');
      setSearchQuery('');
      setShareDirectionFilter('all');
      setShareUserFilter('');
      setSourcesTarget(null);
      setSortBy('updated');
      setInspectorTarget(null);
      picker.resetPickerState();
      preview.clearPreview();
    }
    lastOwnerRef.current = transferOwner;
  }, [clearSelection, picker, preview, reference, resetNavigation, transferOwner]);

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
      if (
        lastIndexedRef.current &&
        lastIndexedRef.current.startsWith(`${currentLocation.id}:`) &&
        lastIndexedRef.current !== token
      ) {
        void refreshNodes();
      }
      lastIndexedRef.current = token;
    }
  }, [currentLocation, locationScanPhase, locationIndexTime, refreshNodes]);

  const handleUploadFiles = (files: FileList | File[], directory = false) => {
    if (!canWriteHere || section.kind !== 'location') {
      feedbackDialog.warning({ title: '无法上传到当前目录', message: '请选择可写目录后上传。' });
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
          feedbackDialog.warning({
            title: '无法授予目录访问权限',
            message: '当前环境无法授予目录访问权限，请使用兼容目录选择。',
          });
        }
      }
    } else {
      localFallbackInputRef.current?.click();
    }
  };

  const handleFallbackDirectoryChange = (files: FileList | null) => {
    if (!files) return;
    const mounted = buildLocalMountFromFileList(files);
    if (mounted) {
      localLocations.addMount(mounted);
      navigateLocal('', mounted.id);
      showToast(`已打开本地目录：${mounted.rootName}（文件仅保留在本地）`);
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

  useFilesContextPublisher({
    authenticated: authState === 'authenticated',
    section,
    currentLocation,
    breadcrumbs,
    canWriteHere,
    selectedNodes,
    publish: publishWorkspaceContext,
  });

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
        feedbackDialog.error({
          title: '全选目录失败',
          message: error instanceof Error ? error.message : '无法选中全部项目',
        });
      }
    } finally {
      setSelectingAll(false);
    }
  }, [collectAll, feedbackDialog, listing, localVisibleEntries, nodes, section.kind, selectAll, selectingAll, total]);

  const selectionFor = (node: FileNode) => (selectionIds.includes(node.id) ? selectedNodes : [node]);
  const clipboardDrop = useFilesClipboardDropAndPaste({
    sdkClientRef, hostConnected, pickerMode: Boolean(picker.pickerSession),
    hasInMemoryClipboard: Boolean(ops.clipboard), canWriteHere, section, parentId,
    currentDestination, setDragOver, enqueueUploadSources: uploads.enqueueSources,
    refreshNodes, refreshLocations, setSelectedId, notify: showToast,
  });
  const fileDrag = useFileDrag(
    (items, destination) => void ops.transferFiles({ mode: 'move', items }, destination),
    {
      activeClipboardDrag: clipboardDrop.activeClipboardDrag,
      canWriteDestination: (dest) => !picker.pickerSession && Boolean(locationsById.get(dest.locationId)?.canCreate),
      onCopyEntries: clipboardDrop.copyEntriesToDestination,
    }
  );

  const rowSelection = (node: FileNode, event: React.MouseEvent) => {
    if (picker.pickerSession) {
      if (node.kind === 'folder') {
        setSelectedId(node.id);
        return;
      }
      if (picker.togglePickedNode(node)) {
        setSelectedId(node.id);
      }
      return;
    }
    toggleSelection(node.id, nodes.map((item) => item.id), event.shiftKey, multiSelectMode || event.metaKey || event.ctrlKey);
  };
  const toggleItemSelection = (node: FileNode) => toggleSelection(node.id, nodes.map((item) => item.id), false, true);

  const dragStart = (node: FileNode, event: React.DragEvent) => {
    if (fileDrag.start(event, node, selectionFor(node)) && !selectedSet.has(node.id)) {
      setSelectedId(node.id);
    }
  };

  useFilesShortcuts({
    disabled: Boolean(
      preview.previewTarget ||
        ops.hasOpenOperationDialog ||
        Boolean(sourcesTarget) ||
        Boolean(inspectorTarget) ||
        transfersOpen ||
        mountsOpen ||
        Boolean(connectNasTarget) ||
        searchDialogOpen ||
        Boolean(reference.referenceView)
    ),
    pickerMode: Boolean(picker.pickerSession),
    multiSelectMode,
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

  const enterpriseSpaces = locations.filter((l) => l.category !== 'location');
  const externalLocations = locations.filter((l) => l.category === 'location');
  const sortOptions = useMemo(
    () => buildSortOptions(defaultSortLabel, section),
    [defaultSortLabel, section]
  );

  const downloadPreview = () => {
    if (!preview.previewTarget?.allowDownload) return;
    if (preview.previewTarget.directDownloadUrl) {
      triggerDirectDownload(preview.previewTarget.directDownloadUrl, preview.previewTarget.name);
      showToast('已开始下载文件');
      return;
    }
    downloads.enqueue({ kind: 'file', id: preview.previewTarget.id }, preview.previewTarget.name);
    showToast('已加入下载队列');
  };

  const currentPageTitle = resolveCurrentPageTitle({
    section,
    localMount,
    breadcrumbs,
    currentLocation,
  });

  const currentCount = section.kind === 'local' ? localVisibleEntries.length : total;
  const inspectorNode = inspectorTarget ? (nodes.find((n) => n.id === inspectorTarget.id) ?? inspectorTarget) : null;
  const inspectorPanelOpen = Boolean(inspectorNode && !reference.referenceView);
  const pickerIneligibleSectionHint = resolvePickerIneligibleHint(
    picker.pickerSession,
    section,
    currentLocation
  );

  return {
    authState,
    authMessage,
    userSummary,
    openApp,
    transferOwner,
    section,
    parentId,
    localFolderPath,
    canGoBack,
    canGoForward,
    navigate,
    navigateLocal,
    stepNavigation,
    locations,
    shortcuts,
    currentLocation,
    locationsById,
    enterpriseSpaces,
    externalLocations,
    refreshLocations,
    localLocations,
    localMount,
    localVisibleEntries,
    directoryMode,
    showDirectoryFallback,
    handleConnectLocalDirectory,
    handleFallbackDirectoryChange,
    searchInput,
    setSearchInput,
    searchQuery,
    setSearchQuery, shareDirectionFilter, setShareDirectionFilter,
    shareUserFilter, setShareUserFilter, sharedUsers,
    sourcesTarget, setSourcesTarget, sortBy, setSortBy,
    sortOptions, defaultSortLabel, searchDialogOpen, setSearchDialogOpen,
    viewMode, setViewMode, setGridColumns,
    inspectorTarget, setInspectorTarget, dragOver, setDragOver,
    mountsOpen, setMountsOpen, connectNasTarget, setConnectNasTarget,
    transfersOpen, setTransfersOpen, selectionIds, selectedId,
    multiSelectMode, setSelectedId, enterMultiSelect, selectMany,
    toggleItemSelection, selectedNodes, selectingAll, browserFocusNonce,
    toggleSelection, clearSelection, selectCurrentDirectory, selectionFor,
    rowSelection, fileDrag, clipboardDrop, dragStart, nodes, breadcrumbs,
    total,
    loading, showSkeleton,
    loadingMore,
    hasMore,
    errorMsg,
    canWriteHere,
    currentDestination,
    needsRemoteAuth,
    refreshNodes,
    loadPrevious,
    loadNext,
    uploads,
    downloads,
    activeTransfers,
    handleUploadFiles,
    preview,
    downloadPreview,
    ops,
    picker,
    reference,
    showToast,
    currentPageTitle,
    currentCount,
    inspectorPanelOpen,
    inspectorNode,
    pickerIneligibleSectionHint,
    uploadInputRef,
    directoryUploadRef,
    localFallbackInputRef,
  };
}
