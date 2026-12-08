import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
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
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sidebar,
  SidebarContent,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
} from '@swhi/system-ui';
import { Empty, ToneBadge } from '@swhi/system-ui/patterns';
import { toast as sonnerToast } from '@swhi/system-ui/sonner';
import {
  BookOpen,
  Briefcase,
  Building2,
  ChevronRight,
  Clock,
  Columns,
  Copy,
  Download,
  Eye,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Laptop,
  LayoutGrid,
  List,
  MessageSquare,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  RotateCcw,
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
  createFolder,
  deleteNode,
  fetchLocations,
  fetchNodes,
  getFileContentUrl,
  logoutFileSession,
  patchNode,
  redeemFileLaunchTicket,
  restoreNode,
  shareNode,
  syncExternalLocation,
  uploadFile,
} from './api';
import { QuickLookModal, type PreviewTarget } from './components/QuickLookModal';
import { formatBytes, resolveFileHandler } from './file-handlers';
import {
  buildLocalMountFromFileList,
  pickLocalDirectoryNative,
  supportsNativeDirectoryPicker,
  type LocalEntry,
  type LocalMountState,
} from './local-fs';

type SidebarSection =
  | { kind: 'smart'; view: 'recent' | 'favorites' | 'shared' | 'trash'; label: string }
  | { kind: 'location'; locationId: string }
  | { kind: 'local' };

type ViewMode = 'list' | 'grid' | 'split';

function FileGlyph({
  kind,
  extension,
  className = 'h-4 w-4',
}: {
  kind: 'file' | 'folder';
  extension: string;
  className?: string;
}) {
  if (kind === 'folder') {
    return <Folder className={`${className} fill-primary/15 text-primary`} />;
  }
  const ext = extension.toLowerCase();
  if (ext === 'pdf') return <FileText className={`${className} text-red-500`} />;
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return <FileImage className={`${className} text-emerald-500`} />;
  }
  if (['csv', 'tsv', 'xls', 'xlsx'].includes(ext)) {
    return <FileSpreadsheet className={`${className} text-green-600 dark:text-green-400`} />;
  }
  if (['json', 'geojson', 'ts', 'tsx', 'js', 'sql', 'xml', 'yaml', 'yml'].includes(ext)) {
    return <FileCode className={`${className} text-amber-500`} />;
  }
  if (['mp4', 'webm'].includes(ext)) return <Film className={`${className} text-purple-500`} />;
  if (['mp3', 'wav', 'ogg'].includes(ext)) return <Music className={`${className} text-pink-500`} />;
  return <FileText className={`${className} text-primary`} />;
}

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
  const [section, setSection] = useState<SidebarSection>({
    kind: 'location',
    locationId: 'space.personal',
  });
  const [parentId, setParentId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<FileNode[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string | null; name: string }>>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'updated' | 'size'>('name');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [syncingNas, setSyncingNas] = useState(false);

  // F06 Local Computer state (client-only, zero upload!)
  const [localMount, setLocalMount] = useState<LocalMountState | null>(null);
  const [localFolderPath, setLocalFolderPath] = useState('');
  const [localObjectUrl, setLocalObjectUrl] = useState<string | null>(null);

  // Inline modals (Create Folder / Rename / Share)
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<FileNode | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [shareTarget, setShareTarget] = useState<FileNode | null>(null);
  const [shareLogin, setShareLogin] = useState('');

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const localFallbackInputRef = useRef<HTMLInputElement>(null);
  const sdkClientRef = useRef<WorkspaceClient | null>(null);

  const showToast = useCallback((msg: string) => {
    sonnerToast(msg);
  }, []);

  // Revoke previous local ObjectURL when preview closes or changes
  useEffect(() => {
    return () => {
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [localObjectUrl]);

  // 1. Establish @swhi/system-sdk connection + ADR-011 Launch Ticket BFF Auth + Theme Sync + Cmd+K forwarding
  useEffect(() => {
    const applyTheme = (resolvedTheme: 'light' | 'dark') => {
      document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
      document.documentElement.style.colorScheme = resolvedTheme;
    };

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
      if (route.startsWith('/location/')) {
        const locId = decodeURIComponent(route.slice('/location/'.length).split('?')[0] ?? '');
        if (locId) {
          setSection({ kind: 'location', locationId: locId });
          setParentId(null);
        }
      } else if (route === '/local') {
        setSection({ kind: 'local' });
        setLocalFolderPath('');
      } else if (route.startsWith('/view/')) {
        const v = route.slice('/view/'.length).split('?')[0];
        if (v === 'recent' || v === 'favorites' || v === 'shared' || v === 'trash') {
          const labels = { recent: '最近使用', favorites: '收藏', shared: '与我共享', trash: '回收站' };
          setSection({ kind: 'smart', view: v, label: labels[v] });
          setParentId(null);
        }
      }
    };

    const bootStandalone = async () => {
      const mql = window.matchMedia?.('(prefers-color-scheme: dark)');
      applyTheme(mql?.matches ? 'dark' : 'light');
      const existing = await checkFileSession(true);
      if (ac.signal.aborted) return;
      if (existing?.authenticated && existing.user) {
        setUserSummary({
          id: existing.user.id,
          displayName: existing.user.displayName,
          login: existing.user.login,
        });
        setAuthState('authenticated');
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
          const theme = await client.theme.get();
          applyTheme(theme.resolvedTheme);

          unsubTheme = client.theme.subscribe((next) => applyTheme(next.resolvedTheme));
          unsubRoute = client.navigation.onOpenRoute((route) => {
            if (route) handleDeepLinkRoute(route);
          });

          if (boot.initialRoute && boot.initialRoute !== '/') {
            handleDeepLinkRoute(boot.initialRoute);
          }

          let hostUser: SdkUserSummary | null = null;
          if (boot.capabilities.includes('session:summary')) {
            hostUser = await client.session.getUserSummary().catch(() => null);
          }

          // ADR-011 + Identity Consistency Check (fast user switch defense)
          const existing = await checkFileSession(true);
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
      unsubTheme?.();
      unsubRoute?.();
      sdkClientRef.current?.dispose();
      sdkClientRef.current = null;
    };
  }, []);

  // Load authorized storage locations once authenticated
  const refreshLocations = useCallback(async () => {
    try {
      const locs = await fetchLocations();
      setLocations(locs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载存储空间失败');
    }
  }, []);

  useEffect(() => {
    if (authState === 'authenticated') {
      void refreshLocations();
    }
  }, [authState, refreshLocations]);

  // Load nodes for current sidebar section / folder / search / sort
  const refreshNodes = useCallback(async () => {
    if (authState !== 'authenticated' || section.kind === 'local') return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res =
        section.kind === 'smart'
          ? await fetchNodes({
              view: section.view,
              search: searchQuery,
              sort: sortBy,
              page: 1,
              pageSize: 100,
            })
          : await fetchNodes({
              view: 'browse',
              locationId: section.locationId,
              parentId,
              search: searchQuery,
              sort: sortBy,
              page: 1,
              pageSize: 100,
            });
      setNodes(res.items);
      setBreadcrumbs(res.breadcrumbs);
      setTotal(res.total);
    } catch (err) {
      setNodes([]);
      setTotal(0);
      setErrorMsg(err instanceof Error ? err.message : '加载目录失败');
    } finally {
      setLoading(false);
    }
  }, [authState, section, parentId, searchQuery, sortBy]);

  useEffect(() => {
    void refreshNodes();
  }, [refreshNodes]);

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

  const canWriteHere =
    section.kind === 'location' && Boolean(currentLocation && !currentLocation.readOnly);

  // Local Computer visible entries in current subfolder
  const localVisibleEntries = useMemo(() => {
    if (!localMount) return [];
    const q = searchQuery.trim().toLowerCase();
    return localMount.entries
      .filter((entry) => {
        if (q) return entry.name.toLowerCase().includes(q);
        return entry.parentPath === localFolderPath;
      })
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [localMount, localFolderPath, searchQuery]);

  const openRemotePreview = useCallback(
    (node: FileNode) => {
      if (node.kind === 'folder') {
        if (section.kind === 'location') {
          setParentId(node.id);
          setSelectedId(null);
        } else {
          setSection({ kind: 'location', locationId: node.locationId });
          setParentId(node.id);
          setSelectedId(null);
        }
        return;
      }
      if (node.status === 'missing') {
        showToast('该外部文件已从 NAS 移动或删除，请点击「同步刷新」更新索引。');
        return;
      }
      const locName = locations.find((l) => l.id === node.locationId)?.name ?? node.locationId;
      setPreviewTarget({
        id: node.id,
        name: node.name,
        extension: node.extension,
        mimeType: node.mimeType,
        sizeBytes: node.sizeBytes,
        sourceLabel: node.readOnly ? `${locName} · 只读` : locName,
        readOnly: node.readOnly,
        contentUrl: getFileContentUrl(node.id, false),
        downloadUrl: getFileContentUrl(node.id, true),
        resourceRefJson: JSON.stringify(node.resourceRef, null, 2),
        sha256: node.sha256,
      });
    },
    [locations, section.kind, showToast]
  );

  const openLocalPreview = useCallback(
    (entry: LocalEntry) => {
      if (entry.kind === 'folder') {
        setLocalFolderPath(entry.relativePath);
        setSelectedId(null);
        return;
      }
      if (!entry.file) return;
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
      const url = URL.createObjectURL(entry.file);
      setLocalObjectUrl(url);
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
    [localObjectUrl]
  );

  // Space key -> macOS Quick Look; Enter -> open selected item
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (previewTarget || folderDialogOpen || renameTarget || shareTarget) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (section.kind === 'local') {
        const cur = localVisibleEntries.find((item) => item.id === selectedId);
        if (e.key === ' ' && cur) {
          e.preventDefault();
          if (cur.kind === 'file') openLocalPreview(cur);
        } else if (e.key === 'Enter' && cur) {
          e.preventDefault();
          openLocalPreview(cur);
        }
        return;
      }

      const idx = nodes.findIndex((n) => n.id === selectedId);
      if (e.key === 'ArrowDown' && nodes.length > 0) {
        e.preventDefault();
        setSelectedId(nodes[Math.min(nodes.length - 1, idx + 1)]!.id);
      } else if (e.key === 'ArrowUp' && nodes.length > 0) {
        e.preventDefault();
        setSelectedId(nodes[Math.max(0, idx <= 0 ? 0 : idx - 1)]!.id);
      } else if (e.key === ' ' && idx >= 0) {
        e.preventDefault();
        const item = nodes[idx]!;
        if (item.kind === 'file') openRemotePreview(item);
      } else if (e.key === 'Enter' && idx >= 0) {
        e.preventDefault();
        openRemotePreview(nodes[idx]!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    nodes,
    localVisibleEntries,
    selectedId,
    section.kind,
    previewTarget,
    folderDialogOpen,
    renameTarget,
    shareTarget,
    openRemotePreview,
    openLocalPreview,
  ]);

  const handleUploadFiles = async (files: FileList | File[]) => {
    if (!canWriteHere || section.kind !== 'location') {
      showToast('当前位置为只读或不支持直接上传，请切换到可写空间。');
      return;
    }
    const list = Array.from(files);
    if (list.length === 0) return;
    setLoading(true);
    try {
      for (const file of list) {
        await uploadFile({ locationId: section.locationId, parentId, file });
      }
      showToast(`已成功上传 ${list.length} 个文件`);
      await Promise.all([refreshNodes(), refreshLocations()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '上传失败');
    } finally {
      setLoading(false);
    }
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

  const handleShareSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareTarget || !shareLogin.trim()) return;
    try {
      await shareNode(shareTarget.id, shareLogin.trim(), 'read');
      showToast(`已将「${shareTarget.name}」共享给 ${shareLogin.trim()}`);
      setShareTarget(null);
      setShareLogin('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '共享失败');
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

  const handleTrashOrPurge = async (node: FileNode, permanent = false) => {
    try {
      await deleteNode(node.id, permanent);
      showToast(permanent ? '已彻底删除' : '已移至回收站');
      setSelectedId(null);
      await Promise.all([refreshNodes(), refreshLocations()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败');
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

  const handleSyncNas = async (locationId: string) => {
    setSyncingNas(true);
    try {
      const res = await syncExternalLocation(locationId);
      showToast(`NAS 增量同步完成：索引 ${res.scanned} 项，缺失 ${res.missing} 项`);
      await Promise.all([refreshNodes(), refreshLocations()]);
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
        setLocalMount(mounted);
        setLocalFolderPath('');
        showToast(`已通过浏览器安全授权挂载本地目录：${mounted.rootName}`);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          showToast('本地目录授权已取消或不可用');
        }
      }
    } else {
      localFallbackInputRef.current?.click();
    }
  };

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
      {node.kind === 'file' && (
        <ContextMenuItem onSelect={() => openRemotePreview(node)} className="gap-2">
          <Eye className="size-4" />
          快速预览
          <ContextMenuShortcut>Space</ContextMenuShortcut>
        </ContextMenuItem>
      )}
      <ContextMenuItem onSelect={() => void handleToggleFavorite(node)} className="gap-2">
        <Star className={cn('size-4', node.isFavorite && 'fill-amber-400 text-amber-400')} />
        {node.isFavorite ? '取消收藏' : '加入收藏'}
      </ContextMenuItem>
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
      <ContextMenuItem
        className="gap-2"
        onSelect={() => {
          setShareTarget(node);
          setShareLogin('');
        }}
      >
        <Share2 className="size-4" />
        共享给同事…
      </ContextMenuItem>
      {node.kind === 'file' && (
        <ContextMenuItem
          className="gap-2"
          onSelect={() => {
            const a = document.createElement('a');
            a.href = getFileContentUrl(node.id, true);
            a.download = node.name;
            a.click();
          }}
        >
          <Download className="size-4" />
          下载到本地
        </ContextMenuItem>
      )}
      {!node.readOnly && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem
            className="gap-2"
            onSelect={() => {
              setRenameTarget(node);
              setRenameValue(node.name);
            }}
          >
            <Pencil className="size-4" />
            重命名…
          </ContextMenuItem>
          <ContextMenuItem
            onSelect={() => void handleTrashOrPurge(node, false)}
            className="gap-2 text-danger focus:bg-danger-soft focus:text-danger"
          >
            <Trash2 className="size-4" />
            移至回收站
          </ContextMenuItem>
        </>
      )}
    </ContextMenuContent>
  );

  const renderSidebarNavItem = ({
    testId,
    active,
    icon,
    label,
    trailing,
    onClick,
  }: {
    testId: string;
    active: boolean;
    icon: React.ReactNode;
    label: string;
    trailing?: React.ReactNode;
    onClick: () => void;
  }) => {
    const button = (
      <button
        type="button"
        data-testid={testId}
        aria-current={active ? 'page' : undefined}
        onClick={onClick}
        className={cn(
          'app-press-row flex min-h-10 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-control font-medium transition-colors',
          sidebarCollapsed && 'justify-center px-0',
          active
            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
            : 'text-sidebar-foreground hover:bg-muted'
        )}
      >
        <span className="shrink-0">{icon}</span>
        {!sidebarCollapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
        {!sidebarCollapsed && trailing}
      </button>
    );

    if (!sidebarCollapsed) return button;
    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    );
  };

  return (
    <div
      data-testid="files-app-root"
      className="flex h-dvh w-full overflow-hidden bg-background text-foreground select-none"
      onDragOver={(e) => {
        if (!canWriteHere) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (canWriteHere && e.dataTransfer.files.length > 0) {
          void handleUploadFiles(e.dataTransfer.files);
        }
      }}
    >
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
        ref={localFallbackInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            const mounted = buildLocalMountFromFileList(e.target.files);
            if (mounted) {
              setLocalMount(mounted);
              setLocalFolderPath('');
              showToast(`已载入本地目录视图：${mounted.rootName}（原件仅在本地浏览，未上传服务器）`);
            }
            e.target.value = '';
          }
        }}
      />

      {/* S01 Canonical Collapsible Sidebar */}
      <Sidebar collapsed={sidebarCollapsed} aria-label="文件导航" className="flex">
        <div
          className={cn(
            'flex h-14 shrink-0 items-center justify-between gap-2 border-b border-sidebar-border px-4',
            sidebarCollapsed && 'justify-center px-0'
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-soft">
              <FolderOpen size={18} strokeWidth={2} aria-hidden="true" />
            </span>
            {!sidebarCollapsed && (
              <span className="min-w-0">
                <strong className="block truncate text-body font-semibold leading-tight text-foreground">
                  文件资源
                </strong>
                <small className="block truncate text-supporting leading-tight text-muted-foreground">
                  InupediaOS VFS
                </small>
              </span>
            )}
          </div>
          {!sidebarCollapsed && (
            <ToneBadge data-testid="files-auth-badge" tone="success" className="shrink-0">
              已认证
            </ToneBadge>
          )}
        </div>

        <SidebarContent>
          <div className="space-y-4">
            {/* 常用位置 */}
            <div>
              {!sidebarCollapsed && (
                <div className="mb-1 px-3 text-supporting font-medium text-muted-foreground">
                  常用位置
                </div>
              )}
              <div className="space-y-0.5">
                {(
                  [
                    { view: 'recent', label: '最近使用', Icon: Clock },
                    { view: 'favorites', label: '收藏', Icon: Star },
                    { view: 'shared', label: '与我共享', Icon: Users },
                    { view: 'trash', label: '回收站', Icon: Trash2 },
                  ] as const
                ).map(({ view, label, Icon }) => (
                  <React.Fragment key={view}>
                    {renderSidebarNavItem({
                      testId: `sidebar-smart-${view}`,
                      active: section.kind === 'smart' && section.view === view,
                      icon: <Icon size={16} aria-hidden="true" />,
                      label,
                      onClick: () => {
                        setSection({ kind: 'smart', view, label });
                        setParentId(null);
                        setSelectedId(null);
                      },
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* 企业空间 */}
            <div>
              {!sidebarCollapsed && (
                <div className="mb-1 px-3 text-supporting font-medium text-muted-foreground">
                  企业空间
                </div>
              )}
              <div className="space-y-0.5">
                {enterpriseSpaces.map((loc) => (
                  <React.Fragment key={loc.id}>
                    {renderSidebarNavItem({
                      testId: `sidebar-loc-${loc.id}`,
                      active: section.kind === 'location' && section.locationId === loc.id,
                      icon: <SpaceGlyph category={loc.category} />,
                      label: loc.name,
                      trailing:
                        typeof loc.itemCount === 'number' && loc.itemCount > 0 ? (
                          <span className="tabular text-supporting text-muted-foreground">
                            {loc.itemCount}
                          </span>
                        ) : undefined,
                      onClick: () => {
                        setSection({ kind: 'location', locationId: loc.id });
                        setParentId(null);
                        setSelectedId(null);
                      },
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* 位置 Locations */}
            <div>
              {!sidebarCollapsed && (
                <div className="mb-1 px-3 text-supporting font-medium text-muted-foreground">
                  位置
                </div>
              )}
              <div className="space-y-0.5">
                {externalLocations.map((loc) => (
                  <React.Fragment key={loc.id}>
                    {renderSidebarNavItem({
                      testId: `sidebar-loc-${loc.id}`,
                      active: section.kind === 'location' && section.locationId === loc.id,
                      icon: <SpaceGlyph category={loc.category} />,
                      label: loc.name,
                      trailing: (
                        <ToneBadge tone="neutral" className="min-h-4 px-1.5 text-[11px]">
                          只读
                        </ToneBadge>
                      ),
                      onClick: () => {
                        setSection({ kind: 'location', locationId: loc.id });
                        setParentId(null);
                        setSelectedId(null);
                      },
                    })}
                  </React.Fragment>
                ))}

                {renderSidebarNavItem({
                  testId: 'sidebar-local-computer',
                  active: section.kind === 'local',
                  icon: <Laptop size={16} className="text-muted-foreground" aria-hidden="true" />,
                  label: '本地电脑',
                  trailing: localMount ? (
                    <span className="size-2 rounded-full bg-success" title="已授权目录" />
                  ) : undefined,
                  onClick: () => {
                    setSection({ kind: 'local' });
                    setSelectedId(null);
                  },
                })}
              </div>
            </div>
          </div>
        </SidebarContent>

        {/* S01 Canonical Sidebar Identity Footer */}
        <div className="shrink-0 border-t border-sidebar-border bg-sidebar p-2.5">
          <div
            className={cn(
              'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left',
              sidebarCollapsed && 'justify-center px-0'
            )}
            title={`${userSummary?.displayName ?? '当前员工'}（${userSummary?.login ?? ''} · 系统统一授权）`}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-control font-semibold text-accent-foreground">
              {(userSummary?.displayName ?? '员').slice(0, 1)}
            </span>
            {!sidebarCollapsed && (
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-control font-semibold text-foreground">
                  {userSummary?.displayName ?? '当前员工'}
                </strong>
                <small className="block truncate text-supporting text-muted-foreground">
                  {userSummary?.login ?? ''} · 系统统一授权
                </small>
              </span>
            )}
          </div>
        </div>
      </Sidebar>

      {/* Main Workspace Area (exact S01 Shell header + rounded surface-frame) */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* S01 Top Header Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-card/85 px-3 backdrop-blur-xl lg:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={sidebarCollapsed ? '展开导航' : '收起导航'}
                  onClick={() => setSidebarCollapsed((c) => !c)}
                  className="shrink-0 text-muted-foreground"
                >
                  {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {sidebarCollapsed ? '展开导航' : '收起导航'}
              </TooltipContent>
            </Tooltip>

            <Breadcrumb aria-label="目录面包屑" className="min-w-0">
              <BreadcrumbList className="min-w-0 flex-nowrap items-center gap-1.5 text-control">
                {section.kind === 'local' ? (
                  <>
                    <BreadcrumbItem>
                      <BreadcrumbLink asChild>
                        <button
                          type="button"
                          onClick={() => setLocalFolderPath('')}
                          className="cursor-pointer transition-colors hover:text-foreground"
                        >
                          本地电脑{localMount ? ` · ${localMount.rootName}` : ''}
                        </button>
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    {localFolderPath
                      .split('/')
                      .filter(Boolean)
                      .map((seg, idx, arr) => {
                        const targetPath = arr.slice(0, idx + 1).join('/');
                        const isLast = idx === arr.length - 1;
                        return (
                          <React.Fragment key={targetPath}>
                            <BreadcrumbSeparator>
                              <ChevronRight size={14} />
                            </BreadcrumbSeparator>
                            <BreadcrumbItem className="min-w-0">
                              {isLast ? (
                                <BreadcrumbPage className="truncate font-semibold">
                                  {seg}
                                </BreadcrumbPage>
                              ) : (
                                <BreadcrumbLink asChild>
                                  <button
                                    type="button"
                                    onClick={() => setLocalFolderPath(targetPath)}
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
                          <BreadcrumbSeparator>
                            <ChevronRight size={14} />
                          </BreadcrumbSeparator>
                        )}
                        <BreadcrumbItem className="min-w-0">
                          {isLast ? (
                            <BreadcrumbPage className="truncate font-semibold">
                              {crumb.name}
                            </BreadcrumbPage>
                          ) : (
                            <BreadcrumbLink asChild>
                              <button
                                type="button"
                                onClick={() => {
                                  if (section.kind === 'location') {
                                    setParentId(crumb.id);
                                    setSelectedId(null);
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
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {section.kind === 'location' && currentLocation?.mode === 'external_ro' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="nas-sync-button"
                disabled={syncingNas}
                onClick={() => void handleSyncNas(currentLocation.id)}
              >
                <RefreshCw className={cn('size-4', syncingNas && 'animate-spin')} />
                同步 NAS
              </Button>
            )}

            {canWriteHere && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="btn-new-folder"
                  onClick={() => setFolderDialogOpen(true)}
                >
                  <FolderPlus className="size-4" />
                  <span className="hidden sm:inline">新建文件夹</span>
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  data-testid="btn-upload-file"
                  onClick={() => uploadInputRef.current?.click()}
                >
                  <Upload className="size-4" />
                  <span>上传</span>
                </Button>
              </>
            )}

            {selectedNode && selectedNode.kind === 'file' && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="btn-quicklook"
                onClick={() => openRemotePreview(selectedNode)}
                className="bg-accent text-accent-foreground hover:bg-accent/80"
              >
                <Eye className="size-4" />
                快速预览
              </Button>
            )}
          </div>
        </header>

        {/* S01 Workspace Surface Frame inside canvas padding */}
        <div className="flex min-h-0 flex-1 flex-col p-4 lg:p-5">
          <div className="surface-frame flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* S01 Workspace Toolbar (Search InputGroup + AnimateUI Select + Tabs View Switcher) */}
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
                    onValueChange={(val) => setSortBy(val as 'name' | 'updated' | 'size')}
                  >
                    <SelectTrigger
                      aria-label="排序方式"
                      data-testid="files-sort-select"
                      className="hidden w-[136px] shrink-0 md:flex"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="start">
                      <SelectItem value="name">按名称</SelectItem>
                      <SelectItem value="updated">按更新时间</SelectItem>
                      <SelectItem value="size">按大小</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>

              <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as ViewMode)}>
                <TabsList aria-label="切换文件视图">
                  <TabsTrigger value="list" title="列表视图" className="gap-1.5 px-2.5">
                    <List size={15} aria-hidden="true" />
                    <span className="hidden xl:inline">列表</span>
                  </TabsTrigger>
                  <TabsTrigger value="grid" title="图标视图" className="gap-1.5 px-2.5">
                    <LayoutGrid size={15} aria-hidden="true" />
                    <span className="hidden xl:inline">图标</span>
                  </TabsTrigger>
                  <TabsTrigger value="split" title="分栏检视" className="gap-1.5 px-2.5">
                    <Columns size={15} aria-hidden="true" />
                    <span className="hidden xl:inline">分栏</span>
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {/* Body: Local Computer OR Remote VFS Listing (+ optional Split Inspector) */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
                {dragOver && (
                  <div className="mx-4 mt-4 flex shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-primary bg-accent/65 py-6 text-control font-medium text-accent-foreground">
                    松开鼠标即可将文件流式上传到当前目录
                  </div>
                )}

                {errorMsg && (
                  <div className="mx-4 mt-4 shrink-0 rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-control text-danger">
                    {errorMsg}
                  </div>
                )}

                {section.kind === 'local' ? (
                  !localMount ? (
                    <ScrollArea className="flex-1">
                      <div className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-2xl border border-border bg-surface-secondary/50 p-8 text-center">
                        <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
                          <Laptop className="size-6" />
                        </div>
                        <h2 className="text-section-title font-semibold text-foreground">
                          访问本地电脑文件夹
                        </h2>
                        <p className="mt-2 text-control leading-relaxed text-muted-foreground">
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
                        <p className="mt-3 text-supporting text-muted-foreground">
                          {supportsNativeDirectoryPicker()
                            ? '当前浏览器支持原生目录句柄授权。'
                            : '当前为局域网 HTTP 或非 Chromium 浏览器，自动采用目录选择兼容模式。'}
                        </p>
                      </div>
                    </ScrollArea>
                  ) : (
                    <div className="flex min-h-0 flex-1 flex-col">
                      <div className="flex shrink-0 items-center justify-between border-b border-border/70 bg-surface-secondary/60 px-4 py-2.5 text-control">
                        <span className="text-muted-foreground">
                          已载入本地目录{' '}
                          <strong className="font-medium text-foreground">{localMount.rootName}</strong>（
                          {localMount.mode === 'fs_access_api' ? '原生目录授权' : '目录兼容视图'} ·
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
                      <Table containerProps={{ className: 'flex-1' }}>
                        <TableHeader>
                          <TableRow>
                            <TableHead>名称</TableHead>
                            <TableHead className="w-24">来源</TableHead>
                            <TableHead className="w-28">大小</TableHead>
                            <TableHead className="w-36">修改时间</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {localVisibleEntries.map((entry) => (
                            <TableRow
                              key={entry.id}
                              data-state={selectedId === entry.id ? 'selected' : undefined}
                              onClick={() => setSelectedId(entry.id)}
                              onDoubleClick={() => openLocalPreview(entry)}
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
                  )
                ) : loading && nodes.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center text-control text-muted-foreground">
                    正在加载文件列表…
                  </div>
                ) : nodes.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center p-6">
                    <Empty
                      title="当前目录为空"
                      detail={
                        canWriteHere
                          ? '点击右上角「新建文件夹」或拖拽文件到此处上传'
                          : '暂无匹配的文件资源'
                      }
                    />
                  </div>
                ) : viewMode === 'grid' ? (
                  <ScrollArea className="flex-1">
                    <div className="grid grid-cols-2 gap-3.5 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                      {nodes.map((node) => {
                        const selected = selectedId === node.id;
                        return (
                          <ContextMenu key={node.id}>
                            <ContextMenuTrigger asChild>
                              <div
                                data-testid={`file-item-${node.name}`}
                                onClick={() => setSelectedId(node.id)}
                                onDoubleClick={() => openRemotePreview(node)}
                                onContextMenu={() => setSelectedId(node.id)}
                                className={cn(
                                  'app-lift group flex cursor-pointer flex-col items-center rounded-2xl border p-4 text-center',
                                  selected
                                    ? 'border-primary bg-accent/60'
                                    : 'border-border bg-card hover:border-input'
                                )}
                              >
                                <div className="relative mb-3 flex size-12 items-center justify-center rounded-xl bg-surface-secondary">
                                  <FileGlyph
                                    kind={node.kind}
                                    extension={node.extension}
                                    className="size-7"
                                  />
                                  {node.isFavorite && (
                                    <Star className="absolute -right-1 -top-1 size-3.5 fill-amber-400 text-amber-400" />
                                  )}
                                </div>
                                <div className="w-full truncate text-control font-medium text-foreground">
                                  {node.name}
                                </div>
                                <div className="tabular mt-1 text-supporting text-muted-foreground">
                                  {node.kind === 'folder' ? '文件夹' : formatBytes(node.sizeBytes)}
                                  {node.readOnly ? ' · 只读' : ''}
                                </div>
                              </div>
                            </ContextMenuTrigger>
                            {renderNodeContextMenu(node)}
                          </ContextMenu>
                        );
                      })}
                    </div>
                  </ScrollArea>
                ) : (
                  <Table containerProps={{ className: 'flex-1' }}>
                    <TableHeader>
                      <TableRow>
                        <TableHead>名称</TableHead>
                        <TableHead className="hidden w-28 md:table-cell">大小</TableHead>
                        <TableHead className="hidden w-36 lg:table-cell">类型 / 状态</TableHead>
                        <TableHead className="hidden w-40 sm:table-cell">更新时间</TableHead>
                        <TableHead className="w-28 text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {nodes.map((node) => {
                        const selected = selectedId === node.id;
                        return (
                          <ContextMenu key={node.id}>
                            <ContextMenuTrigger asChild>
                              <TableRow
                                data-testid={`file-row-${node.name}`}
                                data-state={selected ? 'selected' : undefined}
                                onClick={() => setSelectedId(node.id)}
                                onDoubleClick={() => openRemotePreview(node)}
                                onContextMenu={() => setSelectedId(node.id)}
                                className="cursor-pointer"
                              >
                                <TableCell className="font-medium">
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <FileGlyph kind={node.kind} extension={node.extension} />
                                    <span className="truncate">{node.name}</span>
                                    {node.isFavorite && (
                                      <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
                                    )}
                                    {node.status === 'missing' && (
                                      <ToneBadge tone="danger">已移动或缺失</ToneBadge>
                                    )}
                                    {node.sharedBy && (
                                      <ToneBadge tone="brand">来自 {node.sharedBy}</ToneBadge>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="tabular hidden font-mono text-supporting text-muted-foreground md:table-cell">
                                  {node.kind === 'folder' ? '—' : formatBytes(node.sizeBytes)}
                                </TableCell>
                                <TableCell className="hidden text-supporting text-muted-foreground lg:table-cell">
                                  <div className="flex items-center gap-1.5">
                                    <span>
                                      {node.kind === 'folder'
                                        ? '文件夹'
                                        : node.extension
                                          ? node.extension.toUpperCase()
                                          : '文件'}
                                    </span>
                                    {node.readOnly && <ToneBadge tone="neutral">只读</ToneBadge>}
                                  </div>
                                </TableCell>
                                <TableCell className="tabular hidden text-supporting text-muted-foreground sm:table-cell">
                                  {new Date(node.updatedAt).toLocaleString('zh-CN', {
                                    month: '2-digit',
                                    day: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </TableCell>
                                <TableCell
                                  className="text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-0.5">
                                    {node.status === 'trashed' ? (
                                      <>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-xs"
                                          title="恢复"
                                          onClick={() => void handleRestore(node)}
                                          className="text-primary hover:text-primary"
                                        >
                                          <RotateCcw className="size-4" />
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-xs"
                                          title="彻底删除"
                                          onClick={() => void handleTrashOrPurge(node, true)}
                                          className="text-danger hover:bg-danger-soft hover:text-danger"
                                        >
                                          <Trash2 className="size-4" />
                                        </Button>
                                      </>
                                    ) : (
                                      <>
                                        {node.kind === 'file' && (
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-xs"
                                            title="快速预览 (Space)"
                                            onClick={() => openRemotePreview(node)}
                                            className="text-muted-foreground hover:text-primary"
                                          >
                                            <Eye className="size-4" />
                                          </Button>
                                        )}
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-xs"
                                          title={node.isFavorite ? '取消收藏' : '收藏'}
                                          onClick={() => void handleToggleFavorite(node)}
                                          className="text-muted-foreground hover:text-amber-500"
                                        >
                                          <Star
                                            className={cn(
                                              'size-4',
                                              node.isFavorite && 'fill-amber-400 text-amber-400'
                                            )}
                                          />
                                        </Button>
                                        {!node.readOnly && (
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-xs"
                                            title="移至回收站"
                                            onClick={() => void handleTrashOrPurge(node, false)}
                                            className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                                          >
                                            <Trash2 className="size-4" />
                                          </Button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            </ContextMenuTrigger>
                            {renderNodeContextMenu(node)}
                          </ContextMenu>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </main>

              {/* Right Split Inspector Column */}
              {viewMode === 'split' && selectedNode && (
                <aside className="hidden w-72 shrink-0 flex-col border-l border-border/80 bg-surface-secondary/50 p-4 text-supporting lg:flex">
                  <div className="flex flex-col items-center rounded-xl border border-border/70 bg-card p-5 text-center shadow-soft">
                    <FileGlyph
                      kind={selectedNode.kind}
                      extension={selectedNode.extension}
                      className="size-10"
                    />
                    <div className="mt-2.5 break-all text-control font-semibold text-foreground">
                      {selectedNode.name}
                    </div>
                    <div className="tabular mt-1 text-supporting text-muted-foreground">
                      {selectedNode.kind === 'folder' ? '文件夹' : formatBytes(selectedNode.sizeBytes)}
                    </div>
                  </div>

                  <dl className="mt-4 space-y-2.5 text-supporting">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">资源 ID</dt>
                      <dd className="truncate font-mono text-foreground">
                        {selectedNode.resourceRef.resourceId}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">路径</dt>
                      <dd className="truncate font-mono text-foreground">
                        {selectedNode.virtualPath}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">访问权限</dt>
                      <dd className="text-foreground">
                        {selectedNode.readOnly ? '外部只读挂载' : '系统托管读写'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">处理器</dt>
                      <dd className="truncate text-foreground">
                        {selectedNode.kind === 'folder'
                          ? '目录浏览'
                          : resolveFileHandler(selectedNode.extension, selectedNode.mimeType)?.handler
                              .label ?? '通用下载'}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-auto space-y-2 pt-4">
                    {selectedNode.kind === 'file' && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => openRemotePreview(selectedNode)}
                        className="w-full"
                      >
                        <Eye className="size-4" />
                        快速预览 (Space)
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(JSON.stringify(selectedNode.resourceRef))
                          .then(() => showToast('已复制 ResourceRef'))
                          .catch(() => {});
                      }}
                      className="w-full"
                    >
                      <Copy className="size-4" />
                      复制 ResourceRef
                    </Button>
                  </div>
                </aside>
              )}
            </div>

            {/* Bottom Finder Status Bar inside surface-frame */}
            <footer className="flex h-10 shrink-0 items-center justify-between border-t border-border/80 bg-surface-secondary/60 px-4 text-supporting text-muted-foreground">
              <div className="tabular">
                {section.kind === 'local'
                  ? `${localVisibleEntries.length} 个本地项目`
                  : `${total} 个项目${selectedNode ? ` · 已选「${selectedNode.name}」` : ''}`}
              </div>
              <div className="flex items-center gap-3">
                {section.kind === 'local' ? (
                  <span>本地电脑 · 仅浏览器内读取，不上传原件</span>
                ) : currentLocation?.mode === 'external_ro' ? (
                  <span className="flex items-center gap-1.5 text-success">
                    <span className="size-1.5 rounded-full bg-success" />
                    企业 NAS 已连接 · 只读挂载
                  </span>
                ) : (
                  <span>SWHI-Managed · HTTP Range 流式传输已启用</span>
                )}
              </div>
            </footer>
          </div>
        </div>
      </div>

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

      {/* Share Dialog (S01 Canonical Dialog) */}
      <Dialog open={Boolean(shareTarget)} onOpenChange={(open) => !open && setShareTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>共享「{shareTarget?.name ?? ''}」</DialogTitle>
            <DialogDescription>
              输入同事登录账号，对方将在「与我共享」中看到该资源引用（单一权威源文件，不产生副本）。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleShareSubmit} className="space-y-4">
            <Input
              autoFocus
              type="text"
              value={shareLogin}
              onChange={(e) => setShareLogin(e.target.value)}
              placeholder="例如：alice 或 bob"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShareTarget(null)}>
                取消
              </Button>
              <Button type="submit">确认共享</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Look Modal */}
      <QuickLookModal target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
};
