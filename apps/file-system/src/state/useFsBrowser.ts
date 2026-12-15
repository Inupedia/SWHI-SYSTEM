import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DirModel,
  SelectionModel,
  ShelfStore,
  TabWorkspaceStore,
  compareFolders,
  parseSearchQuery,
  type CompareMark,
} from '@swhi/file-system-core';
import type { FsEntry, OpTask } from '@swhi/file-system-contracts';
import { createWebRuntimePorts, type WebFsRuntimePorts } from '@swhi/file-system-runtime';
import type { ResourceRef } from '@swhi/system-contracts';
import type { FsViewMode } from '@swhi/system-ui';
import { useLocalMounts } from '../hooks/useLocalMounts';
import { DirListCache } from '../lib/dirListCache';
import { filterEntries, formatBytes } from '../lib/format';
import {
  buildLocalMountFromFileList,
  detectLocalDirectoryMode,
  enrichLocalEntriesMeta,
  listLocalMountEntries,
  listVirtualLocalRoots,
  localAuthorizeCopy,
  localMountRootEntryId,
  localRelativeFromEntryId,
  mountIdFromLocalEntryId,
  pickLocalDirectoryNative,
} from '../lib/local-grants';

export interface FsOpTask extends OpTask {
  label: string;
}

export type BrowserSection =
  | 'home'
  | 'favorites'
  | 'trash'
  | 'personal'
  | 'project'
  | 'shared'
  | 'nas'
  | 'local';

export interface PathFrame {
  id: string | null;
  label: string;
}

export interface VisitFrame {
  section: BrowserSection;
  pathStack: PathFrame[];
  viewMode?: FsViewMode;
}

export interface RecentVisit {
  key: string;
  section: BrowserSection;
  folderId: string | null;
  label: string;
  locationKey: string;
}

export interface SpaceDescriptor {
  id?: string;
  key?: string;
  label?: string;
  kind?: string;
}

const LOCATION_FOR_SECTION: Partial<Record<BrowserSection, string>> = {
  personal: 'personal',
  project: 'project',
  shared: 'shared',
};

function sectionLabel(next: BrowserSection): string {
  const labels: Record<BrowserSection, string> = {
    home: '首页',
    favorites: '收藏',
    trash: '回收站',
    personal: '我的文件',
    project: '项目空间',
    shared: '与我共享',
    nas: '企业 NAS',
    local: '此电脑',
  };
  return labels[next];
}

function leafTitleFromPathLabel(pathLabel: string | undefined): string | undefined {
  if (!pathLabel) return undefined;
  return pathLabel.split(' / ').filter(Boolean).at(-1) || pathLabel || undefined;
}

function visitKey(frame: VisitFrame): string {
  const tip = frame.pathStack[frame.pathStack.length - 1];
  return `${frame.section}:${tip?.id ?? 'root'}`;
}

function resourceFor(entry: FsEntry, locationKey: string): ResourceRef | null {
  if (entry.kind === 'folder') return entry.resourceRef ?? null;
  return (
    entry.resourceRef ?? {
      resourceId: entry.id,
      kind: 'file',
      appId: 'filesystem.workspace',
      locationId: locationKey,
      name: entry.name,
      mimeType: entry.mimeType,
      sizeBytes: entry.sizeBytes,
    }
  );
}

export function useFsBrowser() {
  const ports: WebFsRuntimePorts = useMemo(() => createWebRuntimePorts({ apiBaseUrl: '' }), []);
  const [dirModel] = useState(() => new DirModel('personal'));
  const [dirCache] = useState(() => new DirListCache());
  const loadGen = useRef(0);
  /** After reveal navigates, select this entry once the target dir finishes loading. */
  const pendingSelectId = useRef<string | null>(null);
  const listLoadingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearListLoadingTimer = () => {
    if (listLoadingTimer.current != null) {
      clearTimeout(listLoadingTimer.current);
      listLoadingTimer.current = null;
    }
  };

  /** Delay skeleton 150ms to avoid flash on cached / fast navigations. */
  const beginListLoading = (hasCachedPaint: boolean) => {
    clearListLoadingTimer();
    if (hasCachedPaint) {
      setListLoading(false);
      return;
    }
    listLoadingTimer.current = setTimeout(() => {
      setListLoading(true);
      listLoadingTimer.current = null;
    }, 150);
  };

  const endListLoading = () => {
    clearListLoadingTimer();
    setListLoading(false);
  };
  const [shelf] = useState(() => new ShelfStore());
  const [selection] = useState(() => new SelectionModel());
  const [workspace] = useState(() => {
    const store = new TabWorkspaceStore();
    store.openTab('首页', {
      locationKey: 'personal',
      parentId: null,
      pathLabel: '首页',
      section: 'home',
      viewMode: 'details',
    });
    return store;
  });
  const [shelfTick, setShelfTick] = useState(0);
  const [selectionRev, setSelectionRev] = useState(0);
  const [workspaceTick, setWorkspaceTick] = useState(0);
  const bumpWorkspace = () => setWorkspaceTick((n) => n + 1);

  const [section, setSection] = useState<BrowserSection>('home');
  const [entries, setEntries] = useState<FsEntry[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [pathStack, setPathStack] = useState<PathFrame[]>([{ id: null, label: '首页' }]);
  const [viewMode, setViewMode] = useState<FsViewMode>('details');
  const [splitLocal, setSplitLocalRaw] = useState(false);
  const [syncBrowsing, setSyncBrowsing] = useState(false);
  const [compareActive, setCompareActive] = useState(false);
  const [rightSection, setRightSection] = useState<BrowserSection>('personal');
  const [rightPathStack, setRightPathStack] = useState<PathFrame[]>([
    { id: null, label: '我的文件' },
  ]);
  const [rightEntries, setRightEntries] = useState<FsEntry[]>([]);
  const [rightListLoading, setRightListLoading] = useState(false);
  const [rightListError, setRightListError] = useState<string | null>(null);
  const [rightViewMode, setRightViewMode] = useState<FsViewMode>('details');
  const [rightSelectedIds, setRightSelectedIds] = useState<Set<string>>(() => new Set());
  const [rightCursorId, setRightCursorId] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<{ mode: 'copy' | 'cut'; ids: string[] } | null>(
    null
  );
  const [millerStack, setMillerStack] = useState<{ id: string | null; label: string }[]>([
    { id: null, label: '根' },
  ]);
  const [millerColumns, setMillerColumns] = useState<
    { id: string; title: string; items: FsEntry[]; selectedId: string | null }[]
  >([]);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [searchDraft, setSearchDraft] = useState('');
  const [searchTokens, setSearchTokens] = useState<{ id: string; label: string }[]>([]);
  const [deleteIntent, setDeleteIntent] = useState<'unbind' | 'enterprise' | 'local' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [photoSrcById, setPhotoSrcById] = useState<Record<string, string>>({});
  const [spaces, setSpaces] = useState<SpaceDescriptor[]>([]);
  const [spacesError, setSpacesError] = useState<string | null>(null);
  const [recentVisits, setRecentVisits] = useState<RecentVisit[]>([]);
  const [opTasks, setOpTasks] = useState<FsOpTask[]>([]);
  const [serverHits, setServerHits] = useState<FsEntry[] | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const {
    mounts: localMounts,
    addMount,
    removeMount,
    clearAllMounts,
  } = useLocalMounts();
  const [localAuthorizeBusy, setLocalAuthorizeBusy] = useState(false);
  const localDirectoryMode = useMemo(() => detectLocalDirectoryMode(), []);
  const localAuthorizeUi = useMemo(() => localAuthorizeCopy(localDirectoryMode), [localDirectoryMode]);

  const [historyPast, setHistoryPast] = useState<VisitFrame[]>([]);
  const [historyFuture, setHistoryFuture] = useState<VisitFrame[]>([]);
  const skipHistoryPush = useRef(false);

  const currentParentId = pathStack[pathStack.length - 1]?.id ?? null;
  const rightParentId = rightPathStack[rightPathStack.length - 1]?.id ?? null;
  const locationKey = LOCATION_FOR_SECTION[section] ?? 'personal';
  const activeLocalMountId = currentParentId
    ? mountIdFromLocalEntryId(currentParentId)
    : null;
  const localMount =
    activeLocalMountId != null
      ? (localMounts.find((m) => m.id === activeLocalMountId) ?? null)
      : null;
  const browseable =
    section === 'personal' ||
    section === 'project' ||
    section === 'shared' ||
    section === 'trash' ||
    (section === 'local' && localMounts.length > 0);

  const bumpSelection = () => setSelectionRev((n) => n + 1);

  const pushOp = (task: FsOpTask) => setOpTasks((prev) => [task, ...prev].slice(0, 20));

  const rememberRecent = useCallback((frame: VisitFrame) => {
    if (frame.section === 'home' || frame.section === 'favorites') return;
    const tip = frame.pathStack[frame.pathStack.length - 1];
    const item: RecentVisit = {
      key: visitKey(frame),
      section: frame.section,
      folderId: tip?.id ?? null,
      label: tip?.label ?? sectionLabel(frame.section),
      locationKey: LOCATION_FOR_SECTION[frame.section] ?? 'personal',
    };
    setRecentVisits((prev) => {
      const next = [item, ...prev.filter((r) => r.key !== item.key)];
      return next.slice(0, 8);
    });
  }, []);

  const pushHistoryFrom = useCallback(
    (prevSection: BrowserSection, prevStack: PathFrame[], prevView: FsViewMode) => {
      if (skipHistoryPush.current) {
        skipHistoryPush.current = false;
        return;
      }
      const frame: VisitFrame = {
        section: prevSection,
        pathStack: prevStack.map((p) => ({ ...p })),
        viewMode: prevView,
      };
      setHistoryPast((past) => [...past, frame].slice(-40));
      setHistoryFuture([]);
      rememberRecent(frame);
    },
    [rememberRecent]
  );

  const applyVisit = useCallback(
    (frame: VisitFrame, opts?: { recordHistory?: boolean }) => {
      if (opts?.recordHistory !== false) {
        pushHistoryFrom(section, pathStack, viewMode);
      }
      setSection(frame.section);
      setPathStack(frame.pathStack.map((p) => ({ ...p })));
      if (frame.viewMode) setViewMode(frame.viewMode);
      selection.clear();
      bumpSelection();
      setPreviewUrl(null);
      setPreviewError(null);
    },
    [pathStack, pushHistoryFrom, section, selection, viewMode]
  );

  const loadDir = useCallback(
    async (parentId: string | null) => {
      if (section === 'home' || section === 'favorites' || section === 'nas') {
        setEntries([]);
        setListLoading(false);
        setListError(null);
        setServerHits(null);
        return;
      }
      if (section === 'local') {
        setServerHits(null);
        if (localMounts.length === 0) {
          setEntries([]);
          setListLoading(false);
          setListError(null);
          return;
        }
        /* Virtual 「本地电脑」 root — one folder per grant. */
        if (!parentId) {
          const nextEntries = listVirtualLocalRoots(localMounts);
          setEntries(nextEntries);
          setListLoading(false);
          setListError(null);
          const keep = [...selection.selectedIds].filter((id) =>
            nextEntries.some((e) => e.id === id)
          );
          if (keep.length === 0) selection.clear();
          else selection.selectAll(keep);
          bumpSelection();
          return;
        }
        const mountId = mountIdFromLocalEntryId(parentId);
        const mount = mountId ? localMounts.find((m) => m.id === mountId) : null;
        if (!mount) {
          setEntries([]);
          setListLoading(false);
          setListError('本地位置已移除或不可用');
          return;
        }
        const cacheKey = DirListCache.key(`local:${mount.id}`, parentId);
        const cached = dirCache.get(cacheKey);
        if (cached) {
          setEntries(cached.entries);
          setListError(null);
        } else {
          setListError(null);
        }
        beginListLoading(Boolean(cached));
        const gen = ++loadGen.current;
        try {
          const relative = localRelativeFromEntryId(parentId, mount.id);
          let nextEntries = await listLocalMountEntries(mount, relative, { light: true });
          if (gen !== loadGen.current) return;
          setEntries(nextEntries);
          dirCache.set(cacheKey, nextEntries);
          const pending = pendingSelectId.current;
          if (pending && nextEntries.some((e) => e.id === pending)) {
            selection.setCursor(pending, true);
            pendingSelectId.current = null;
          } else {
            const keep = [...selection.selectedIds].filter((id) =>
              nextEntries.some((e) => e.id === id)
            );
            if (keep.length === 0) selection.clear();
            else selection.selectAll(keep);
          }
          bumpSelection();
          endListLoading();
          if (mount.mode === 'native') {
            void enrichLocalEntriesMeta(mount, nextEntries).then((enriched) => {
              if (gen !== loadGen.current) return;
              setEntries(enriched);
              dirCache.set(cacheKey, enriched);
            });
          }
        } catch (err) {
          if (gen !== loadGen.current) return;
          if (!cached) setEntries([]);
          selection.clear();
          bumpSelection();
          const message = err instanceof Error ? err.message : '本地目录加载失败';
          setListError(
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? '需要重新授权此本地目录'
              : message
          );
          endListLoading();
        }
        return;
      }
      const cacheKey = DirListCache.key(section, parentId);
      const cached = dirCache.get(cacheKey);
      if (cached) {
        setEntries(cached.entries);
        setListError(null);
      } else {
        setListError(null);
      }
      beginListLoading(Boolean(cached));
      setServerHits(null);
      const gen = ++loadGen.current;
      try {
        if (section === 'trash') {
          const trashEntries = await ports.trash.list();
          if (gen !== loadGen.current) return;
          setEntries(trashEntries);
          dirCache.set(cacheKey, trashEntries);
          selection.clear();
          bumpSelection();
          endListLoading();
          return;
        }
        dirModel.locationKey = locationKey;
        const generation = dirModel.bumpGeneration();
        const snap = await ports.provider.listDir(locationKey, parentId, generation);
        if (gen !== loadGen.current) return;
        dirModel.applySnapshot(generation, snap.entries, snap.complete, snap.cached);
        const nextEntries = [...dirModel.entries];
        setEntries(nextEntries);
        dirCache.set(cacheKey, nextEntries);
        const keep = [...selection.selectedIds].filter((id) =>
          nextEntries.some((e) => e.id === id)
        );
        if (keep.length === 0) {
          selection.clear();
        } else {
          selection.selectAll(keep);
        }
        bumpSelection();
      } catch (err) {
        if (gen !== loadGen.current) return;
        if (!cached) setEntries([]);
        selection.clear();
        bumpSelection();
        setListError(err instanceof Error ? err.message : '目录加载失败');
      } finally {
        if (gen === loadGen.current) endListLoading();
      }
    },
    [dirCache, dirModel, localMounts, locationKey, ports.provider, ports.trash, section, selection]
  );

  /** Peek/list a folder for inspector preview — never mutates main pane state. */
  const listDirPreview = useCallback(
    async (parentId: string): Promise<FsEntry[]> => {
      if (section === 'local') {
        if (!parentId) {
          return listVirtualLocalRoots(localMounts);
        }
        const mountId = mountIdFromLocalEntryId(parentId);
        const mount = mountId ? localMounts.find((m) => m.id === mountId) : null;
        if (!mount) return [];
        const cacheKey = DirListCache.key(`local:${mount.id}`, parentId);
        const cached = dirCache.get(cacheKey);
        if (cached) return cached.entries;
        const relative = localRelativeFromEntryId(parentId, mount.id);
        const nextEntries = await listLocalMountEntries(mount, relative, { light: true });
        dirCache.set(cacheKey, nextEntries);
        return nextEntries;
      }
      if (section === 'trash' || section === 'home' || section === 'favorites') {
        return [];
      }
      const cacheKey = DirListCache.key(section, parentId);
      const cached = dirCache.get(cacheKey);
      if (cached) return cached.entries;
      const snap = await ports.provider.listDir(locationKey, parentId, Date.now());
      const nextEntries = snap.entries;
      dirCache.set(cacheKey, nextEntries);
      return nextEntries;
    },
    [dirCache, localMounts, locationKey, ports.provider, section]
  );

  useEffect(() => {
    void loadDir(currentParentId);
  }, [currentParentId, loadDir, section]);

  useEffect(() => {
    const pathLabel =
      pathStack.map((p) => p.label).join(' / ') || sectionLabel(section);
    workspace.updateActivePane(
      {
        locationKey: LOCATION_FOR_SECTION[section] ?? 'personal',
        parentId: currentParentId,
        pathLabel,
        section,
        viewMode,
      },
      'left'
    );
    bumpWorkspace();
  }, [currentParentId, pathStack, section, viewMode, workspace]);

  const loadRightDir = useCallback(
    async (parentId: string | null) => {
      const loc = LOCATION_FOR_SECTION[rightSection];
      if (!loc || rightSection === 'local' || rightSection === 'nas') {
        setRightEntries([]);
        setRightListLoading(false);
        setRightListError(null);
        return;
      }
      setRightListLoading(true);
      setRightListError(null);
      setRightSelectedIds(new Set());
      setRightCursorId(null);
      try {
        if (rightSection === 'trash') {
          setRightEntries(await ports.trash.list());
          return;
        }
        const snap = await ports.provider.listDir(loc, parentId, Date.now());
        setRightEntries(snap.entries);
      } catch (err) {
        setRightEntries([]);
        setRightListError(err instanceof Error ? err.message : '右侧目录加载失败');
      } finally {
        setRightListLoading(false);
      }
    },
    [ports.provider, ports.trash, rightSection]
  );

  useEffect(() => {
    if (!splitLocal) return;
    void loadRightDir(rightParentId);
  }, [loadRightDir, rightParentId, rightSection, splitLocal]);

  const setSplitLocal = useCallback(
    (value: boolean | ((prev: boolean) => boolean)) => {
      setSplitLocalRaw((prev) => {
        const next = typeof value === 'function' ? value(prev) : value;
        const tabId = workspace.activeTabId;
        if (tabId && next) {
          workspace.enableSplit(tabId, {
            locationKey: 'personal',
            parentId: null,
            pathLabel: '我的文件',
            section: 'personal',
            viewMode: 'details',
          });
          setRightSection('personal');
          setRightPathStack([{ id: null, label: '我的文件' }]);
          setRightViewMode('details');
        } else if (tabId && !next) {
          workspace.disableSplit(tabId);
        }
        bumpWorkspace();
        return next;
      });
    },
    [workspace]
  );

  const compareMarks: Map<string, CompareMark> = useMemo(() => {
    if (!splitLocal || !compareActive) return new Map();
    return compareFolders(entries, rightEntries);
  }, [compareActive, entries, rightEntries, splitLocal]);

  useEffect(() => {
    let cancelled = false;
    void ports.provider
      .listSpaces()
      .then((raw: unknown) => {
        if (cancelled) return;
        setSpaces(Array.isArray(raw) ? (raw as SpaceDescriptor[]) : []);
        setSpacesError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSpaces([]);
        setSpacesError(err instanceof Error ? err.message : '无法加载空间列表');
      });
    return () => {
      cancelled = true;
    };
  }, [ports.provider]);

  const ast = useMemo(() => {
    const raw = [searchDraft, ...searchTokens.map((t) => t.label)].join(' ').trim();
    return parseSearchQuery(raw);
  }, [searchDraft, searchTokens]);

  const visibleEntries = useMemo(() => {
    const source = serverHits ?? entries;
    return filterEntries(source, serverHits ? '' : ast.freeText, serverHits ? undefined : ast.ext);
  }, [entries, serverHits, ast.freeText, ast.ext]);

  const runServerSearch = useCallback(async () => {
    const q = [searchDraft, ...searchTokens.map((t) => t.label)].join(' ').trim();
    if (!q || q.length < 2) {
      setServerHits(null);
      return;
    }
    setSearchBusy(true);
    try {
      const hits = await ports.search.search(parseSearchQuery(q));
      setServerHits(hits);
    } catch (err) {
      setListError(err instanceof Error ? err.message : '搜索失败');
      setServerHits(null);
    } finally {
      setSearchBusy(false);
    }
  }, [ports.search, searchDraft, searchTokens]);

  const orderedIds = useMemo(() => visibleEntries.map((e) => e.id), [visibleEntries]);

  const selectedIds = useMemo(() => {
    void selectionRev;
    return selection.selectedIds;
  }, [selection, selectionRev]);

  const selectedEntries = useMemo(
    () => visibleEntries.filter((e) => selectedIds.has(e.id)),
    [visibleEntries, selectedIds]
  );

  const selectedEntry =
    selectedEntries.length === 1
      ? selectedEntries[0]!
      : selectedEntries.find((e) => e.id === selection.cursorId) ?? selectedEntries[0] ?? null;

  const selectedResource: ResourceRef | null = useMemo(() => {
    if (!selectedEntry) return null;
    return resourceFor(selectedEntry, locationKey);
  }, [selectedEntry, locationKey]);

  const selectedBytes = useMemo(
    () =>
      selectedEntries.reduce((sum, e) => sum + (e.kind === 'file' ? (e.sizeBytes ?? 0) : 0), 0),
    [selectedEntries]
  );

  const selectedSummary = useMemo(() => {
    const k = selectedEntries.length;
    if (k === 0) return '';
    if (k === 1) return selectedEntry?.name ?? '已选 1';
    return `已选 ${k} · ${formatBytes(selectedBytes)}`;
  }, [selectedBytes, selectedEntries.length, selectedEntry?.name]);

  // Preview URL for single file selection
  useEffect(() => {
    let cancelled = false;
    setPreviewUrl(null);
    setPreviewError(null);
    if (!selectedEntry || selectedEntry.kind === 'folder' || selectedEntries.length !== 1) {
      return;
    }
    const resourceId = selectedEntry.resourceRef?.resourceId ?? selectedEntry.id;
    void ports.preview
      .openEnterprise(resourceId)
      .then((res: { url: string }) => {
        if (cancelled) return;
        setPreviewUrl(res.url);
        if (selectedEntry.mimeType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(selectedEntry.name)) {
          setPhotoSrcById((prev) => ({ ...prev, [selectedEntry.id]: res.url }));
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPreviewError(err instanceof Error ? err.message : '预览不可用');
      });
    return () => {
      cancelled = true;
    };
  }, [ports.preview, selectedEntry, selectedEntries.length]);

  // Warm photo srcs for visible image entries (best-effort)
  useEffect(() => {
    if (viewMode !== 'photos' || !browseable) return;
    const images = visibleEntries.filter(
      (e) =>
        e.kind === 'file' &&
        (e.mimeType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(e.name))
    );
    let cancelled = false;
    void (async () => {
      for (const entry of images.slice(0, 24)) {
        if (cancelled || photoSrcById[entry.id]) continue;
        try {
          const res = await ports.preview.openEnterprise(entry.resourceRef?.resourceId ?? entry.id);
          if (cancelled) return;
          setPhotoSrcById((prev) => ({ ...prev, [entry.id]: res.url }));
        } catch {
          /* leave placeholder */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- warm once per folder listing
  }, [viewMode, browseable, currentParentId, visibleEntries.length]);

  const activateEntry = useCallback(
    (id: string, mode: 'replace' | 'toggle' | 'range') => {
      if (mode === 'toggle') selection.toggle(id);
      else if (mode === 'range') selection.selectRange(orderedIds, id);
      else selection.setCursor(id, true);
      bumpSelection();
    },
    [orderedIds, selection]
  );

  const setSelectedId = useCallback(
    (id: string | null) => {
      if (!id) {
        selection.clear();
      } else {
        selection.setCursor(id, true);
      }
      bumpSelection();
    },
    [selection]
  );

  const navigateToStack = useCallback(
    (nextSection: BrowserSection, nextStack: PathFrame[], options?: { viewMode?: FsViewMode }) => {
      /* Navigating from a pinned bookmark forks a working tab first. */
      if (workspace.activeTab?.pinned) {
        const pathLabel =
          pathStack.map((p) => p.label).join(' / ') || sectionLabel(section);
        const tabTitle = pathStack.at(-1)?.label ?? sectionLabel(section);
        workspace.openTab(tabTitle, {
          locationKey,
          parentId: currentParentId,
          pathLabel,
          section,
          viewMode,
        });
        bumpWorkspace();
      }
      pushHistoryFrom(section, pathStack, viewMode);
      setSection(nextSection);
      setPathStack(nextStack);
      if (options?.viewMode) setViewMode(options.viewMode);
      selection.clear();
      bumpSelection();
      setPreviewUrl(null);
      setPreviewError(null);
      rememberRecent({
        section: nextSection,
        pathStack: nextStack,
        viewMode: options?.viewMode ?? viewMode,
      });
    },
    [
      currentParentId,
      locationKey,
      pathStack,
      pushHistoryFrom,
      rememberRecent,
      section,
      selection,
      viewMode,
      workspace,
    ]
  );

  const openFolder = (entry: FsEntry) => {
    if (entry.kind !== 'folder') return;
    navigateToStack(section, [...pathStack, { id: entry.id, label: entry.name }]);
    if (syncBrowsing && splitLocal) {
      setRightSection(section);
      setRightPathStack([...pathStack, { id: entry.id, label: entry.name }]);
    }
  };

  const openLocationFolder = (
    next: BrowserSection,
    folder: { id: string; label: string },
    options?: { viewMode?: FsViewMode }
  ) => {
    navigateToStack(
      next,
      [
        { id: null, label: sectionLabel(next) },
        { id: folder.id, label: folder.label },
      ],
      options
    );
  };

  const goUp = () => {
    if (pathStack.length <= 1) return;
    navigateToStack(section, pathStack.slice(0, -1));
  };

  const selectSection = (next: BrowserSection) => {
    navigateToStack(next, [{ id: null, label: sectionLabel(next) }]);
  };

  const activatePathSegment = (index: number) => {
    if (index < 0 || index >= pathStack.length) return;
    if (index === pathStack.length - 1) return;
    navigateToStack(section, pathStack.slice(0, index + 1));
  };

  const goBack = () => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1]!;
    setHistoryPast((past) => past.slice(0, -1));
    setHistoryFuture((future) => [
      { section, pathStack: pathStack.map((p) => ({ ...p })), viewMode },
      ...future,
    ]);
    skipHistoryPush.current = true;
    setSection(previous.section);
    setPathStack(previous.pathStack.map((p) => ({ ...p })));
    if (previous.viewMode) setViewMode(previous.viewMode);
    selection.clear();
    bumpSelection();
  };

  const goForward = () => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0]!;
    setHistoryFuture((future) => future.slice(1));
    setHistoryPast((past) => [
      ...past,
      { section, pathStack: pathStack.map((p) => ({ ...p })), viewMode },
    ]);
    skipHistoryPush.current = true;
    setSection(next.section);
    setPathStack(next.pathStack.map((p) => ({ ...p })));
    if (next.viewMode) setViewMode(next.viewMode);
    selection.clear();
    bumpSelection();
  };

  const openRecent = (item: RecentVisit) => {
    if (item.folderId) {
      openLocationFolder(item.section, { id: item.folderId, label: item.label });
    } else {
      selectSection(item.section);
    }
  };

  const bumpShelf = () => setShelfTick((n) => n + 1);

  const addEntriesToShelf = (
    entries: readonly FsEntry[],
    opts?: { section?: typeof section; locationKey?: string }
  ) => {
    const srcSection = opts?.section ?? section;
    if (srcSection === 'trash') return;
    const loc = opts?.locationKey ?? LOCATION_FOR_SECTION[srcSection] ?? locationKey;

    for (const entry of entries) {
      if (srcSection === 'local') {
        /* resourceId = local:{mountId}:{relative} — locate hint, never an OS absolute path. */
        shelf.add({
          sourceKind: 'local_browser',
          displayName: entry.name,
          ref: {
            resourceId: entry.id,
            kind: entry.kind === 'folder' ? 'folder' : 'file',
            appId: 'filesystem.workspace',
            locationId: 'local',
            name: entry.name,
            mimeType: entry.mimeType,
            sizeBytes: entry.sizeBytes,
          },
          fingerprint: {
            sizeBytes: entry.sizeBytes ?? 0,
            digest: entry.id.length >= 8 ? entry.id.slice(0, 128) : `${entry.id}________`,
            algorithm: 'sha256-head-tail',
          },
        });
        continue;
      }
      const ref =
        entry.resourceRef ??
        (entry.kind === 'folder'
          ? null
          : {
              resourceId: entry.id,
              kind: 'file' as const,
              appId: 'filesystem.workspace',
              locationId: loc,
              name: entry.name,
              mimeType: entry.mimeType,
              sizeBytes: entry.sizeBytes,
            });
      if (!ref) continue;
      shelf.add({ sourceKind: 'enterprise', ref, displayName: entry.name });
    }
    bumpShelf();
  };

  const addSelectedToShelf = () => {
    addEntriesToShelf(selectedEntries);
  };

  const trashSelected = async () => {
    const ids = selectedEntries.map((e) => e.id);
    if (ids.length === 0) return;
    const result = await ports.trash.trash(ids);
    pushOp({
      id: crypto.randomUUID(),
      kind: 'trash',
      weight: 'Light',
      status: 'completed',
      progress: 1,
      label: `移入回收站 ${result.trashed.length} 项`,
    });
    selection.clear();
    bumpSelection();
    await loadDir(currentParentId);
  };

  const restoreSelected = async () => {
    const ids = selectedEntries.map((e) => e.id);
    if (ids.length === 0) return;
    const result = await ports.trash.restore(ids);
    pushOp({
      id: crypto.randomUUID(),
      kind: 'restore',
      weight: 'Light',
      status: 'completed',
      progress: 1,
      label: `恢复 ${result.restored.length} 项`,
    });
    selection.clear();
    bumpSelection();
    await loadDir(null);
  };

  const purgeSelected = async () => {
    const ids = selectedEntries.map((e) => e.id);
    if (ids.length === 0) return;
    const result = await ports.trash.purge(ids);
    pushOp({
      id: crypto.randomUUID(),
      kind: 'purge',
      weight: 'Light',
      status: 'completed',
      progress: 1,
      label: `永久删除 ${result.purged.length} 项`,
    });
    selection.clear();
    bumpSelection();
    await loadDir(null);
  };

  const uploadConfirmedFile = async (file: File) => {
    if (!(section === 'personal' || section === 'project' || section === 'shared')) {
      throw new Error('仅企业空间支持显式上传');
    }
    const result = await ports.uploads.create({
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      locationKey,
      parentId: currentParentId,
      confirmed: true,
    });
    pushOp({
      ...result.task,
      label: `上传 ${file.name}`,
    });
    await loadDir(currentParentId);
    return result;
  };

  const tabs = (() => {
    const mapped = workspace.tabs.map((t) => {
      const fullPath = t.panes[0]?.pathLabel ?? t.title;
      return {
        id: t.id,
        label: t.title,
        title: fullPath,
        pinned: t.pinned,
        closable: !t.pinned,
      };
    });
    /* Pinned first; preserve relative order within each group. */
    return [...mapped.filter((t) => t.pinned), ...mapped.filter((t) => !t.pinned)];
  })();
  const activeTabId = workspace.activeTabId;

  const openNewTab = () => {
    const pathLabel =
      pathStack.map((p) => p.label).join(' / ') || sectionLabel(section);
    const tabTitle = pathStack.at(-1)?.label ?? sectionLabel(section);
    workspace.openTab(tabTitle, {
      locationKey,
      parentId: currentParentId,
      pathLabel,
      section,
      viewMode,
    });
    bumpWorkspace();
  };

  const selectTab = (id: string) => {
    const tab = workspace.selectTab(id);
    bumpWorkspace();
    if (!tab) return;
    const pane = tab.panes[0];
    if (pane?.section) {
      const label =
        leafTitleFromPathLabel(pane.pathLabel) || pane.pathLabel || sectionLabel(pane.section as BrowserSection);
      applyVisit(
        {
          section: pane.section as BrowserSection,
          pathStack: [
            { id: null, label: sectionLabel(pane.section as BrowserSection) },
            ...(pane.parentId != null ? [{ id: pane.parentId, label }] : []),
          ],
          viewMode: (pane.viewMode as FsViewMode) || 'details',
        },
        { recordHistory: false }
      );
    }
    setSplitLocalRaw(tab.split.enabled);
    setSyncBrowsing(tab.split.syncBrowsing);
    setCompareActive(tab.split.compareActive);
    if (tab.split.enabled && tab.panes[1]) {
      const right = tab.panes[1];
      setRightSection((right.section as BrowserSection) || 'personal');
      setRightPathStack([{ id: right.parentId, label: right.pathLabel }]);
    }
  };

  const closeTab = (id: string) => {
    workspace.closeTab(id);
    bumpWorkspace();
    if (workspace.activeTabId) selectTab(workspace.activeTabId);
  };

  const pinTab = (id: string, pinned: boolean) => {
    workspace.setPinned(id, pinned);
    /* Pin = bookmark: freeze this tab; if it was active, open a working tab below and focus it. */
    if (pinned && workspace.activeTabId === id) {
      openNewTab();
      return;
    }
    bumpWorkspace();
  };

  const restoreClosedTab = () => {
    const tab = workspace.restoreClosed();
    bumpWorkspace();
    if (tab) selectTab(tab.id);
  };

  const cycleTab = (delta: number) => {
    const tab = workspace.cycleTab(delta);
    bumpWorkspace();
    if (tab) selectTab(tab.id);
  };

  const copySelected = () => {
    const ids = [...selection.selectedIds];
    if (ids.length === 0) return;
    setClipboard({ mode: 'copy', ids });
  };

  const cutSelected = () => {
    const ids = [...selection.selectedIds];
    if (ids.length === 0) return;
    setClipboard({ mode: 'cut', ids });
  };

  const pasteClipboard = async () => {
    if (!clipboard || !(section === 'personal' || section === 'project' || section === 'shared')) {
      return;
    }
    await ports.clipboard.paste({
      ids: clipboard.ids,
      locationKey,
      parentId: currentParentId,
      mode: clipboard.mode,
    });
    if (clipboard.mode === 'cut') setClipboard(null);
    await loadDir(currentParentId);
    if (splitLocal) await loadRightDir(rightParentId);
  };

  const renameSelected = async (name: string) => {
    const entry = selectedEntries[0];
    if (!entry || selectedEntries.length !== 1) return;
    await ports.nodes.rename(entry.id, name);
    await loadDir(currentParentId);
  };

  const renameEntryById = async (id: string, name: string) => {
    await ports.nodes.rename(id, name);
  };

  /** Arke-like multi rename: prompt each selected enterprise entry in order. */
  const batchRenameSelected = async () => {
    if (!(section === 'personal' || section === 'project' || section === 'shared')) return;
    const targets = selectedEntries.filter((e) => e.kind === 'file' || e.kind === 'folder');
    if (targets.length < 2) return;
    for (const entry of targets) {
      const next = window.prompt('重命名', entry.name);
      if (next == null) break;
      const trimmed = next.trim();
      if (!trimmed || trimmed === entry.name) continue;
      await renameEntryById(entry.id, trimmed);
    }
    await loadDir(currentParentId);
  };

  const openFolderInNewTab = (entry: FsEntry) => {
    if (entry.kind !== 'folder') return;
    const nextStack: PathFrame[] = [
      { id: null, label: sectionLabel(section) },
      { id: entry.id, label: entry.name },
    ];
    workspace.openTab(entry.name, {
      locationKey: LOCATION_FOR_SECTION[section] ?? locationKey,
      parentId: entry.id,
      pathLabel: nextStack.map((p) => p.label).join(' / '),
      section,
      viewMode,
    });
    bumpWorkspace();
    applyVisit(
      { section, pathStack: nextStack, viewMode },
      { recordHistory: false }
    );
  };

  const openFolderInSplit = (entry: FsEntry) => {
    if (entry.kind !== 'folder') return;
    setSplitLocal(true);
    setRightSection(section);
    setRightPathStack([
      { id: null, label: sectionLabel(section) },
      { id: entry.id, label: entry.name },
    ]);
    setRightSelectedIds(new Set());
    setRightCursorId(null);
  };

  const pasteToPeer = async (mode: 'copy' | 'cut') => {
    const ids = [...selection.selectedIds];
    if (ids.length === 0) return;
    if (!splitLocal) {
      setSplitLocal(true);
      return;
    }
    const peerLoc = LOCATION_FOR_SECTION[rightSection];
    if (!peerLoc) return;
    if (!(section === 'personal' || section === 'project' || section === 'shared')) return;
    await ports.clipboard.paste({
      ids,
      locationKey: peerLoc,
      parentId: rightParentId,
      mode,
    });
    await loadDir(currentParentId);
    await loadRightDir(rightParentId);
  };

  const copyToPeer = () => void pasteToPeer('copy');
  const moveToPeer = () => void pasteToPeer('cut');

  const copySelectedResourceRef = async () => {
    const ref = selectedResource;
    if (!ref) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(ref));
    } catch {
      /* clipboard may be blocked outside secure gesture */
    }
  };

  const downloadSelected = async () => {
    const files = selectedEntries.filter((e) => e.kind === 'file');
    for (const entry of files) {
      try {
        const { url } = await ports.preview.openEnterprise(entry.id);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = entry.name;
        anchor.rel = 'noopener';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } catch {
        /* skip failed downloads */
      }
    }
  };

  const clearNavHistory = () => {
    setHistoryPast([]);
    setHistoryFuture([]);
  };

  const revealShelfItem = (bindingId: string) => {
    const item = shelf.list().find((i) => i.bindingId === bindingId);
    if (!item) return;

    if (item.sourceKind === 'local_browser' || item.sourceKind === 'local_native') {
      const entryId = item.ref?.resourceId ?? item.fingerprint?.digest;
      if (!entryId || !entryId.startsWith('local:')) return;
      const mountId = mountIdFromLocalEntryId(entryId);
      if (!mountId || !localMounts.some((m) => m.id === mountId)) {
        shelf.markMissing(bindingId);
        bumpShelf();
        return;
      }
      const relative = localRelativeFromEntryId(entryId, mountId);
      const mount = localMounts.find((m) => m.id === mountId)!;
      const isFolder = item.ref?.kind === 'folder' || relative === '';
      if (isFolder) {
        const stack: PathFrame[] = [{ id: null, label: sectionLabel('local') }];
        if (relative === '') {
          stack.push({ id: entryId, label: item.displayName || mount.rootName });
        } else {
          stack.push({ id: localMountRootEntryId(mountId), label: mount.rootName });
          const segments = relative.split('/').filter(Boolean);
          let acc = '';
          for (let i = 0; i < segments.length; i++) {
            acc = acc ? `${acc}/${segments[i]}` : segments[i]!;
            const id = `local:${mountId}:${acc}`;
            const label =
              i === segments.length - 1
                ? item.displayName || segments[i]!
                : segments[i]!;
            stack.push({ id, label });
          }
        }
        navigateToStack('local', stack);
        return;
      }
      /* File: open parent folder and select the file. */
      const parentRel = relative.includes('/')
        ? relative.slice(0, relative.lastIndexOf('/'))
        : '';
      const parentId = `local:${mountId}:${parentRel}`;
      const stack: PathFrame[] = [
        { id: null, label: sectionLabel('local') },
        { id: localMountRootEntryId(mountId), label: mount.rootName },
      ];
      if (parentRel) {
        const segments = parentRel.split('/').filter(Boolean);
        let acc = '';
        for (const seg of segments) {
          acc = acc ? `${acc}/${seg}` : seg;
          stack.push({ id: `local:${mountId}:${acc}`, label: seg });
        }
      }
      pendingSelectId.current = entryId;
      navigateToStack('local', stack);
      return;
    }

    const ref = item.ref;
    if (!ref) return;
    const loc = ref.locationId;
    const nextSection: BrowserSection =
      loc === 'project' || loc === 'shared' || loc === 'personal' ? loc : 'personal';
    if (ref.kind === 'folder') {
      openLocationFolder(nextSection, { id: ref.resourceId, label: ref.name || '文件夹' });
      return;
    }
    selectSection(nextSection);
  };

  const openRightFolder = (entry: FsEntry) => {
    if (entry.kind !== 'folder') return;
    setRightPathStack((stack) => [...stack, { id: entry.id, label: entry.name }]);
    setRightSelectedIds(new Set());
    setRightCursorId(null);
  };

  const goRightUp = () => {
    setRightPathStack((stack) => (stack.length > 1 ? stack.slice(0, -1) : stack));
    setRightSelectedIds(new Set());
    setRightCursorId(null);
  };

  const activateRightPathSegment = (index: number) => {
    setRightPathStack((stack) => {
      if (index < 0 || index >= stack.length - 1) return stack;
      return stack.slice(0, index + 1);
    });
    setRightSelectedIds(new Set());
    setRightCursorId(null);
  };

  const activateRightEntry = useCallback(
    (id: string, mode: 'replace' | 'toggle' | 'range') => {
      const ordered = rightEntries.map((e) => e.id);
      setRightSelectedIds((prev) => {
        const next = new Set(prev);
        if (mode === 'toggle') {
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        }
        if (mode === 'range' && rightCursorId) {
          const a = ordered.indexOf(rightCursorId);
          const b = ordered.indexOf(id);
          if (a >= 0 && b >= 0) {
            const [lo, hi] = a < b ? [a, b] : [b, a];
            for (let i = lo; i <= hi; i++) next.add(ordered[i]!);
            return next;
          }
        }
        return new Set([id]);
      });
      setRightCursorId(id);
    },
    [rightCursorId, rightEntries]
  );

  const rightSelectedEntries = useMemo(
    () => rightEntries.filter((e) => rightSelectedIds.has(e.id)),
    [rightEntries, rightSelectedIds]
  );

  const rightSelectedSummary = useMemo(() => {
    const k = rightSelectedEntries.length;
    if (k === 0) return '';
    if (k === 1) return rightSelectedEntries[0]?.name ?? '已选 1';
    const bytes = rightSelectedEntries.reduce(
      (sum, e) => sum + (e.kind === 'file' ? (e.sizeBytes ?? 0) : 0),
      0
    );
    return `已选 ${k} · ${formatBytes(bytes)}`;
  }, [rightSelectedEntries]);

  const syncOpenFolderFollow = (entry: FsEntry) => {
    if (!syncBrowsing || !splitLocal || entry.kind !== 'folder') return;
    setRightSection(section);
    setRightPathStack([...pathStack, { id: entry.id, label: entry.name }]);
  };

  const refreshMiller = useCallback(async () => {
    if (viewMode !== 'columns' || !browseable) {
      setMillerColumns([]);
      return;
    }
    const loc = locationKey;
    const cols: { id: string; title: string; items: FsEntry[]; selectedId: string | null }[] = [];
    for (let i = 0; i < millerStack.length; i++) {
      const frame = millerStack[i]!;
      const selectedChild = millerStack[i + 1]?.id ?? null;
      try {
        const snap =
          section === 'trash'
            ? { entries: await ports.trash.list() }
            : await ports.provider.listDir(loc, frame.id, Date.now() + i);
        cols.push({
          id: `col-${frame.id ?? 'root'}-${i}`,
          title: frame.label,
          items: snap.entries,
          selectedId: selectedChild,
        });
      } catch {
        cols.push({
          id: `col-${frame.id ?? 'root'}-${i}`,
          title: frame.label,
          items: [],
          selectedId: selectedChild,
        });
      }
    }
    setMillerColumns(cols);
  }, [browseable, locationKey, millerStack, ports.provider, ports.trash, section, viewMode]);

  useEffect(() => {
    void refreshMiller();
  }, [refreshMiller]);

  useEffect(() => {
    if (viewMode === 'columns') {
      setMillerStack([{ id: currentParentId, label: pathStack.at(-1)?.label ?? '根' }]);
    }
  }, [currentParentId, pathStack, viewMode]);

  const selectAllEntries = () => {
    selection.selectAll(visibleEntries.map((e) => e.id));
    bumpSelection();
  };

  const applyLocalMount = useCallback(
    async (mount: Parameters<typeof addMount>[0]) => {
      await addMount(mount);
      navigateToStack('local', [
        { id: null, label: sectionLabel('local') },
        { id: localMountRootEntryId(mount.id), label: mount.rootName },
      ]);
    },
    [addMount, navigateToStack]
  );

  const authorizeLocalNative = useCallback(async () => {
    setLocalAuthorizeBusy(true);
    setListError(null);
    try {
      const mount = await pickLocalDirectoryNative();
      await applyLocalMount(mount);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setListError(err instanceof Error ? err.message : '本地目录授权失败');
    } finally {
      setLocalAuthorizeBusy(false);
    }
  }, [applyLocalMount]);

  const authorizeLocalFromFileList = useCallback(
    (fileList: FileList | null) => {
      if (!fileList?.length) return;
      const mount = buildLocalMountFromFileList(fileList);
      if (!mount) {
        setListError('未选择有效目录');
        return;
      }
      void applyLocalMount(mount);
    },
    [applyLocalMount]
  );

  const removeLocalMount = useCallback(
    async (mountId: string) => {
      await removeMount(mountId);
      const underRemoved =
        currentParentId != null && mountIdFromLocalEntryId(currentParentId) === mountId;
      if (underRemoved || section === 'local') {
        navigateToStack('local', [{ id: null, label: sectionLabel('local') }]);
      }
    },
    [currentParentId, navigateToStack, removeMount, section]
  );

  const clearLocalMount = useCallback(async () => {
    await clearAllMounts();
    setEntries([]);
    navigateToStack('local', [{ id: null, label: sectionLabel('local') }]);
  }, [clearAllMounts, navigateToStack]);

  const millerSelect = (columnIndex: number, itemId: string) => {
    const col = millerColumns[columnIndex];
    const item = col?.items.find((e) => e.id === itemId);
    if (!item) return;
    selection.setCursor(itemId, true);
    bumpSelection();
    if (item.kind === 'folder') {
      setMillerStack((stack) => [
        ...stack.slice(0, columnIndex + 1),
        { id: item.id, label: item.name },
      ]);
    } else {
      setMillerStack((stack) => stack.slice(0, columnIndex + 1));
    }
  };

  const historyMenuItems = useMemo(
    () =>
      [...historyPast]
        .reverse()
        .slice(0, 12)
        .map((frame, index) => ({
          id: `hist-${index}-${visitKey(frame)}`,
          label: frame.pathStack.map((p) => p.label).join(' / '),
          frame,
        })),
    [historyPast]
  );

  return {
    ports,
    shelf,
    shelfTick,
    bumpShelf,
    section,
    selectSection,
    entries: visibleEntries,
    allEntries: entries,
    listLoading,
    listError,
    selectedId: selection.cursorId,
    selectedIds,
    selectedEntries,
    setSelectedId,
    activateEntry,
    selectedEntry,
    selectedResource,
    selectedSummary,
    selectedBytes,
    selectionCount: selectedEntries.length,
    pathStack,
    currentParentId,
    locationKey,
    viewMode,
    setViewMode,
    splitLocal,
    setSplitLocal,
    syncBrowsing,
    setSyncBrowsing: (v: boolean) => {
      setSyncBrowsing(v);
      if (workspace.activeTabId) {
        workspace.setSplitFlags(workspace.activeTabId, { syncBrowsing: v });
        bumpWorkspace();
      }
    },
    compareActive,
    setCompareActive: (v: boolean) => {
      setCompareActive(v);
      if (workspace.activeTabId) {
        workspace.setSplitFlags(workspace.activeTabId, { compareActive: v });
        bumpWorkspace();
      }
    },
    compareMarks,
    rightSection,
    rightPathStack,
    rightEntries,
    rightListLoading,
    rightListError,
    rightViewMode,
    setRightViewMode,
    rightSelectedIds,
    clearRightSelection: () => {
      setRightSelectedIds(new Set());
      setRightCursorId(null);
    },
    rightSelectionCount: rightSelectedEntries.length,
    rightSelectedSummary,
    activateRightEntry,
    openRightFolder,
    goRightUp,
    activateRightPathSegment,
    loadRightDir,
    rightParentId,
    inspectorOpen,
    setInspectorOpen,
    searchDraft,
    setSearchDraft,
    searchTokens,
    setSearchTokens,
    deleteIntent,
    setDeleteIntent,
    tabs,
    activeTabId,
    openNewTab,
    selectTab,
    closeTab,
    pinTab,
    restoreClosedTab,
    cycleTab,
    workspaceTick,
    loadDir,
    listDirPreview,
    openFolder,
    openLocationFolder,
    goUp,
    goBack,
    goForward,
    canGoBack: historyPast.length > 0,
    canGoForward: historyFuture.length > 0,
    canGoUp: pathStack.length > 1,
    activatePathSegment,
    addSelectedToShelf,
    addEntriesToShelf,
    previewUrl,
    previewError,
    photoSrcById,
    recentVisits,
    openRecent,
    spaces,
    spacesError,
    browseable,
    applyVisit,
    opTasks,
    clearFinishedOps: () =>
      setOpTasks((prev) => prev.filter((t) => t.status !== 'completed' && t.status !== 'failed')),
    trashSelected,
    restoreSelected,
    purgeSelected,
    uploadConfirmedFile,
    runServerSearch,
    serverHits,
    searchBusy,
    clearServerSearch: () => setServerHits(null),
    historyMenuItems,
    historyPast,
    clipboard,
    copySelected,
    cutSelected,
    pasteClipboard,
    renameSelected,
    batchRenameSelected,
    openFolderInNewTab,
    openFolderInSplit,
    copyToPeer,
    moveToPeer,
    copySelectedResourceRef,
    downloadSelected,
    clearNavHistory,
    revealShelfItem,
    millerColumns,
    millerSelect,
    selectAllEntries,
    syncOpenFolderFollow,
    localMount,
    localMounts,
    localDirectoryMode,
    localAuthorizeUi,
    localAuthorizeBusy,
    authorizeLocalNative,
    authorizeLocalFromFileList,
    removeLocalMount,
    clearLocalMount,
    openEnterprisePreview: (resourceId: string) => ports.preview.openEnterprise(resourceId),
  };
}

export type FsBrowserState = ReturnType<typeof useFsBrowser>;
