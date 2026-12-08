import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileNode, StorageLocation } from '@swhi/system-contracts';
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceClient,
} from '@swhi/system-sdk';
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
} from 'lucide-react';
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
  const [toast, setToast] = useState<string | null>(null);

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
  const [contextMenu, setContextMenu] = useState<{
    node: FileNode;
    x: number;
    y: number;
  } | null>(null);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const localFallbackInputRef = useRef<HTMLInputElement>(null);
  const sdkClientRef = useRef<WorkspaceClient | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2800);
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

  // Close context menu on click outside
  useEffect(() => {
    if (!contextMenu) return;
    const onDown = () => setContextMenu(null);
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [contextMenu]);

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

  return (
    <div
      data-testid="files-app-root"
      className="flex h-full w-full overflow-hidden bg-canvas text-foreground select-none"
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

      {/* Left macOS Finder Sidebar */}
      <aside className="flex w-[224px] shrink-0 flex-col border-r border-border bg-sidebar">
        <div className="flex h-12 items-center justify-between border-b border-border px-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-white shadow-sm">
              <FolderOpen className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold leading-tight">文件资源</div>
              <div className="text-[10px] text-muted-foreground">InupediaOS VFS</div>
            </div>
          </div>
          <span
            data-testid="files-auth-badge"
            className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-success"
          >
            已认证
          </span>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3 text-xs">
          {/* 常用位置 */}
          <div>
            <div className="mb-1 px-2 text-[10px] font-semibold tracking-wider text-muted-foreground">
              常用位置
            </div>
            <div className="space-y-0.5">
              {(
                [
                  { view: 'recent', label: '最近使用', Icon: Clock },
                  { view: 'favorites', label: '收藏', Icon: Star },
                  { view: 'shared', label: '与我共享', Icon: Users },
                  { view: 'trash', label: '回收站', Icon: Trash2 },
                ] as const
              ).map(({ view, label, Icon }) => {
                const active = section.kind === 'smart' && section.view === view;
                return (
                  <button
                    key={view}
                    type="button"
                    data-testid={`sidebar-smart-${view}`}
                    onClick={() => {
                      setSection({ kind: 'smart', view, label });
                      setParentId(null);
                      setSelectedId(null);
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium transition-colors ${
                      active
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground hover:bg-surface-secondary'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 企业空间 */}
          <div>
            <div className="mb-1 px-2 text-[10px] font-semibold tracking-wider text-muted-foreground">
              企业空间
            </div>
            <div className="space-y-0.5">
              {enterpriseSpaces.map((loc) => {
                const active = section.kind === 'location' && section.locationId === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    data-testid={`sidebar-loc-${loc.id}`}
                    onClick={() => {
                      setSection({ kind: 'location', locationId: loc.id });
                      setParentId(null);
                      setSelectedId(null);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium transition-colors ${
                      active
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground hover:bg-surface-secondary'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <SpaceGlyph category={loc.category} />
                      <span className="truncate">{loc.name}</span>
                    </span>
                    {typeof loc.itemCount === 'number' && loc.itemCount > 0 && (
                      <span className="text-[10px] text-muted-foreground">{loc.itemCount}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 位置 Locations */}
          <div>
            <div className="mb-1 px-2 text-[10px] font-semibold tracking-wider text-muted-foreground">
              位置 Locations
            </div>
            <div className="space-y-0.5">
              {externalLocations.map((loc) => {
                const active = section.kind === 'location' && section.locationId === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    data-testid={`sidebar-loc-${loc.id}`}
                    onClick={() => {
                      setSection({ kind: 'location', locationId: loc.id });
                      setParentId(null);
                      setSelectedId(null);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium transition-colors ${
                      active
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground hover:bg-surface-secondary'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <SpaceGlyph category={loc.category} />
                      <span className="truncate">{loc.name}</span>
                    </span>
                    <span className="rounded bg-surface-secondary px-1.5 py-0.5 text-[9px] text-muted-foreground">
                      只读
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                data-testid="sidebar-local-computer"
                onClick={() => {
                  setSection({ kind: 'local' });
                  setSelectedId(null);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium transition-colors ${
                  section.kind === 'local'
                    ? 'bg-accent text-accent-foreground'
                    : 'text-foreground hover:bg-surface-secondary'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Laptop className="h-4 w-4 text-slate-500" />
                  <span className="truncate">本地电脑</span>
                </span>
                {localMount && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" title="已授权目录" />
                )}
              </button>
            </div>
          </div>
        </nav>

        {/* Signed-in Employee Footer */}
        <div className="border-t border-border px-3 py-2.5 text-[11px]">
          <div className="truncate font-medium text-foreground">
            {userSummary?.displayName ?? '当前员工'}
          </div>
          <div className="truncate text-[10px] text-muted-foreground">
            {userSummary?.login ?? ''} · SWHI 统一认证
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-canvas">
        {/* Top Finder Toolbar */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4">
          {/* Breadcrumbs */}
          <div className="flex min-w-0 items-center gap-1 text-xs font-medium">
            {section.kind === 'local' ? (
              <>
                <button
                  type="button"
                  onClick={() => setLocalFolderPath('')}
                  className="rounded px-1.5 py-1 hover:bg-surface-secondary"
                >
                  本地电脑{localMount ? ` · ${localMount.rootName}` : ''}
                </button>
                {localFolderPath
                  .split('/')
                  .filter(Boolean)
                  .map((seg, idx, arr) => {
                    const targetPath = arr.slice(0, idx + 1).join('/');
                    return (
                      <React.Fragment key={targetPath}>
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                        <button
                          type="button"
                          onClick={() => setLocalFolderPath(targetPath)}
                          className="rounded px-1.5 py-1 hover:bg-surface-secondary"
                        >
                          {seg}
                        </button>
                      </React.Fragment>
                    );
                  })}
              </>
            ) : (
              breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb.id ?? 'root'}-${idx}`}>
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                  <button
                    type="button"
                    onClick={() => {
                      if (section.kind === 'location') {
                        setParentId(crumb.id);
                        setSelectedId(null);
                      }
                    }}
                    className={`truncate rounded px-1.5 py-1 transition-colors hover:bg-surface-secondary ${
                      idx === breadcrumbs.length - 1 ? 'font-semibold text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))
            )}
          </div>

          {/* Search, View Switcher, Actions */}
          <div className="flex items-center gap-2">
            <div className="relative hidden w-48 sm:block">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="搜索文件名…"
                className="h-8 w-full rounded-lg border border-input bg-surface-secondary pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
            </div>

            {section.kind !== 'local' && (
              <select
                aria-label="排序方式"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'name' | 'updated' | 'size')}
                className="hidden h-8 rounded-lg border border-border bg-surface px-2 text-xs text-foreground md:block"
              >
                <option value="name">按名称</option>
                <option value="updated">按更新时间</option>
                <option value="size">按大小</option>
              </select>
            )}

            <div className="flex items-center rounded-lg border border-border bg-surface-secondary p-0.5">
              {(
                [
                  { id: 'list', label: '列表', Icon: List },
                  { id: 'grid', label: '图标', Icon: LayoutGrid },
                  { id: 'split', label: '分栏', Icon: Columns },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  title={label}
                  onClick={() => setViewMode(id)}
                  className={`rounded-md p-1.5 transition-colors ${
                    viewMode === id
                      ? 'bg-surface text-primary shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>

            {section.kind === 'location' && currentLocation?.mode === 'external_ro' && (
              <button
                type="button"
                data-testid="nas-sync-button"
                disabled={syncingNas}
                onClick={() => void handleSyncNas(currentLocation.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium hover:bg-surface-secondary disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingNas ? 'animate-spin' : ''}`} />
                同步 NAS
              </button>
            )}

            {canWriteHere && (
              <>
                <button
                  type="button"
                  data-testid="btn-new-folder"
                  onClick={() => setFolderDialogOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium hover:bg-surface-secondary"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">新建文件夹</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-upload-file"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-white shadow-sm hover:opacity-90"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>上传</span>
                </button>
              </>
            )}

            {selectedNode && selectedNode.kind === 'file' && (
              <button
                type="button"
                data-testid="btn-quicklook"
                onClick={() => openRemotePreview(selectedNode)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/40 bg-accent px-2.5 text-xs font-medium text-accent-foreground hover:opacity-90"
              >
                <Eye className="h-3.5 w-3.5" />
                快速预览
              </button>
            )}
          </div>
        </header>

        {/* Body: Local Computer OR Remote VFS Listing (+ optional Split Inspector) */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <main className="min-w-0 flex-1 overflow-y-auto p-4">
            {dragOver && (
              <div className="mb-3 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-accent/60 py-6 text-xs font-medium text-accent-foreground">
                松开鼠标即可将文件流式上传到当前目录
              </div>
            )}

            {errorMsg && (
              <div className="mb-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-xs text-danger">
                {errorMsg}
              </div>
            )}

            {section.kind === 'local' ? (
              !localMount ? (
                <div className="mx-auto mt-12 flex max-w-lg flex-col items-center rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
                    <Laptop className="h-6 w-6" />
                  </div>
                  <h2 className="text-sm font-semibold text-foreground">访问本地电脑文件夹</h2>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    仅读取您主动授权的本地目录，支持直接 Quick Look 预览本地 PDF、图片、Markdown、CSV 与 JSON，
                    <strong className="text-foreground">文件原件不会上传到服务器</strong>。
                  </p>
                  <button
                    type="button"
                    data-testid="btn-authorize-local-dir"
                    onClick={() => void handleConnectLocalDirectory()}
                    className="mt-5 inline-flex h-9 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-medium text-white shadow-sm hover:opacity-90"
                  >
                    <FolderOpen className="h-4 w-4" />
                    {supportsNativeDirectoryPicker()
                      ? '授权打开本地文件夹（File System Access API）'
                      : '选择本地文件夹浏览（兼容模式 · 原件不上传）'}
                  </button>
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    {supportsNativeDirectoryPicker()
                      ? '当前浏览器支持原生目录句柄授权。'
                      : '当前为局域网 HTTP 或非 Chromium 浏览器，自动采用目录选择兼容模式。'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-2.5 text-xs">
                    <span className="text-muted-foreground">
                      已载入本地目录 <strong className="text-foreground">{localMount.rootName}</strong>（
                      {localMount.mode === 'fs_access_api' ? '原生目录授权' : '目录兼容视图'} · 原件保留在本地）
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleConnectLocalDirectory()}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      更换目录
                    </button>
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-surface-secondary text-[11px] text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">名称</th>
                          <th className="w-24 px-3 py-2.5 font-medium">来源</th>
                          <th className="w-24 px-3 py-2.5 font-medium">大小</th>
                          <th className="w-36 px-3 py-2.5 font-medium">修改时间</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {localVisibleEntries.map((entry) => (
                          <tr
                            key={entry.id}
                            onClick={() => setSelectedId(entry.id)}
                            onDoubleClick={() => openLocalPreview(entry)}
                            className={`cursor-pointer transition-colors ${
                              selectedId === entry.id
                                ? 'bg-accent text-accent-foreground'
                                : 'hover:bg-surface-secondary/70'
                            }`}
                          >
                            <td className="px-4 py-2.5 font-medium">
                              <div className="flex items-center gap-2.5">
                                <FileGlyph kind={entry.kind} extension={entry.extension} />
                                <span className="truncate">{entry.name}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-muted-foreground">本地</td>
                            <td className="px-3 py-2.5 font-mono text-muted-foreground">
                              {entry.kind === 'folder' ? '—' : formatBytes(entry.sizeBytes)}
                            </td>
                            <td className="px-3 py-2.5 text-muted-foreground">
                              {new Date(entry.updatedAt).toLocaleDateString('zh-CN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            ) : loading && nodes.length === 0 ? (
              <div className="flex h-48 items-center justify-center text-xs text-muted-foreground">
                正在加载文件列表…
              </div>
            ) : nodes.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-surface/60 text-center">
                <Folder className="h-9 w-9 text-muted-foreground/50" />
                <div className="text-sm font-medium text-foreground">当前目录为空</div>
                <div className="text-xs text-muted-foreground">
                  {canWriteHere ? '点击右上角「新建文件夹」或拖拽文件到此处上传' : '暂无匹配的文件资源'}
                </div>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {nodes.map((node) => {
                  const selected = selectedId === node.id;
                  return (
                    <div
                      key={node.id}
                      data-testid={`file-item-${node.name}`}
                      onClick={() => setSelectedId(node.id)}
                      onDoubleClick={() => openRemotePreview(node)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setSelectedId(node.id);
                        setContextMenu({
                          node,
                          x: Math.min(window.innerWidth - 200, e.clientX),
                          y: Math.min(window.innerHeight - 260, e.clientY),
                        });
                      }}
                      className={`group flex cursor-pointer flex-col items-center rounded-2xl border p-4 text-center transition-all ${
                        selected
                          ? 'border-primary bg-accent/80 shadow-sm'
                          : 'border-border bg-surface hover:border-input hover:shadow-sm'
                      }`}
                    >
                      <div className="relative mb-2.5 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-secondary">
                        <FileGlyph kind={node.kind} extension={node.extension} className="h-7 w-7" />
                        {node.isFavorite && (
                          <Star className="absolute -right-1 -top-1 h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        )}
                      </div>
                      <div className="w-full truncate text-xs font-medium text-foreground">{node.name}</div>
                      <div className="mt-1 text-[10px] text-muted-foreground">
                        {node.kind === 'folder' ? '文件夹' : formatBytes(node.sizeBytes)}
                        {node.readOnly ? ' · 只读' : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-surface-secondary text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">名称</th>
                      <th className="hidden w-28 px-3 py-2.5 font-medium md:table-cell">大小</th>
                      <th className="hidden w-28 px-3 py-2.5 font-medium lg:table-cell">类型 / 状态</th>
                      <th className="hidden w-36 px-3 py-2.5 font-medium sm:table-cell">更新时间</th>
                      <th className="w-28 px-3 py-2.5 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {nodes.map((node) => {
                      const selected = selectedId === node.id;
                      return (
                        <tr
                          key={node.id}
                          data-testid={`file-row-${node.name}`}
                          onClick={() => setSelectedId(node.id)}
                          onDoubleClick={() => openRemotePreview(node)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setSelectedId(node.id);
                            setContextMenu({
                              node,
                              x: Math.min(window.innerWidth - 200, e.clientX),
                              y: Math.min(window.innerHeight - 260, e.clientY),
                            });
                          }}
                          className={`cursor-pointer transition-colors ${
                            selected
                              ? 'bg-accent text-accent-foreground'
                              : 'hover:bg-surface-secondary/75'
                          }`}
                        >
                          <td className="px-4 py-2.5 font-medium">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <FileGlyph kind={node.kind} extension={node.extension} />
                              <span className="truncate">{node.name}</span>
                              {node.isFavorite && (
                                <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />
                              )}
                              {node.status === 'missing' && (
                                <span className="shrink-0 rounded bg-danger/15 px-1.5 py-0.5 text-[10px] text-danger">
                                  已移动或缺失
                                </span>
                              )}
                              {node.sharedBy && (
                                <span className="shrink-0 rounded bg-accent px-1.5 py-0.5 text-[10px] text-accent-foreground">
                                  来自 {node.sharedBy}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="hidden px-3 py-2.5 font-mono text-muted-foreground md:table-cell">
                            {node.kind === 'folder' ? '—' : formatBytes(node.sizeBytes)}
                          </td>
                          <td className="hidden px-3 py-2.5 text-muted-foreground lg:table-cell">
                            {node.kind === 'folder'
                              ? '文件夹'
                              : node.extension
                                ? node.extension.toUpperCase()
                                : '文件'}
                            {node.readOnly ? ' · 只读' : ''}
                          </td>
                          <td className="hidden px-3 py-2.5 text-muted-foreground sm:table-cell">
                            {new Date(node.updatedAt).toLocaleString('zh-CN', {
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td
                            className="px-3 py-2.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              {node.status === 'trashed' ? (
                                <>
                                  <button
                                    type="button"
                                    title="恢复"
                                    onClick={() => void handleRestore(node)}
                                    className="rounded-md p-1 text-primary hover:bg-surface-secondary"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="彻底删除"
                                    onClick={() => void handleTrashOrPurge(node, true)}
                                    className="rounded-md p-1 text-danger hover:bg-surface-secondary"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  {node.kind === 'file' && (
                                    <button
                                      type="button"
                                      title="快速预览 (Space)"
                                      onClick={() => openRemotePreview(node)}
                                      className="rounded-md p-1 text-muted-foreground hover:bg-surface-secondary hover:text-primary"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    title={node.isFavorite ? '取消收藏' : '收藏'}
                                    onClick={() => void handleToggleFavorite(node)}
                                    className="rounded-md p-1 text-muted-foreground hover:bg-surface-secondary hover:text-amber-500"
                                  >
                                    <Star
                                      className={`h-3.5 w-3.5 ${
                                        node.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                                      }`}
                                    />
                                  </button>
                                  {!node.readOnly && (
                                    <button
                                      type="button"
                                      title="移至回收站"
                                      onClick={() => void handleTrashOrPurge(node, false)}
                                      className="rounded-md p-1 text-muted-foreground hover:bg-surface-secondary hover:text-danger"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </main>

          {/* Right Split Inspector Column */}
          {viewMode === 'split' && selectedNode && (
            <aside className="hidden w-72 shrink-0 flex-col border-l border-border bg-surface p-4 text-xs lg:flex">
              <div className="flex flex-col items-center rounded-xl bg-surface-secondary p-5 text-center">
                <FileGlyph kind={selectedNode.kind} extension={selectedNode.extension} className="h-10 w-10" />
                <div className="mt-2.5 break-all font-semibold text-foreground">{selectedNode.name}</div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {selectedNode.kind === 'folder' ? '文件夹' : formatBytes(selectedNode.sizeBytes)}
                </div>
              </div>

              <dl className="mt-4 space-y-2.5 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">资源 ID</dt>
                  <dd className="truncate font-mono text-foreground">{selectedNode.resourceRef.resourceId}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">路径</dt>
                  <dd className="truncate font-mono text-foreground">{selectedNode.virtualPath}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">访问权限</dt>
                  <dd className="text-foreground">{selectedNode.readOnly ? '外部只读挂载' : '系统托管读写'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">处理器</dt>
                  <dd className="truncate text-foreground">
                    {selectedNode.kind === 'folder'
                      ? '目录浏览'
                      : resolveFileHandler(selectedNode.extension, selectedNode.mimeType)?.handler.label ?? '通用下载'}
                  </dd>
                </div>
              </dl>

              <div className="mt-auto space-y-2 pt-4">
                {selectedNode.kind === 'file' && (
                  <button
                    type="button"
                    onClick={() => openRemotePreview(selectedNode)}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-xs font-medium text-white"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    快速预览 (Space)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(JSON.stringify(selectedNode.resourceRef))
                      .then(() => showToast('已复制 ResourceRef'))
                      .catch(() => {});
                  }}
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-secondary text-xs font-medium text-foreground"
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制 ResourceRef
                </button>
              </div>
            </aside>
          )}
        </div>

        {/* Bottom Finder Status Bar */}
        <footer className="flex h-8 shrink-0 items-center justify-between border-t border-border bg-surface px-4 text-[11px] text-muted-foreground">
          <div>
            {section.kind === 'local'
              ? `${localVisibleEntries.length} 个本地项目`
              : `${total} 个项目${selectedNode ? ` · 已选「${selectedNode.name}」` : ''}`}
          </div>
          <div className="flex items-center gap-3">
            {section.kind === 'local' ? (
              <span>本地电脑 · 仅浏览器内读取，不上传原件</span>
            ) : currentLocation?.mode === 'external_ro' ? (
              <span className="flex items-center gap-1.5 text-success">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                企业 NAS 已连接 · 只读挂载
              </span>
            ) : (
              <span>SWHI-Managed · HTTP Range 流式传输已启用</span>
            )}
          </div>
        </footer>

        {/* Toast Banner */}
        {toast && (
          <div className="pointer-events-none fixed bottom-10 left-1/2 z-40 -translate-x-1/2 rounded-xl bg-foreground px-4 py-2 text-xs font-medium text-surface shadow-xl">
            {toast}
          </div>
        )}
      </div>

      {/* Right-click Context Menu */}
      {contextMenu && (
        <div
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-48 rounded-xl border border-border bg-surface p-1.5 text-xs text-foreground shadow-2xl"
        >
          {contextMenu.node.kind === 'file' && (
            <button
              type="button"
              onClick={() => {
                openRemotePreview(contextMenu.node);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-accent hover:text-accent-foreground"
            >
              <Eye className="h-3.5 w-3.5" />
              快速预览 (Space)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void handleToggleFavorite(contextMenu.node);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-accent hover:text-accent-foreground"
          >
            <Star className="h-3.5 w-3.5" />
            {contextMenu.node.isFavorite ? '取消收藏' : '加入收藏'}
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(JSON.stringify(contextMenu.node.resourceRef, null, 2))
                .then(() => showToast('已复制标准 ResourceRef'))
                .catch(() => {});
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-accent hover:text-accent-foreground"
          >
            <Copy className="h-3.5 w-3.5" />
            复制资源引用 (ResourceRef)
          </button>
          <button
            type="button"
            onClick={() => {
              setShareTarget(contextMenu.node);
              setShareLogin('');
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-accent hover:text-accent-foreground"
          >
            <Share2 className="h-3.5 w-3.5" />
            共享给同事…
          </button>
          {contextMenu.node.kind === 'file' && (
            <a
              href={getFileContentUrl(contextMenu.node.id, true)}
              download={contextMenu.node.name}
              onClick={() => setContextMenu(null)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-accent hover:text-accent-foreground"
            >
              <Download className="h-3.5 w-3.5" />
              下载到本地
            </a>
          )}
          {!contextMenu.node.readOnly && (
            <>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  setRenameTarget(contextMenu.node);
                  setRenameValue(contextMenu.node.name);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-accent hover:text-accent-foreground"
              >
                <Pencil className="h-3.5 w-3.5" />
                重命名…
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleTrashOrPurge(contextMenu.node, false);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-danger hover:bg-danger/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                移至回收站
              </button>
            </>
          )}
        </div>
      )}

      {/* New Folder Dialog */}
      {folderDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => setFolderDialogOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateFolderSubmit}
            className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-2xl"
          >
            <h2 className="text-sm font-semibold">新建文件夹</h2>
            <input
              autoFocus
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="输入文件夹名称"
              className="mt-3 h-9 w-full rounded-lg border border-input bg-surface-secondary px-3 text-xs focus:border-primary focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFolderDialogOpen(false)}
                className="h-8 rounded-lg border border-border px-3 text-xs hover:bg-surface-secondary"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-8 rounded-lg bg-primary px-3.5 text-xs font-medium text-white"
              >
                创建
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Dialog */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleRenameSubmit}
            className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-2xl"
          >
            <h2 className="text-sm font-semibold">重命名「{renameTarget.name}」</h2>
            <input
              autoFocus
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="mt-3 h-9 w-full rounded-lg border border-input bg-surface-secondary px-3 text-xs focus:border-primary focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="h-8 rounded-lg border border-border px-3 text-xs hover:bg-surface-secondary"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-8 rounded-lg bg-primary px-3.5 text-xs font-medium text-white"
              >
                保存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Share Dialog */}
      {shareTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => setShareTarget(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleShareSubmit}
            className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-2xl"
          >
            <h2 className="text-sm font-semibold">共享「{shareTarget.name}」</h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              输入同事登录账号，对方将在「与我共享」中看到该资源引用（单一权威源文件，不产生副本）。
            </p>
            <input
              autoFocus
              type="text"
              value={shareLogin}
              onChange={(e) => setShareLogin(e.target.value)}
              placeholder="例如：alice 或 bob"
              className="mt-3 h-9 w-full rounded-lg border border-input bg-surface-secondary px-3 text-xs focus:border-primary focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShareTarget(null)}
                className="h-8 rounded-lg border border-border px-3 text-xs hover:bg-surface-secondary"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-8 rounded-lg bg-primary px-3.5 text-xs font-medium text-white"
              >
                确认共享
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Look Modal */}
      <QuickLookModal target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
};
