import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import {
  AppShell,
  AppShellNavGroup,
  AppShellNavItem,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
} from '@swhi/system-ui';
import {
  bindStandaloneTheme,
  bindWorkspaceTheme,
  shadcnAdapter,
} from '@swhi/system-theme-adapters';
import { Empty, ToneBadge } from '@swhi/system-ui/patterns';
import { toast as sonnerToast } from '@swhi/system-ui/sonner';
import {
  BookOpen,
  Briefcase,
  Building2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns,
  Copy,
  Download,
  Eye,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Laptop,
  LayoutGrid,
  List,
  MessageSquare,
  Pencil,
  RefreshCw,
  Search,
  Server,
  Share2,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from '@swhi/system-ui/icons';
import {
  checkFileSession,
  copyNode,
  FileApiError,
  createFolder,
  deleteNode,
  fetchLocations,
  fetchFolderShortcuts,
  updateFolderShortcut,
  type FolderShortcut,
  getFileContentUrl,
  logoutFileSession,
  patchNode,
  redeemFileLaunchTicket,
  relocateNode,
  restoreNode,
  syncExternalLocation,
  type ArchiveAction,
} from './api';
import { ArchiveDialog } from './features/file-operations/ArchiveDialog';
import { BatchRenameDialog } from './features/file-operations/BatchRenameDialog';
import { DestinationDialog, type FileDestination } from './features/file-operations/DestinationDialog';
import { FileSearchDialog } from './features/search/FileSearchDialog';
import { FileInspector } from './features/inspector/FileInspector';
import { scanInProgress, StorageLocationsDialog } from './features/mounts/StorageLocationsDialog';
import { NodesBrowser } from './features/browser/NodesBrowser';
import { FileGlyph } from './features/browser/FileGlyph';
import { useLocalLocations } from './features/local-files/useLocalLocations';
import { TransferDialog } from './features/transfers/TransferDialog';
import { useUploads } from './features/transfers/useUploads';
import { useDownloads } from './features/transfers/useDownloads';
import { readDroppedUploads } from './features/transfers/directoryUploads';
import { useFileSelection } from './features/selection/useFileSelection';
import { useDirectoryListing } from './features/navigator/useDirectoryListing';
import { personalRoot, resolveFilesRoute, smartViewLabels, useFilesNavigation, type Directory } from './features/navigator/useFilesNavigation';
import { FileSharingDialog } from './components/FileSharingDialog';
import { QuickLookModal, type PreviewTarget } from './components/QuickLookModal';
import { formatBytes, resolveFileHandler } from './file-handlers';
import {
  buildLocalMountFromFileList,
  pickLocalDirectoryNative,
  supportsNativeDirectoryPicker,
  requestLocalDirectoryPermission,
  type LocalEntry,
} from './local-fs';

const DocumentViewer = lazy(() => import('./features/preview/DocumentViewer')
  .then((module) => ({ default: module.DocumentViewer })));

type ViewMode = 'list' | 'grid' | 'split';
type Clipboard = { mode: 'copy' | 'move'; items: FileNode[] };
const fileDragType = 'application/x-swhi-files-nodes';


function SpaceGlyph({ category }: { category: StorageLocation['category'] }) {
  switch (category) {
    case 'personal':
      return <FolderOpen className="h-4 w-4 text-primary" />;
    case 'department':
      return <Building2 className="h-4 w-4 text-indigo-500" />;
    case 'project':
      return <Briefcase className="h-4 w-4 text-sky-500" />;
    case 'knowledge':
      return <BookOpen className="h-4 w-4 text-emerald-500" />;
    case 'chat':
      return <MessageSquare className="h-4 w-4 text-amber-500" />;
    case 'location':
      return <Server className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />;
  }
}

export const App: React.FC = () => {
  const [authState, setAuthState] = useState<'connecting' | 'authenticated' | 'error'>('connecting');
  const [authMessage, setAuthMessage] = useState<string>('正在与 InupediaOS 建立受控文件会话…');
  const [userSummary, setUserSummary] = useState<SdkUserSummary | null>(null);

  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [shortcuts, setShortcuts] = useState<FolderShortcut[]>([]);
  const { directory: section, visit, go, canGoBack, canGoForward } = useFilesNavigation();
  const parentId = section.kind === 'location' ? section.parentId ?? null : null;
  const focusId = section.kind !== 'local' ? section.focusId : undefined;
  const localFolderPath = section.kind === 'local' ? section.path ?? '' : '';
  const [locationError, setLocationError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'updated' | 'size' | 'relevance'>('name');
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const { ids: selectionIds, active: selectedId, select: setSelectedId, selectAll, toggle: toggleSelection } = useFileSelection();
  const [allSelectedNodes, setAllSelectedNodes] = useState<FileNode[]>([]);
  const [selectingAll, setSelectingAll] = useState(false);
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
  const [moveTarget, setMoveTarget] = useState<FileNode[]>([]);
  const [batchRename, setBatchRename] = useState<FileNode[]>([]);
  const [archiveTask, setArchiveTask] = useState<{ action: ArchiveAction; destination: FileDestination; name: string } | null>(null);
  const [conflicts, setConflicts] = useState<{ clipboard: Clipboard; destination: FileDestination } | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<FileNode[]>([]);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [thumbnailFrames, setThumbnailFrames] = useState(() => new Map<string, string>());
  const [previewMode, setPreviewMode] = useState<'quick' | 'document'>('quick');
  const [dragOver, setDragOver] = useState(false);
  const [syncingNas, setSyncingNas] = useState(false);
  const [mountsOpen, setMountsOpen] = useState(false);
  const [showDirectoryFallback, setShowDirectoryFallback] = useState(false);

  // F06 Local Computer state (client-only, zero upload!)
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);

  // Inline modals (Create Folder / Rename / Share)
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<FileNode | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [shareTarget, setShareTarget] = useState<FileNode | null>(null);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const directoryUploadRef = useRef<HTMLInputElement>(null);
  const [transfersOpen, setTransfersOpen] = useState(false);
  const [localUploadTarget, setLocalUploadTarget] = useState<File[]>([]);
  const localFallbackInputRef = useRef<HTMLInputElement>(null);
  const sdkClientRef = useRef<WorkspaceClient | null>(null);
  const routeRequest = useRef<AbortController | null>(null);

  const clearNavigationState = useCallback(() => {
    setSelectedId(null);
    setAllSelectedNodes([]);
    setSearchInput('');
    setSearchQuery('');
    setSortBy((sort) => sort === 'relevance' ? 'name' : sort);
  }, [setSelectedId]);
  const navigate = useCallback((directory: Directory) => {
    routeRequest.current?.abort();
    clearNavigationState();
    visit(directory);
    if (directory.kind !== 'local') setSelectedId(directory.focusId ?? null);
  }, [clearNavigationState, setSelectedId, visit]);
  const navigateLocal = useCallback((path = '', mountId = section.kind === 'local' ? section.mountId : undefined) =>
    navigate({ kind: 'local', path, mountId }), [navigate, section]);
  const stepNavigation = useCallback((direction: -1 | 1) => {
    routeRequest.current?.abort();
    clearNavigationState();
    go(direction);
  }, [clearNavigationState, go]);

  const showToast = useCallback((msg: string) => {
    sonnerToast(msg);
  }, []);

  const localLocations = useLocalLocations(section.kind === 'local' ? section.mountId : undefined, localFolderPath, showToast);
  const localMount = localLocations.mount;

  // Revoke previous local ObjectURL when preview closes or changes
  useEffect(() => {
    return () => {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [localObjectUrl]);

  // 1. Establish @swhi/system-sdk connection + ADR-011 Launch Ticket BFF Auth + Appearance Sync + Cmd+K forwarding
  useEffect(() => {
    const inIframe = typeof window !== 'undefined' && window.parent && window.parent !== window;

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.repeat &&
        !event.isComposing &&
        !event.altKey &&
        !event.shiftKey &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        if (sdkClientRef.current) {
          event.preventDefault();
          event.stopPropagation();
          void sdkClientRef.current.spotlight.open().catch(() => {});
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);

    const ac = new AbortController();
    let unsubTheme: (() => void) | null = null;
    let unsubRoute: (() => void) | null = null;

    const handleDeepLinkRoute = (route: string) => {
      routeRequest.current?.abort();
      const request = new AbortController();
      routeRequest.current = request;
      void resolveFilesRoute(route, request.signal).then((destination) => {
        if (destination && !ac.signal.aborted && !request.signal.aborted) navigate(destination);
      }).catch((error: unknown) => {
        if (!ac.signal.aborted && !request.signal.aborted) {
          showToast(error instanceof Error ? error.message : '无法打开文件链接');
        }
      });
    };

    const bootStandalone = async () => {
      unsubTheme = bindStandaloneTheme({ adapter: shadcnAdapter() });
      const existing = await checkFileSession();
      if (ac.signal.aborted) return;
      if (existing?.authenticated && existing.user) {
        setUserSummary({
          id: existing.user.id,
          displayName: existing.user.displayName,
          login: existing.user.login,
        });
        setAuthState('authenticated');
        handleDeepLinkRoute(window.location.pathname + window.location.search);
      } else {
        setAuthState('error');
        setAuthMessage('请通过 InupediaOS 工作空间打开「文件」以完成统一身份认证。');
      }
    };

    if (!inIframe) {
      void bootStandalone();
    } else {
      createWorkspaceClient({ timeoutMs: 10_000, signal: ac.signal })
        .then(async (client) => {
          if (ac.signal.aborted) {
            client.dispose();
            return;
          }
          sdkClientRef.current = client;
          const boot = await client.app.getBootInfo();
          unsubTheme = bindWorkspaceTheme(client, {
            adapter: shadcnAdapter(),
          });
          let pendingRoute = boot.initialRoute;
          let routeReady = false;
          const activateRoute = () => {
            routeReady = true;
            if (pendingRoute && pendingRoute !== '/') handleDeepLinkRoute(pendingRoute);
          };
          unsubRoute = client.navigation.onOpenRoute((route) => {
            if (!route) return;
            pendingRoute = route;
            if (routeReady) handleDeepLinkRoute(route);
          });

          let hostUser: SdkUserSummary | null = null;
          if (boot.capabilities.includes('session:summary')) {
            hostUser = await client.session.getUserSummary().catch(() => null);
          }

          // ADR-011 + Identity Consistency Check (fast user switch defense)
          const existing = await checkFileSession();
          if (ac.signal.aborted) return;
          const identityMatches = Boolean(
            existing?.authenticated &&
              existing.user &&
              hostUser &&
              existing.user.id === hostUser.id &&
              existing.user.login === hostUser.login
          );
          if (identityMatches && existing?.user) {
            setUserSummary({
              id: existing.user.id,
              displayName: existing.user.displayName,
              login: existing.user.login,
            });
            setAuthState('authenticated');
            activateRoute();
            return;
          }

          if (existing?.authenticated) {
            await logoutFileSession();
            if (ac.signal.aborted) return;
          }

          const issued = await client.session.getLaunchTicket();
          if (ac.signal.aborted) return;
          const redeemed = await redeemFileLaunchTicket(issued.ticket);
          if (ac.signal.aborted) return;
          if (redeemed?.authenticated && redeemed.user) {
            setUserSummary({
              id: redeemed.user.id,
              displayName: redeemed.user.displayName,
              login: redeemed.user.login,
            });
            setAuthState('authenticated');
            activateRoute();
          } else {
            setAuthState('error');
            setAuthMessage('文件服务统一认证兑换失败，请刷新或重新打开应用。');
          }
        })
        .catch(() => {
          if (!ac.signal.aborted) {
            setAuthState('error');
            setAuthMessage('无法与桌面宿主建立受控 SDK 连接。');
          }
        });
    }

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      ac.abort();
      routeRequest.current?.abort();
      unsubTheme?.();
      unsubRoute?.();
      sdkClientRef.current?.dispose();
      sdkClientRef.current = null;
    };
  }, [navigate, showToast]);

  // Load authorized storage locations once authenticated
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
    if (authState === 'authenticated') {
      void refreshLocations();
    }
  }, [authState, refreshLocations]);

  const directoryQuery = authState !== 'authenticated' || section.kind === 'local'
    ? null
    : {
        view: section.kind === 'smart' ? section.view : 'browse' as const,
        locationId: section.kind === 'location' ? section.locationId : undefined,
        parentId,
        focusId,
        search: searchQuery,
        ...(section.kind === 'smart' && section.view === 'search' ? section.filters : {}),
        sort: sortBy,
        pageSize: 80,
      };
  const { listing, loading, error: directoryError, refresh: refreshNodes, loadPrevious, loadNext, collectAll } =
    useDirectoryListing(directoryQuery);
  const nodes = listing?.items ?? [];
  const breadcrumbs = listing?.breadcrumbs ?? [];
  const total = listing?.total ?? 0;
  const errorMsg = directoryError ?? locationError;

  // Debounce search input cleanly
  useEffect(() => {
    const t = window.setTimeout(() => setSearchQuery(searchInput), 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const currentLocation = useMemo(
    () =>
      section.kind === 'location'
        ? locations.find((l) => l.id === section.locationId) ?? null
        : null,
    [locations, section]
  );

  // Sync dynamic Window Title & System Spotlight commands
  useEffect(() => {
    const client = sdkClientRef.current;
    if (!client || authState !== 'authenticated') return;

    const titlePrefix =
      section.kind === 'local'
        ? localMount
          ? `本地电脑 · ${localMount.rootName}`
          : '本地电脑'
        : section.kind === 'smart'
          ? section.label
          : currentLocation?.name ?? '文件';
    void client.window.setTitle(`${titlePrefix} · 文件资源`).catch(() => {});

    const cmds: SpotlightCommandItem[] = [
      { id: 'files-personal', title: '我的文件', subtitle: '个人私有托管空间', group: '文件空间', keywords: ['文件', 'personal', '我的文件'], route: '/location/space.personal' },
      { id: 'files-project', title: '项目空间', subtitle: '工程项目关联文件', group: '文件空间', keywords: ['项目', 'project', '工程'], route: '/location/space.project' },
      { id: 'files-nas', title: '企业 NAS（只读挂载）', subtitle: '公司共享资料与设计档案', group: '存储位置', keywords: ['nas', '共享盘', '设计资料'], route: '/location/loc.nas.enterprise' },
      { id: 'files-local', title: '本地电脑目录', subtitle: '授权浏览本地文件（原件不上传）', group: '存储位置', keywords: ['本地', 'local', '电脑'], route: '/local' },
      { id: 'files-favorites', title: '收藏的文件', subtitle: '跨空间快捷收藏夹', group: '常用位置', keywords: ['收藏', 'star', 'favorites'], route: '/view/favorites' },
      { id: 'files-shared', title: '与我共享', subtitle: '同事共享的文件资源', group: '常用位置', keywords: ['共享', 'shared'], route: '/view/shared' },
      { id: 'files-trash', title: '回收站', subtitle: '恢复或清理已删除文件', group: '常用位置', keywords: ['回收站', 'trash'], route: '/view/trash' },
    ];
    void client.spotlight.setCommands(cmds).catch(() => {});
  }, [authState, section, currentLocation, localMount]);

  const canWriteHere = section.kind === 'location' && Boolean(listing?.canCreate);

  const localVisibleEntries = useMemo(() => {
    const text = searchQuery.trim().toLowerCase();
    return (localLocations.listing?.entries ?? [])
      .filter((entry) => !text || entry.name.toLowerCase().includes(text))
      .sort((a, b) => a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'folder' ? -1 : 1);
  }, [localLocations.listing, searchQuery]);

  const openRemotePreview = useCallback(
    (node: FileNode, mode: 'quick' | 'document' = 'quick') => {
      if (!node.capabilities.includes('open')) {
        showToast('此项目当前无法打开。');
        return;
      }
      if (node.kind === 'folder') {
        navigate({ kind: 'location', locationId: node.locationId, parentId: node.id });
        return;
      }
      setLocalObjectUrl(null);
      setPreviewMode(mode);
      const locName = locations.find((l) => l.id === node.locationId)?.name ?? node.locationId;
      const renderer = resolveFileHandler(node.extension, node.mimeType)?.renderer;
      const previews = `/api/v1/files/${encodeURIComponent(node.id)}/preview`;
      setPreviewTarget({
        id: node.id,
        name: node.name,
        extension: node.extension,
        mimeType: node.mimeType,
        sizeBytes: node.sizeBytes,
        sourceLabel: node.readOnly ? `${locName} · 只读` : locName,
        readOnly: !node.capabilities.includes('rename'),
        contentUrl: getFileContentUrl(node.id, false),
        allowDownload: node.capabilities.includes('download'),
        officePreviewUrl: renderer === 'office' || renderer === 'worksheet' ? `${previews}/office` : undefined,
        worksheetPreviewUrl: renderer === 'worksheet' ? `${previews}/worksheet` : undefined,
        drawingPreviewUrl: renderer === 'cad' && node.extension === 'dwg' ? `${previews}/drawing` : undefined,
        thumbnailKey: renderer === 'cad' || renderer === 'bim' ? `${node.id}:${node.etag ?? node.updatedAt}` : undefined,
        resourceRefJson: JSON.stringify(node.resourceRef, null, 2),
        sha256: node.sha256,
      });
    },
    [locations, navigate, showToast]
  );

  const openLocalPreview = useCallback(
    (entry: LocalEntry, mode: 'quick' | 'document' = 'quick') => {
      if (entry.kind === 'folder') {
        navigateLocal(entry.relativePath);
        return;
      }
      if (!entry.file) return;
      const url = URL.createObjectURL(entry.file);
      setLocalObjectUrl(url);
      setPreviewMode(mode);
      setPreviewTarget({
        id: entry.id,
        name: entry.name,
        extension: entry.extension,
        mimeType: entry.mimeType,
        sizeBytes: entry.sizeBytes,
        sourceLabel: '本地电脑 · 原件未上传',
        readOnly: true,
        contentUrl: url,
        isLocalFile: true,
        localFile: entry.file,
      });
    },
    [navigateLocal]
  );

  const transferOwner = authState === 'authenticated' ? userSummary?.id ?? null : null;
  useEffect(() => setThumbnailFrames(new Map()), [transferOwner]);
  const thumbnailKey = previewTarget?.thumbnailKey;
  const rememberPreviewFrame = useCallback((image: string) => {
    if (!thumbnailKey || !transferOwner) return;
    setThumbnailFrames((previous) => {
      const frames = new Map(previous);
      frames.delete(thumbnailKey);
      frames.set(thumbnailKey, image);
      if (frames.size > 64) frames.delete(frames.keys().next().value!);
      return frames;
    });
  }, [thumbnailKey, transferOwner]);
  const uploads = useUploads(transferOwner, () => {
    void Promise.all([refreshNodes(), refreshLocations()]);
  });
  const downloads = useDownloads(transferOwner);
  const activeTransfers = uploads.tasks.filter((task) => task.status === 'queued' || task.status === 'uploading').length +
    downloads.tasks.filter((task) => ['queued', 'waiting', 'downloading'].includes(task.status)).length;
  const handleUploadFiles = (files: FileList | File[], directory = false) => {
    if (!canWriteHere || section.kind !== 'location') {
      showToast('请选择可写目录后上传。');
      return;
    }
    if (!files.length) return;
    uploads.enqueue(files, { locationId: section.locationId, parentId }, directory);
    showToast(`已加入上传队列，共 ${files.length} 个文件`);
  };

  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim() || section.kind !== 'location') return;
    try {
      await createFolder({
        locationId: section.locationId,
        parentId,
        name: newFolderName.trim(),
      });
      setFolderDialogOpen(false);
      setNewFolderName('');
      showToast('文件夹已创建');
      await Promise.all([refreshNodes(), refreshLocations()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '新建文件夹失败');
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    try {
      await patchNode(renameTarget.id, { name: renameValue.trim() });
      setRenameTarget(null);
      setRenameValue('');
      showToast('重命名成功');
      await refreshNodes();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '重命名失败');
    }
  };

  const handleToggleFavorite = async (node: FileNode) => {
    try {
      await patchNode(node.id, { isFavorite: !node.isFavorite });
      showToast(node.isFavorite ? '已取消收藏' : '已加入收藏');
      await refreshNodes();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleRestore = async (node: FileNode) => {
    try {
      await restoreNode(node.id);
      showToast(`已恢复「${node.name}」`);
      await Promise.all([refreshNodes(), refreshLocations()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '恢复失败');
    }
  };

  const mountWorkPending = locations.some(scanInProgress);
  useEffect(() => {
    if (!mountWorkPending) return;
    const timer = window.setInterval(() => void refreshLocations(), 1200);
    return () => window.clearInterval(timer);
  }, [mountWorkPending, refreshLocations]);
  const locationScanPhase = currentLocation?.scan?.phase;
  const locationIndexTime = currentLocation?.lastIndexedAt;
  useEffect(() => {
    if (locationScanPhase === 'complete' && locationIndexTime) void refreshNodes();
  }, [locationScanPhase, locationIndexTime, refreshNodes]);

  const handleSyncNas = async (locationId: string) => {
    setSyncingNas(true);
    try {
      await syncExternalLocation(locationId);
      showToast('已加入挂载扫描队列');
      await refreshLocations();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'NAS 同步失败');
    } finally {
      setSyncingNas(false);
    }
  };

  const handleConnectLocalDirectory = async () => {
    if (supportsNativeDirectoryPicker()) {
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

  const selectedSet = new Set(selectionIds);
  const selectedNodes = [...new Map([...allSelectedNodes, ...nodes].map((node) => [node.id, node])).values()]
    .filter((node) => selectedSet.has(node.id));
  const selectCurrentDirectory = async () => {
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
  };
  const currentDestination = section.kind === 'location' ? { locationId: section.locationId, parentId } : null;
  const selectionFor = (node: FileNode) => selectionIds.includes(node.id) ? selectedNodes : [node];

  const rememberFiles = (items: FileNode[], mode: Clipboard['mode']) => {
    const transferable = items.filter((node) => node.capabilities.includes(mode));
    if (!transferable.length) return;
    setClipboard({ mode, items: transferable });
    showToast(mode === 'copy' ? `已复制 ${transferable.length} 项` : `已剪切 ${transferable.length} 项`);
  };

  const transferFiles = async (
    source: Clipboard, destination: FileDestination, policy: 'fail' | 'keepBoth' = 'fail'
  ) => {
    const duplicate: FileNode[] = [];
    const failed: string[] = [];
    const moved = new Set<string>();
    let completed = 0;
    for (const node of source.items) {
      try {
        if (source.mode === 'copy') {
          await copyNode(node.id, destination, policy);
        } else if (node.locationId === destination.locationId) {
          await patchNode(node.id, { parentId: destination.parentId, conflict: policy });
          moved.add(node.id);
        } else if (node.capabilities.includes('relocate')) {
          await relocateNode(node.id, destination, policy);
          moved.add(node.id);
        } else {
          failed.push(`${node.name}（缺少跨空间移动权限）`);
          continue;
        }
        completed += 1;
      } catch (err) {
        if (err instanceof FileApiError && err.code === 'DUPLICATE_NAME' && policy === 'fail') {
          duplicate.push(node);
        } else {
          failed.push(node.name);
        }
      }
    }
    if (moved.size) {
      setClipboard((previous) => {
        if (previous?.mode !== 'move') return previous;
        const items = previous.items.filter((item) => !moved.has(item.id));
        return items.length ? { ...previous, items } : null;
      });
    }
    if (duplicate.length) setConflicts({ clipboard: { ...source, items: duplicate }, destination });
    if (completed || failed.length) {
      showToast(`已${source.mode === 'move' ? '移动' : '复制'} ${completed} 项${failed.length ? `，失败 ${failed.length} 项：${failed[0]}` : ''}`);
    }
    if (completed) await Promise.all([refreshNodes(), refreshLocations()]);
  };

  const downloadFiles = (items: FileNode[]) => {
    const eligible = items.filter((node) => node.capabilities.includes('download') || node.kind === 'folder' && node.capabilities.includes('open'));
    if (!eligible.length) return;
    if (eligible.length > 100) {
      showToast('每个下载归档可选择最多 100 个文件或文件夹。');
      return;
    }
    const [file] = eligible;
    if (eligible.length === 1 && file?.kind === 'file') {
      downloads.enqueue({ kind: 'file', id: file.id }, file.name);
    } else {
      downloads.enqueue({ kind: 'archive', ids: eligible.map((node) => node.id) }, 'SWHI-Files.zip');
    }
    showToast('已加入下载队列');
  };

  const downloadPreview = () => {
    if (!previewTarget?.allowDownload) return;
    downloads.enqueue({ kind: 'file', id: previewTarget.id }, previewTarget.name);
    showToast('已加入下载队列');
  };

  const compressFiles = (items: FileNode[]) => {
    if (!canWriteHere || !currentDestination || !items.length) return;
    if (items.length > 100) { showToast('每个 ZIP 最多可以选择 100 个文件或文件夹。'); return; }
    const name = items.length === 1 ? items[0]!.name.slice(0, 196) + '.zip' : '文件归档.zip';
    setArchiveTask({ action: { kind: 'compress', ids: items.map((item) => item.id) }, destination: currentDestination, name });
  };

  const extractFile = (node: FileNode) => {
    if (!canWriteHere || !currentDestination) return;
    setArchiveTask({
      action: { kind: 'extract', id: node.id }, destination: currentDestination,
      name: node.name.replace(/\.zip$/i, '').trim() || '解压文件',
    });
  };

  const removeFiles = async (items: FileNode[], permanent: boolean) => {
    const action = permanent ? 'purge' : 'trash';
    const eligible = items.filter((node) => node.capabilities.includes(action));
    let removed = 0;
    for (const node of eligible) {
      try {
        await deleteNode(node.id, permanent);
        removed += 1;
      } catch (err) {
        showToast(`${node.name}：${err instanceof Error ? err.message : '删除失败'}`);
      }
    }
    if (removed) {
      showToast(`${permanent ? '已彻底删除' : '已移至回收站'} ${removed} 项`);
      setSelectedId(null);
      await Promise.all([refreshNodes(), refreshLocations()]);
    }
  };

  const rowSelection = (node: FileNode, event: React.MouseEvent) => {
    toggleSelection(node.id, nodes.map((item) => item.id), event.shiftKey, event.metaKey || event.ctrlKey);
  };

  const dragStart = (node: FileNode, event: React.DragEvent) => {
    const dragged = selectionFor(node).filter((item) => item.capabilities.includes('move'));
    if (!dragged.length) {
      event.preventDefault();
      return;
    }
    if (!selectionIds.includes(node.id)) setSelectedId(node.id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(fileDragType, JSON.stringify(dragged.map((item) => item.id)));
  };

  const dropOnFolder = (target: FileNode, event: React.DragEvent) => {
    if (!target.capabilities.includes('createChild') || !event.dataTransfer.types.includes(fileDragType)) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      const ids = JSON.parse(event.dataTransfer.getData(fileDragType)) as unknown;
      if (!Array.isArray(ids)) return;
      const dragged = nodes.filter((node) => ids.includes(node.id) && node.capabilities.includes('move'));
      if (dragged.length) {
        void transferFiles({ mode: 'move', items: dragged }, { locationId: target.locationId, parentId: target.id });
      }
    } catch {
      // The browser may supply unrelated drag data.
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (previewTarget || folderDialogOpen || renameTarget || shareTarget || moveTarget.length || batchRename.length ||
          conflicts || purgeTarget.length || transfersOpen || mountsOpen || searchDialogOpen || localUploadTarget.length || event.isComposing) return;
      if ((event.target as HTMLElement | null)?.closest('input, textarea, select, button, [contenteditable="true"]')) return;
      if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        const back = event.key === 'ArrowLeft';
        if (back ? canGoBack : canGoForward) {
          event.preventDefault();
          stepNavigation(back ? -1 : 1);
        }
        return;
      }
      if (event.metaKey || event.ctrlKey) {
        const key = event.key.toLowerCase();
        if (key === 'a') {
          event.preventDefault();
          void selectCurrentDirectory();
        } else if (key === 'c' || key === 'x') {
          if (selectedNodes.length) {
            event.preventDefault();
            rememberFiles(selectedNodes, key === 'c' ? 'copy' : 'move');
          }
        } else if (key === 'v' && clipboard && currentDestination && canWriteHere) {
          event.preventDefault();
          void transferFiles(clipboard, currentDestination);
        }
        return;
      }

      const local = section.kind === 'local';
      const shown = local ? localVisibleEntries : nodes;
      const index = shown.findIndex((item) => item.id === selectedId);
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && shown.length) {
        event.preventDefault();
        const next = shown[Math.min(shown.length - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)))]!;
        toggleSelection(next.id, shown.map((item) => item.id), event.shiftKey, false);
      } else if ((event.key === ' ' || event.key === 'Enter') && index >= 0) {
        const item = shown[index]!;
        if (event.key === ' ' && item.kind === 'folder') return;
        event.preventDefault();
        const mode = event.key === 'Enter' ? 'document' : 'quick';
        if (local) openLocalPreview(item as LocalEntry, mode);
        else openRemotePreview(item as FileNode, mode);
      } else if (event.key === 'Delete' && selectedNodes.length) {
        event.preventDefault();
        void removeFiles(selectedNodes, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const enterpriseSpaces = locations.filter((l) => l.category !== 'location');
  const externalLocations = locations.filter((l) => l.category === 'location');
  const selectedNode = useMemo(
    () => (section.kind === 'local' ? null : nodes.find((n) => n.id === selectedId) ?? null),
    [nodes, selectedId, section.kind]
  );

  if (authState === 'connecting') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-canvas text-foreground">
        <RefreshCw className="h-5 w-5 animate-spin text-primary" />
        <p className="text-xs text-muted-foreground">{authMessage}</p>
      </div>
    );
  }

  if (authState === 'error') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-canvas p-6 text-center text-foreground">
        <HardDrive className="h-8 w-8 text-danger" />
        <h1 className="text-sm font-semibold">无法连接企业文件服务</h1>
        <p className="max-w-md text-xs text-muted-foreground">{authMessage}</p>
      </div>
    );
  }

  const renderNodeContextMenu = (node: FileNode) => (
    <ContextMenuContent className="w-52">
      {node.capabilities.includes('preview') && (
        <ContextMenuItem onSelect={() => openRemotePreview(node)} className="gap-2">
          <Eye className="size-4" />
          快速预览
          <ContextMenuShortcut>Space</ContextMenuShortcut>
        </ContextMenuItem>
      )}
      {node.capabilities.includes('favorite') && <ContextMenuItem onSelect={() => void handleToggleFavorite(node)} className="gap-2">
        <Star className={cn('size-4', node.isFavorite && 'fill-amber-400 text-amber-400')} />
        {node.isFavorite ? '取消收藏' : '加入收藏'}
      </ContextMenuItem>}
      {node.kind === 'folder' && node.capabilities.includes('open') && (
        <ContextMenuItem onSelect={() => {
          const enabled = !shortcuts.some((item) => item.id === node.id);
          void updateFolderShortcut(node.id, enabled).then(refreshLocations)
            .catch((error: unknown) => showToast(error instanceof Error ? error.message : '无法更新快捷方式'));
        }}>
          {shortcuts.some((item) => item.id === node.id) ? '移除文件夹快捷方式' : '添加文件夹快捷方式'}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      {node.capabilities.includes('copy') && (
        <ContextMenuItem onSelect={() => rememberFiles(selectionFor(node), 'copy')}>复制<ContextMenuShortcut>Ctrl/Cmd+C</ContextMenuShortcut></ContextMenuItem>
      )}
      {node.capabilities.includes('move') && (
        <>
          <ContextMenuItem onSelect={() => rememberFiles(selectionFor(node), 'move')}>剪切<ContextMenuShortcut>Ctrl/Cmd+X</ContextMenuShortcut></ContextMenuItem>
          <ContextMenuItem onSelect={() => setMoveTarget(selectionFor(node).filter((item) => item.capabilities.includes('move')))}>移动到…</ContextMenuItem>
        </>
      )}
      {clipboard && node.capabilities.includes('createChild') && (
        <ContextMenuItem onSelect={() => void transferFiles(clipboard, { locationId: node.locationId, parentId: node.id })}>粘贴到此目录</ContextMenuItem>
      )}
      {node.capabilities.includes('copy') && currentDestination && canWriteHere && (
        <ContextMenuItem onSelect={() => void transferFiles({ mode: 'copy', items: selectionFor(node) }, currentDestination, 'keepBoth')}>创建副本</ContextMenuItem>
      )}
      <ContextMenuItem
        className="gap-2"
        onSelect={() => {
          void navigator.clipboard
            ?.writeText(JSON.stringify(node.resourceRef, null, 2))
            .then(() => showToast('已复制标准 ResourceRef'))
            .catch(() => {});
        }}
      >
        <Copy className="size-4" />
        复制资源引用
      </ContextMenuItem>
      {node.capabilities.includes('share') && (
        <ContextMenuItem className="gap-2" onSelect={() => setShareTarget(node)}>
          <Share2 className="size-4" />
          管理共享…
        </ContextMenuItem>
      )}
      {(node.capabilities.includes('download') || node.kind === 'folder' && node.capabilities.includes('open')) && (
        <ContextMenuItem className="gap-2" onSelect={() => downloadFiles(selectionFor(node))}>
          <Download className="size-4" />
          下载到本地
        </ContextMenuItem>
      )}
      {node.capabilities.includes('open') && currentDestination && canWriteHere && (
        <>
          <ContextMenuItem onSelect={() => compressFiles(selectionFor(node))}>压缩为 ZIP…</ContextMenuItem>
          {node.kind === 'file' && node.extension === 'zip' &&
            <ContextMenuItem onSelect={() => extractFile(node)}>解压 ZIP…</ContextMenuItem>}
        </>
      )}
      {(node.capabilities.includes('rename') || node.capabilities.includes('trash')) && (
        <>
          <ContextMenuSeparator />
          {node.capabilities.includes('rename') && <ContextMenuItem
            className="gap-2"
            onSelect={() => {
              setRenameTarget(node);
              setRenameValue(node.name);
            }}
          >
            <Pencil className="size-4" />
            重命名…
          </ContextMenuItem>}
          {node.capabilities.includes('trash') && <ContextMenuItem
            onSelect={() => void removeFiles(selectionFor(node), false)}
            className="gap-2 text-danger focus:bg-danger-soft focus:text-danger"
          >
            <Trash2 className="size-4" />
            移至回收站
          </ContextMenuItem>}
        </>
      )}
    </ContextMenuContent>
  );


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

  const breadcrumbNode = (
    <Breadcrumb aria-label="目录面包屑" className="min-w-0">
      <BreadcrumbList className="min-w-0 flex-nowrap items-center gap-1.5 text-supporting sm:gap-1.5">
        <BreadcrumbItem className="hidden sm:inline-flex">
          <BreadcrumbLink asChild className="text-muted-foreground">
            <button
              type="button"
              onClick={() => {
                navigate(personalRoot);
              }}
              className="cursor-pointer transition-colors hover:text-foreground"
            >
              文件空间
            </button>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
          <ChevronRight size={13} />
        </BreadcrumbSeparator>
        {section.kind === 'local' ? (
          <>
            <BreadcrumbItem className="min-w-0">
              {localFolderPath ? (
                <BreadcrumbLink asChild className="text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => navigateLocal()}
                    className="cursor-pointer truncate transition-colors hover:text-foreground"
                  >
                    本地电脑{localMount ? ` · ${localMount.rootName}` : ''}
                  </button>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage className="truncate font-medium text-foreground">
                  本地电脑{localMount ? ` · ${localMount.rootName}` : ''}
                </BreadcrumbPage>
              )}
            </BreadcrumbItem>
            {localFolderPath
              .split('/')
              .filter(Boolean)
              .map((seg, idx, arr) => {
                const targetPath = arr.slice(0, idx + 1).join('/');
                const isLast = idx === arr.length - 1;
                return (
                  <React.Fragment key={targetPath}>
                    <BreadcrumbSeparator className="text-muted-foreground/50">
                      <ChevronRight size={13} />
                    </BreadcrumbSeparator>
                    <BreadcrumbItem className="min-w-0">
                      {isLast ? (
                        <BreadcrumbPage className="truncate font-medium text-foreground">
                          {seg}
                        </BreadcrumbPage>
                      ) : (
                        <BreadcrumbLink asChild className="text-muted-foreground">
                          <button
                            type="button"
                            onClick={() => navigateLocal(targetPath)}
                            className="cursor-pointer truncate transition-colors hover:text-foreground"
                          >
                            {seg}
                          </button>
                        </BreadcrumbLink>
                      )}
                    </BreadcrumbItem>
                  </React.Fragment>
                );
              })}
          </>
        ) : (
          breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb.id ?? 'root'}-${idx}`}>
                {idx > 0 && (
                  <BreadcrumbSeparator className="text-muted-foreground/50">
                    <ChevronRight size={13} />
                  </BreadcrumbSeparator>
                )}
                <BreadcrumbItem className="min-w-0">
                  {isLast ? (
                    <BreadcrumbPage className="truncate font-medium text-foreground">
                      {crumb.name}
                    </BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild className="text-muted-foreground">
                      <button
                        type="button"
                        onClick={() => {
                          if (section.kind === 'location') {
                            if (section.kind === 'location') navigate({ kind: 'location', locationId: section.locationId, parentId: crumb.id });
                          }
                        }}
                        className="cursor-pointer truncate transition-colors hover:text-foreground"
                      >
                        {crumb.name}
                      </button>
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </React.Fragment>
            );
          })
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );

  return (
    <>
      {/* Hidden file inputs */}
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void handleUploadFiles(e.target.files);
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
              showToast(`已载入本地目录视图：${mounted.rootName}（原件仅在本地浏览，未上传服务器）`);
            }
            e.target.value = '';
          }
        }}
      />

      <AppShell
        testId="files-app-root"
        appTitle="文件资源"
        appSubtitle="统一资源与存储"
        appIcon={<FolderOpen size={18} strokeWidth={2} aria-hidden="true" />}
        storageKey="swhi-files-sidebar-collapsed"
        onBrandClick={() => {
          navigate(personalRoot);
        }}
        user={
          userSummary
            ? {
                displayName: userSummary.displayName,
                login: userSummary.login,
              }
            : null
        }
        breadcrumb={
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 items-center gap-1">
              <Button type="button" variant="ghost" size="icon-sm" aria-label="后退" disabled={!canGoBack} onClick={() => stepNavigation(-1)}>
                <ChevronLeft className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="前进" disabled={!canGoForward} onClick={() => stepNavigation(1)}>
                <ChevronRight className="size-4" />
              </Button>
            </div>
            {breadcrumbNode}
          </div>
        }
        authBadge={{
          label: 'SWHI 统一认证',
          tone: 'success',
          testId: 'files-auth-badge',
        }}
        onDragOver={(e) => {
          if (!canWriteHere || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!canWriteHere || section.kind !== 'location' || !e.dataTransfer.types.includes('Files')) return;
          const destination = { locationId: section.locationId, parentId };
          void readDroppedUploads(e.dataTransfer).then((sources) => {
            if (!sources.length) return;
            uploads.enqueueSources(sources, destination);
            showToast(`已加入上传队列，共 ${sources.length} 项`);
          }).catch((error: unknown) => showToast(error instanceof Error ? error.message : '无法读取拖入的文件夹'));
        }}
        renderNavigation={(collapsed, closeMobile) => (
          <>
            <AppShellNavGroup label="常用位置" collapsed={collapsed} first>
              {(
                [
                  { view: 'recent', label: '最近使用', Icon: Clock },
                  { view: 'favorites', label: '收藏', Icon: Star },
                  { view: 'shared', label: '与我共享', Icon: Users },
                  { view: 'trash', label: '回收站', Icon: Trash2 },
                ] as const
              ).map(({ view, label, Icon }) => (
                <AppShellNavItem
                  key={view}
                  testId={`sidebar-smart-${view}`}
                  active={section.kind === 'smart' && section.view === view}
                  collapsed={collapsed}
                  indicatorGroup={`files-nav-${closeMobile ? 'mobile' : 'desktop'}`}
                  icon={<Icon size={16} aria-hidden="true" />}
                  label={label}
                  onClick={() => {
                    navigate({ kind: 'smart', view, label: smartViewLabels[view] });
                    closeMobile?.();
                  }}
                />
              ))}
            </AppShellNavGroup>

            {shortcuts.length > 0 && (
              <AppShellNavGroup label="文件夹快捷方式" collapsed={collapsed}>
                {shortcuts.map((shortcut) => (
                  <AppShellNavItem key={shortcut.id} testId={`sidebar-shortcut-${shortcut.id}`}
                    active={parentId === shortcut.id} collapsed={collapsed}
                    indicatorGroup={`files-nav-${closeMobile ? 'mobile' : 'desktop'}`}
                    icon={<FolderOpen className="size-4" />} label={shortcut.name}
                    onClick={() => {
                      navigate({ kind: 'location', locationId: shortcut.locationId, parentId: shortcut.id });
                      closeMobile?.();
                    }} />
                ))}
              </AppShellNavGroup>
            )}

            <AppShellNavGroup label="企业空间" collapsed={collapsed}>
              {enterpriseSpaces.map((loc) => (
                <AppShellNavItem
                  key={loc.id}
                  testId={`sidebar-loc-${loc.id}`}
                  active={section.kind === 'location' && section.locationId === loc.id}
                  collapsed={collapsed}
                  indicatorGroup={`files-nav-${closeMobile ? 'mobile' : 'desktop'}`}
                  icon={<SpaceGlyph category={loc.category} />}
                  label={loc.name}
                  count={loc.itemCount}
                  onClick={() => {
                    navigate({ kind: 'location', locationId: loc.id });
                    closeMobile?.();
                  }}
                />
              ))}
            </AppShellNavGroup>

            <AppShellNavGroup label="存储位置" collapsed={collapsed}>
              {externalLocations.map((loc) => (
                <AppShellNavItem
                  key={loc.id}
                  testId={`sidebar-loc-${loc.id}`}
                  active={section.kind === 'location' && section.locationId === loc.id}
                  collapsed={collapsed}
                  indicatorGroup={`files-nav-${closeMobile ? 'mobile' : 'desktop'}`}
                  icon={<SpaceGlyph category={loc.category} />}
                  label={loc.name}
                  badge={<ToneBadge tone="neutral">只读</ToneBadge>}
                  onClick={() => {
                    navigate({ kind: 'location', locationId: loc.id });
                    closeMobile?.();
                  }}
                />
              ))}

              <AppShellNavItem
                testId="sidebar-local-computer"
                active={section.kind === 'local'}
                collapsed={collapsed}
                indicatorGroup={`files-nav-${closeMobile ? 'mobile' : 'desktop'}`}
                icon={<Laptop size={16} className="text-muted-foreground" aria-hidden="true" />}
                label="本地电脑"
                badge={
                  localMount ? (
                    <span className="size-2 rounded-full bg-success" title="已授权目录" />
                  ) : undefined
                }
                onClick={() => {
                  navigate({ kind: 'local' });
                  closeMobile?.();
                }}
              />
            </AppShellNavGroup>
          </>
        )}
      >
        {/* S01-identical Page Stage (p-5 lg:p-7 + PageHeader + surface-frame) */}
        <div className="flex flex-1 flex-col gap-5 p-5 lg:p-7">
          {/* Canonical S01 PageHeader */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-page-title font-semibold tracking-tight text-foreground">
                {currentPageTitle}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <ToneBadge tone="brand" className="tabular h-7 px-2.5">
                {currentCount} 个项目
              </ToneBadge>

              {section.kind === 'location' && currentLocation?.mode === 'external_ro' && (
                <Button
                  type="button"
                  variant="outline"
                  data-testid="nas-sync-button"
                  disabled={syncingNas || scanInProgress(currentLocation)}
                  onClick={() => void handleSyncNas(currentLocation.id)}
                >
                  <RefreshCw className={cn('size-4', syncingNas && 'animate-spin')} />
                  {scanInProgress(currentLocation) ? '正在索引' : '同步 NAS'}
                </Button>
              )}

              {canWriteHere && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="btn-new-folder"
                    onClick={() => setFolderDialogOpen(true)}
                  >
                    <FolderPlus className="size-4" />
                    新建文件夹
                  </Button>
                  <Button
                    type="button"
                    variant="default"
                    data-testid="btn-upload-file"
                    onClick={() => uploadInputRef.current?.click()}
                  >
                    <Upload className="size-4" />
                    上传文件
                  </Button>
                  <Button type="button" variant="outline" title="拖入文件夹可保留空目录" onClick={() => directoryUploadRef.current?.click()}>
                    上传文件夹
                  </Button>
                </>
              )}

              <Button type="button" variant="outline" onClick={() => setSearchDialogOpen(true)}>高级搜索</Button>
              <Button type="button" variant="outline" onClick={() => setMountsOpen(true)}>存储位置</Button>
              <Button type="button" variant="outline" onClick={() => setTransfersOpen(true)}>
                文件传输{activeTransfers > 0 ? ` · ${activeTransfers}` : ''}
              </Button>
            </div>
          </div>

          {dragOver && (
            <div className="flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-accent/65 py-6 text-control font-medium text-accent-foreground">
              松开鼠标即可将文件流式上传到当前目录
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-control text-danger">
              {errorMsg}
            </div>
          )}

          {/* Canonical S01 Surface Frame */}
          <div className="surface-frame flex flex-1 flex-col overflow-hidden">
            <div role="group" aria-label="文件操作" className="flex h-12 shrink-0 items-center gap-2 overflow-x-auto border-b border-border/80 px-4">
              {section.kind === 'local' && localVisibleEntries.some((entry) => selectionIds.includes(entry.id) && entry.file) && (
                <Button type="button" variant="outline" onClick={() => setLocalUploadTarget(
                  localVisibleEntries.flatMap((entry) => selectionIds.includes(entry.id) && entry.file ? [entry.file] : [])
                )}>上传所选本地文件…</Button>
              )}
              {clipboard && currentDestination && canWriteHere && (
                <Button type="button" variant="outline" onClick={() => void transferFiles(clipboard, currentDestination)}>
                  粘贴 {clipboard.items.length} 项
                </Button>
              )}
              {section.kind !== 'local' && nodes.length > 0 && (
                <Button type="button" variant="outline" disabled={selectingAll} onClick={() => void selectCurrentDirectory()}>{selectingAll ? '正在选择…' : '全选'}</Button>
              )}
              {selectedNodes.filter((node) => node.capabilities.includes('rename')).length > 1 && (
                <Button type="button" variant="outline" onClick={() => setBatchRename(selectedNodes.filter((node) => node.capabilities.includes('rename')))}>
                  批量重命名…
                </Button>
              )}
              {selectedNodes.length > 1 && (
                <Button type="button" variant="outline" onClick={() => downloadFiles(selectedNodes)}>下载所选项目</Button>
              )}
              {selectedNodes.length > 1 && canWriteHere && currentDestination && (
                <Button type="button" variant="outline" onClick={() => compressFiles(selectedNodes)}>压缩为 ZIP…</Button>
              )}
              {selectedNodes.length > 1 && selectedNodes.some((node) => node.capabilities.includes('trash')) && (
                <Button type="button" variant="outline" onClick={() => void removeFiles(selectedNodes, false)}>移至回收站</Button>
              )}
              {selectedNodes.length > 1 && selectedNodes.some((node) => node.capabilities.includes('purge')) && (
                <Button type="button" variant="outline" onClick={() => setPurgeTarget(selectedNodes.filter((node) => node.capabilities.includes('purge')))}>彻底删除…</Button>
              )}

              {selectedNode?.capabilities.includes('preview') && (
                <Button
                  type="button"
                  variant="secondary"
                  data-testid="btn-quicklook"
                  onClick={() => openRemotePreview(selectedNode)}
                  className="bg-accent text-accent-foreground hover:bg-accent/80"
                >
                  <Eye className="size-4" />
                  快速预览
                </Button>
              )}
            </div>
            {/* S01 Workspace Toolbar (40px InputGroup + 40px AnimateUI Select + Tabs with labels) */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border/80 px-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <InputGroup className="max-w-72 flex-1">
                  <InputGroupAddon>
                    <Search size={15} className="text-muted-foreground" aria-hidden="true" />
                  </InputGroupAddon>
                  <InputGroupInput
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="搜索文件名…"
                    aria-label="搜索文件名"
                  />
                  {searchInput && (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        size="icon-xs"
                        aria-label="清除搜索"
                        onClick={() => setSearchInput('')}
                      >
                        <X size={14} />
                      </InputGroupButton>
                    </InputGroupAddon>
                  )}
                </InputGroup>

                {section.kind !== 'local' && (
                  <Select
                    value={sortBy}
                    onValueChange={(val) => setSortBy(val as 'name' | 'updated' | 'size' | 'relevance')}
                  >
                    <SelectTrigger
                      aria-label="排序方式"
                      data-testid="files-sort-select"
                      className="w-[144px] shrink-0"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="start">
                      {section.kind === 'smart' && section.view === 'search' && <SelectItem value="relevance">相关性</SelectItem>}
                      <SelectItem value="name">按名称</SelectItem>
                      <SelectItem value="updated">按更新时间</SelectItem>
                      <SelectItem value="size">按大小</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>

              <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as ViewMode)}>
                <TabsList aria-label="切换文件视图">
                  <TabsTrigger value="list" className="gap-1.5">
                    <List size={15} aria-hidden="true" />
                    列表
                  </TabsTrigger>
                  <TabsTrigger value="grid" className="gap-1.5">
                    <LayoutGrid size={15} aria-hidden="true" />
                    图标
                  </TabsTrigger>
                  <TabsTrigger value="split" className="gap-1.5">
                    <Columns size={15} aria-hidden="true" />
                    分栏
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {/* Listing + Optional Right Split Inspector */}
            <div className="flex min-h-[380px] flex-1">
              <div className="flex min-w-0 flex-1 flex-col">
                {section.kind === 'local' ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
                      <select aria-label="本地位置" value={localMount?.id ?? ''}
                        onChange={(event) => navigate({ kind: 'local', mountId: event.target.value || undefined })}
                        className="h-9 min-w-40 rounded-md border border-input bg-background px-2">
                        <option value="">本地位置</option>
                        {localLocations.mounts.map((item) => <option key={item.id} value={item.id}>{item.rootName}{item.mode === 'snapshot' ? '（本次选择）' : ''}</option>)}
                      </select>
                      <Button type="button" variant="outline" size="sm" onClick={() => void handleConnectLocalDirectory()}>添加本地目录</Button>
                      {supportsNativeDirectoryPicker() && <Button type="button" variant="outline" size="sm"
                        onClick={() => localFallbackInputRef.current?.click()}>兼容目录选择</Button>}
                      {localMount?.mode === 'native' && <Button type="button" variant="ghost" size="sm" onClick={localLocations.refresh}>刷新目录</Button>}
                      {localMount && <Button type="button" variant="ghost" size="sm" onClick={() => {
                        void localLocations.removeMount(localMount);
                        navigate({ kind: 'local' });
                      }}>移除位置</Button>}
                    </div>
                    {localLocations.listing?.error && (
                      <div role="alert" className="flex items-center gap-2 px-4 py-2 text-sm text-danger">
                        {localLocations.listing.error}
                        {localMount && localLocations.listing.requiresPermission && (
                          <Button type="button" size="sm" onClick={() => void requestLocalDirectoryPermission(localMount)
                            .then((allowed) => allowed ? localLocations.refresh() : showToast('目录仍需授权'))
                            .catch(() => showToast('可使用兼容目录选择重新打开此目录'))}>
                            重新授权
                          </Button>
                        )}
                      </div>
                    )}
                    {                  !localMount ? (
                    <div className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-2xl border border-border bg-surface-secondary/50 p-8 text-center">
                      <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
                        <Laptop className="size-6" />
                      </div>
                      <h2 className="text-detail-title font-semibold text-foreground">
                        访问本地电脑文件夹
                      </h2>
                      <p className="mt-2 text-body leading-relaxed text-muted-foreground">
                        仅读取您主动授权的本地目录，支持直接 Quick Look 预览本地 PDF、图片、Markdown、CSV 与 JSON，
                        <strong className="font-medium text-foreground">文件原件不会上传到服务器</strong>。
                      </p>
                      <Button
                        type="button"
                        data-testid="btn-authorize-local-dir"
                        onClick={() => void handleConnectLocalDirectory()}
                        className="mt-5"
                      >
                        <FolderOpen className="size-4" />
                        {supportsNativeDirectoryPicker()
                          ? '授权打开本地文件夹（File System Access API）'
                          : '选择本地文件夹浏览（兼容模式 · 原件不上传）'}
                      </Button>
                      {supportsNativeDirectoryPicker() && (
                        <Button type="button" variant="outline" className="mt-2"
                          autoFocus={showDirectoryFallback}
                          onClick={() => localFallbackInputRef.current?.click()}>
                          选择目录（兼容模式）
                        </Button>
                      )}
                      <p className="mt-3 text-supporting text-muted-foreground">
                        {supportsNativeDirectoryPicker()
                          ? '当前浏览器支持原生目录句柄授权。'
                          : '当前为局域网 HTTP 或非 Chromium 浏览器，自动采用目录选择兼容模式。'}
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col">
                      <div className="flex shrink-0 items-center justify-between border-b border-border/70 bg-surface-secondary/60 px-4 py-2.5 text-control">
                        <span className="text-muted-foreground">
                          已载入本地目录{' '}
                          <strong className="font-medium text-foreground">{localMount.rootName}</strong>（
                          {localMount.mode === 'native' ? '已授权 · 只读' : '本次选择 · 只读'} ·
                          原件保留在本地）
                        </span>
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          onClick={() => void handleConnectLocalDirectory()}
                        >
                          更换目录
                        </Button>
                      </div>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>名称</TableHead>
                            <TableHead className="w-28">来源</TableHead>
                            <TableHead className="w-28">大小</TableHead>
                            <TableHead className="w-40">修改时间</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {localVisibleEntries.map((entry) => (
                            <TableRow
                              key={entry.id}
                              data-state={selectedId === entry.id ? 'selected' : undefined}
                              onClick={(event) => toggleSelection(entry.id, localVisibleEntries.map((item) => item.id), event.shiftKey, event.metaKey || event.ctrlKey)}
                              onDoubleClick={() => openLocalPreview(entry, 'document')}
                              className="cursor-pointer"
                            >
                              <TableCell className="font-medium">
                                <div className="flex items-center gap-2.5">
                                  <FileGlyph kind={entry.kind} extension={entry.extension} />
                                  <span className="truncate">{entry.name}</span>
                                </div>
                              </TableCell>
                              <TableCell className="text-muted-foreground">本地</TableCell>
                              <TableCell className="tabular font-mono text-supporting text-muted-foreground">
                                {entry.kind === 'folder' ? '—' : formatBytes(entry.sizeBytes)}
                              </TableCell>
                              <TableCell className="tabular text-supporting text-muted-foreground">
                                {new Date(entry.updatedAt).toLocaleDateString('zh-CN')}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                  </>
                ) : loading && nodes.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center py-20 text-control text-muted-foreground">
                    正在加载文件列表…
                  </div>
                ) : nodes.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center p-8">
                    <Empty
                      title="当前目录为空"
                      detail={
                        canWriteHere
                          ? '点击右上角「新建文件夹」或拖拽文件到此处上传'
                          : '暂无匹配的文件资源'
                      }
                    />
                  </div>
                ) : (
                  <NodesBrowser nodes={nodes} mode={viewMode === 'grid' ? 'grid' : 'list'}
                    selected={selectionIds} activeId={selectedId} total={total}
                    onSelect={rowSelection} onOpen={(node) => openRemotePreview(node, 'document')}
                    onContextSelect={(node) => { if (!selectionIds.includes(node.id)) setSelectedId(node.id); }}
                    onDragStart={dragStart} onDrop={dropOnFolder}
                    renderMenu={renderNodeContextMenu}
                    thumbnail={(node) => thumbnailFrames.get(`${node.id}:${node.etag ?? node.updatedAt}`)}
                    onPreview={openRemotePreview} onFavorite={(node) => void handleToggleFavorite(node)}
                    onTrash={(node) => void removeFiles([node], false)} onPurge={(node) => setPurgeTarget([node])}
                    onRestore={(node) => void handleRestore(node)} />
                )}
              </div>

              {viewMode === 'split' && selectedNode && (
                <FileInspector key={selectedNode.id} node={selectedNode}
                  location={locations.find((location) => location.id === selectedNode.locationId)?.name ?? selectedNode.locationId}
                  onPreview={() => openRemotePreview(selectedNode)}
                  onChange={refreshNodes}
                  onVersionDownload={(version) => {
                    downloads.enqueue({ kind: 'file', id: selectedNode.id, version }, selectedNode.name);
                    showToast('已加入下载队列');
                  }}
                  onVersionUpload={(file) => {
                    uploads.enqueue([file], { locationId: selectedNode.locationId, parentId: selectedNode.parentId }, false, selectedNode.id);
                    setTransfersOpen(true);
                  }} />
              )}
            </div>

            {(loadPrevious || loadNext) && (
              <div className="flex justify-center gap-2 border-t border-border px-4 py-2">
                {loadPrevious && <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void loadPrevious()}>加载上一页</Button>}
                {loadNext && <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void loadNext()}>{loading ? '正在加载…' : '加载更多'}</Button>}
              </div>
            )}

            {/* Bottom Status Footer Bar inside surface-frame (matches S01 pagination bar height) */}
            <footer className="flex h-11 shrink-0 items-center justify-between border-t border-border/80 bg-surface-secondary/50 px-4 text-supporting text-muted-foreground">
              <div className="tabular">
                {section.kind === 'local'
                  ? `共 ${localVisibleEntries.length} 个本地项目`
                  : `已加载 ${nodes.length} / ${total} 项${selectedNodes.length ? ` · 已选 ${selectedNodes.length} 项` : ''}`}
              </div>
              <div className="flex items-center gap-3">
                {section.kind === 'local' ? (
                  <span>本地电脑 · 仅浏览器内读取，不上传原件</span>
                ) : currentLocation?.mode === 'external_ro' ? (
                  <span className="flex items-center gap-1.5">
                    {currentLocation.backing === 'mount' ? '外部挂载' : '外部目录'}
                    {' · '}{currentLocation.status === 'online' ? '可访问' : currentLocation.status === 'offline' ? '离线' : '状态异常'} · 只读
                  </span>
                ) : (
                  <span>SWHI-Managed · HTTP Range 流式传输已启用</span>
                )}
              </div>
            </footer>
          </div>
        </div>
      </AppShell>

      {/* New Folder Dialog (S01 Canonical Dialog) */}
      <Dialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>新建文件夹</DialogTitle>
            <DialogDescription>在当前目录创建一个新的托管文件夹。</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateFolderSubmit} className="space-y-4">
            <Input
              autoFocus
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="输入文件夹名称"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFolderDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit">创建</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename Dialog (S01 Canonical Dialog) */}
      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>重命名「{renameTarget?.name ?? ''}」</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRenameSubmit} className="space-y-4">
            <Input
              autoFocus
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                取消
              </Button>
              <Button type="submit">保存</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {shareTarget && (
        <FileSharingDialog key={shareTarget.id} node={shareTarget} onClose={() => setShareTarget(null)} />
      )}

      {searchDialogOpen && (
        <FileSearchDialog locations={locations} initialText={searchInput}
          initialFilters={section.kind === 'smart' && section.view === 'search' ? section.filters : undefined}
          onClose={() => setSearchDialogOpen(false)}
          onApply={(text, filters) => {
            navigate({ kind: 'smart', view: 'search', label: smartViewLabels.search, filters });
            setSearchInput(text);
            setSearchQuery(text);
            setSortBy('relevance');
            setSearchDialogOpen(false);
          }} />
      )}
      <StorageLocationsDialog open={mountsOpen} onOpenChange={setMountsOpen} locations={locations}
        syncing={syncingNas} onSync={(id) => void handleSyncNas(id)} onRefresh={() => void refreshLocations()} />
      <TransferDialog open={transfersOpen} onOpenChange={setTransfersOpen} uploads={uploads} downloads={downloads} />

      {localUploadTarget.length > 0 && (
        <DestinationDialog action="upload" locations={locations} count={localUploadTarget.length}
          onClose={() => setLocalUploadTarget([])}
          onMove={async (destination) => {
            uploads.enqueue(localUploadTarget, destination);
            showToast(`已加入上传队列，共 ${localUploadTarget.length} 个文件`);
          }} />
      )}

      {batchRename.length > 0 && (
        <BatchRenameDialog items={batchRename} onClose={() => setBatchRename([])} onRename={async (items) => {
          let renamed = 0;
          for (const { node, newName } of items) {
            try {
              await patchNode(node.id, { name: newName });
              renamed += 1;
            } catch (error) {
              showToast(`${node.name}：${error instanceof Error ? error.message : '重命名失败'}`);
            }
          }
          if (renamed) showToast(`已重命名 ${renamed} 项`);
          await refreshNodes();
        }} />
      )}
      {archiveTask && (
        <ArchiveDialog action={archiveTask.action} destination={archiveTask.destination} suggestedName={archiveTask.name}
          onClose={() => setArchiveTask(null)} onComplete={(id) => {
            setArchiveTask(null);
            setSelectedId(id);
            showToast(archiveTask.action.kind === 'compress' ? 'ZIP 已保存' : 'ZIP 已解压');
            void refreshNodes();
          }} />
      )}
      {moveTarget.length > 0 && (
        <DestinationDialog
          locations={locations.filter((location) => moveTarget.every((item) => item.locationId === location.id || item.capabilities.includes('relocate')))}
          suggested={section.kind === 'location' ? section.locationId : undefined}
          count={moveTarget.length}
          onClose={() => setMoveTarget([])}
          onMove={(destination) => transferFiles({ mode: 'move', items: moveTarget }, destination)}
        />
      )}

      <Dialog open={Boolean(conflicts)} onOpenChange={(open) => { if (!open) setConflicts(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>目标目录已有同名项目</DialogTitle>
            <DialogDescription>{conflicts?.clipboard.items.map((item) => item.name).join('、')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConflicts(null)}>跳过同名项</Button>
            <Button type="button" onClick={() => {
              if (!conflicts) return;
              void transferFiles(conflicts.clipboard, conflicts.destination, 'keepBoth');
              setConflicts(null);
            }}>保留两者</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={purgeTarget.length > 0} onOpenChange={(open) => { if (!open) setPurgeTarget([]); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>彻底删除 {purgeTarget.length} 项？</DialogTitle>
            <DialogDescription>彻底删除后无法从回收站恢复。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPurgeTarget([])}>取消</Button>
            <Button type="button" variant="destructive" onClick={() => {
              void removeFiles(purgeTarget, true);
              setPurgeTarget([]);
            }}>彻底删除</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {previewMode === 'document' && previewTarget ? (
        <Suspense fallback={<p role="status" className="fixed bottom-4 end-4">正在打开文件…</p>}>
          <DocumentViewer target={previewTarget} onDownload={downloadPreview} onFrame={rememberPreviewFrame}
            onClose={() => { setPreviewTarget(null); setLocalObjectUrl(null); }}
            onImageStep={(direction) => {
              const local = section.kind === 'local';
              const images = (local ? localVisibleEntries : nodes).filter((item) =>
                item.kind === 'file' && resolveFileHandler(item.extension, item.mimeType)?.renderer === 'image');
              const current = images.findIndex((item) => item.id === previewTarget.id);
              const target = images[current + direction];
              if (!target) return;
              setSelectedId(target.id);
              if (local) openLocalPreview(target as LocalEntry, 'document');
              else openRemotePreview(target as FileNode, 'document');
            }} />
        </Suspense>
      ) : (
        <QuickLookModal target={previewTarget} onDownload={downloadPreview} onFrame={rememberPreviewFrame}
          onOpenViewer={() => setPreviewMode('document')} onClose={() => {
          setPreviewTarget(null);
          setLocalObjectUrl(null);
        }} />
      )}
    </>
  );
};
