import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppId, GrantedApp } from '@swhi/system-contracts';
import {
  AnimatePresence, EASE_APPLE, EASE_LAUNCHPAD, MOTION_DURATIONS, REDUCED_OPACITY_TRANSITION,
  SPRING_POPOVER, SPRING_REFLOW, motion, motionTransitions, pickTransition,
} from '@swhi/system-ui/motion';
import { selectGrantedApps } from '@swhi/system-core';
import {
  AppIcon, Button, ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger, GlassSearchField,
  SortableItem, SortableList, resolveSurfaceOpener, useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { ThemeMenubarEmblemBadge } from '@swhi/system-ui/desktop-themes';
import { ChevronLeft, ChevronRight, LayoutGrid, Pin, PinOff, RefreshCw } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useModalFocusTrap } from '../desktop/useModalFocusTrap';
import {
  buildLaunchpadSections,
  computeLaunchpadGrid,
  computeLaunchpadGridMaxWidth,
  estimateInitialLaunchpadGrid,
  LAUNCHPAD_TILE_WIDTH,
  LAUNCHPAD_TRUST_LABEL,
} from './launchpad-groups';

export const LaunchpadOverlay: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.activeOverlay === 'launchpad');
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const frameMascotEnabled = useWorkspaceSnapshot((s) => s.preferences.immersion.frameMascotEnabled);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const catalog = useSystemSelector((s) => s.catalog);
  const windows = useSystemSelector((s) => s.windows);
  const pinnedIds = useWorkspaceSnapshot((s) => s.preferences.dock.pinnedAppIds);
  const appOrder = useWorkspaceSnapshot((s) => s.preferences.launchpad.appOrder);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const reduceTransparency = useWorkspaceSnapshot(
    (s) => s.preferences.accessibility.reduceTransparency || s.preferences.material === 'solid'
  );
  const catalogError = useWorkspaceSnapshot((s) => s.catalogError);

  const [query, setQuery] = useState('');
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);
  const [page, setPage] = useState(0);
  const [pageDirection, setPageDirection] = useState<1 | -1>(1);
  const [launchCounts, setLaunchCounts] = useState<Record<string, number>>({});
  const [grid, setGrid] = useState(() =>
    typeof window !== 'undefined'
      ? estimateInitialLaunchpadGrid(window.innerWidth, window.innerHeight)
      : { cols: 6, rows: 3 }
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const launchedAppRef = useRef(false);
  const lastWheelTurnRef = useRef(0);
  useModalFocusTrap(open, rootRef);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const stage = stageRef.current;
    const updateFromRect = (width: number, height: number) => {
      if (width <= 0 || height <= 0) return;
      const next = computeLaunchpadGrid(width, height);
      setGrid((prev) => (prev.cols === next.cols && prev.rows === next.rows ? prev : next));
    };
    if (stage) {
      const style = window.getComputedStyle(stage);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      updateFromRect(stage.clientWidth - padX, stage.clientHeight - padY);
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver((entries) => {
          const entry = entries[0];
          if (!entry) return;
          updateFromRect(entry.contentRect.width, entry.contentRect.height);
        });
        observer.observe(stage);
        return () => observer.disconnect();
      }
    }
    const onResize = () => setGrid(estimateInitialLaunchpadGrid(window.innerWidth, window.innerHeight));
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [open]);

  const grantedApps = useMemo(
    () =>
      selectGrantedApps({
        catalog,
        instances: {},
        windows: {},
        focusedWindowId: null,
        nextZIndex: 20,
        workArea: core.getState().workArea,
        activeOverlay: 'launchpad',
        settingsOpen: false,
        settingsMinimized: false,
        activeContext: null,
        windowCommands: {},
      }),
    [catalog, core]
  );

  const recentIds = useMemo(() => {
    const ids: AppId[] = [];
    for (const win of Object.values(windows).sort((a, b) => b.zIndex - a.zIndex)) {
      if (!ids.includes(win.appId)) ids.push(win.appId);
    }
    return ids;
  }, [windows]);

  const frequentIds = useMemo(
    () =>
      Object.entries(launchCounts)
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id as AppId),
    [launchCounts]
  );

  const orderedApps = useMemo(() => {
    const sections = buildLaunchpadSections(grantedApps, pinnedIds, recentIds, frequentIds, appOrder);
    const defaultOrdered = sections.flatMap((section) => section.apps);
    if (appOrder.length === 0) return defaultOrdered;
    const rank = new Map<AppId, number>();
    appOrder.forEach((id, idx) => rank.set(id, idx));
    return [...defaultOrdered].sort((a, b) => {
      const ra = rank.get(a.manifest.id) ?? Number.MAX_SAFE_INTEGER;
      const rb = rank.get(b.manifest.id) ?? Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }, [grantedApps, pinnedIds, recentIds, frequentIds, appOrder]);

  const searching = query.trim().length > 0;
  const displayApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orderedApps;
    return orderedApps.filter((entry) => {
      const m = entry.manifest;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [orderedApps, query]);

  const pageSize = grid.cols * grid.rows;
  const totalPages = Math.max(1, Math.ceil(displayApps.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageStart = safePage * pageSize;
  const pageItems = displayApps.slice(pageStart, pageStart + pageSize);

  useEffect(() => {
    if (page > totalPages - 1) {
      setPage(Math.max(0, totalPages - 1));
    }
  }, [page, totalPages]);

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
      if (clamped === safePage) return;
      setPageDirection(clamped > safePage ? 1 : -1);
      setPage(clamped);
    },
    [safePage, totalPages]
  );

  const handlePageReorder = useCallback(
    (nextPageIds: string[]) => {
      workspace.updatePreferences((prev) => {
        const allIds = orderedApps.map((entry) => entry.manifest.id);
        const updated = [...allIds];
        updated.splice(pageStart, nextPageIds.length, ...nextPageIds);
        const deduped = Array.from(new Set(updated));
        return {
          ...prev,
          launchpad: {
            ...prev.launchpad,
            appOrder: deduped.slice(0, 100),
          },
        };
      });
    },
    [workspace, orderedApps, pageStart]
  );

  const openApp = useCallback(
    (id: AppId) => {
      launchedAppRef.current = true;
      setLaunchCounts((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
      core.launchApp(id);
    },
    [core]
  );

  useEffect(() => {
    if (!open) return;
    launchedAppRef.current = false;
    const root = rootRef.current;
    const previous = resolveSurfaceOpener(root, '[aria-controls="launchpad-overlay"]');
    setQuery('');
    setPage(0);
    setPageDirection(1);
    const id = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => {
      window.clearTimeout(id);
      if (!launchedAppRef.current && previous?.isConnected) {
        previous.focus({ preventScroll: true });
      } else if (
        document.activeElement instanceof HTMLElement &&
        root?.contains(document.activeElement)
      ) {
        document.activeElement.blur();
      }
    };
  }, [open, core]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        core.setOverlay('none');
        return;
      }
      if (e.key === 'Enter' && document.activeElement === inputRef.current && pageItems.length > 0) {
        e.preventDefault();
        openApp(pageItems[0]!.manifest.id);
        return;
      }
      const editingSearchText = document.activeElement === inputRef.current && query.length > 0;
      const focusedTile =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.closest<HTMLButtonElement>('[data-launchpad-tile-index]')
          : null;
      if (focusedTile && !editingSearchText && pageItems.length > 0) {
        const idx = Number(focusedTile.dataset.launchpadTileIndex);
        if (Number.isFinite(idx)) {
          let nextIdx: number | null = null;
          if (e.key === 'ArrowRight') nextIdx = idx + 1;
          else if (e.key === 'ArrowLeft') nextIdx = idx - 1;
          else if (e.key === 'ArrowDown') nextIdx = Math.min(pageItems.length - 1, idx + grid.cols);
          else if (e.key === 'ArrowUp') nextIdx = Math.max(0, idx - grid.cols);
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = pageItems.length - 1;

          if (nextIdx !== null) {
            e.preventDefault();
            if (nextIdx >= pageItems.length && safePage < totalPages - 1) {
              goToPage(safePage + 1);
              return;
            }
            if (nextIdx < 0 && safePage > 0) {
              goToPage(safePage - 1);
              return;
            }
            const clamped = Math.max(0, Math.min(pageItems.length - 1, nextIdx));
            rootRef.current
              ?.querySelector<HTMLButtonElement>(`[data-launchpad-tile-index="${clamped}"]`)
              ?.focus();
            return;
          }
        }
      }
      if (totalPages > 1) {
        if (e.key === 'PageRight' || e.key === 'PageDown' || (!editingSearchText && e.key === 'ArrowRight')) {
          e.preventDefault();
          goToPage(safePage + 1);
          return;
        }
        if (e.key === 'PageLeft' || e.key === 'PageUp' || (!editingSearchText && e.key === 'ArrowLeft')) {
          e.preventDefault();
          goToPage(safePage - 1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, core, pageItems, openApp, totalPages, safePage, goToPage, query.length, grid.cols]);

  const handleRefreshCatalog = useCallback(async () => {
    if (refreshingCatalog) return;
    setRefreshingCatalog(true);
    try {
      await workspace.refreshCatalog();
    } finally {
      setRefreshingCatalog(false);
    }
  }, [refreshingCatalog, workspace]);

  const handleBackgroundClick = (e: React.MouseEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('button, input, a, [role="button"]')) return;
    core.setOverlay('none');
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (totalPages <= 1) return;
    const primaryDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(primaryDelta) < 28) return;
    const now = performance.now();
    if (now - lastWheelTurnRef.current < 360) return;
    lastWheelTurnRef.current = now;
    if (primaryDelta > 0 && safePage < totalPages - 1) {
      goToPage(safePage + 1);
    } else if (primaryDelta < 0 && safePage > 0) {
      goToPage(safePage - 1);
    }
  };

  const sortable = !searching && pageItems.length > 1;
  const pageIds = pageItems.map((entry) => entry.manifest.id);
  const pageItemById = useMemo(() => {
    const map = new Map<string, GrantedApp>();
    for (const entry of pageItems) {
      map.set(entry.manifest.id, entry);
    }
    return map;
  }, [pageItems]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="launchpad-root"
          ref={rootRef}
          id="launchpad-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="启动台"
          tabIndex={-1}
          data-testid="launchpad-overlay"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 1,
            pointerEvents: 'none',
            transition: { duration: reduceMotion ? 0.08 : MOTION_DURATIONS.close },
          }}
          onWheel={handleWheel}
          className="fixed inset-0 z-[var(--z-launchpad)] overflow-hidden text-white"
        >
          {/* Layer 1: Pure opacity-only progressive blur backdrop (zero frame-1 stall) */}
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                : { opacity: 0, transition: motionTransitions.dismiss }
            }
            transition={pickTransition(reduceMotion, { duration: 0.28, ease: EASE_APPLE })}
            onClick={() => core.setOverlay('none')}
            className="absolute inset-0"
            style={{
              background: reduceTransparency ? 'rgba(8, 12, 22, 0.88)' : 'rgba(8, 12, 22, 0.52)',
              WebkitBackdropFilter: reduceTransparency ? 'none' : 'blur(34px) saturate(170%)',
              backdropFilter: reduceTransparency ? 'none' : 'blur(34px) saturate(170%)',
              willChange: 'opacity',
            }}
          />

          {/* Layer 2: Paginated macOS-style Launchpad stage (no vertical scrollbars or white fade bars) */}
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                : { opacity: 0, scale: 1.04, transition: motionTransitions.dismiss }
            }
            transition={pickTransition(reduceMotion, {
              duration: MOTION_DURATIONS.launchpad,
              ease: EASE_LAUNCHPAD,
            })}
            onClick={handleBackgroundClick}
            className="relative z-10 flex h-full w-full flex-col overflow-hidden px-6 pb-24 pt-12"
            style={{ willChange: 'transform, opacity' }}
          >
            <motion.div
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                  : { opacity: 0, y: -8, transition: motionTransitions.dismiss }
              }
              transition={pickTransition(reduceMotion, { duration: 0.24, ease: EASE_APPLE })}
              className="mx-auto flex w-full max-w-sm shrink-0 items-center gap-2"
            >
              {themeId !== 'default' && frameMascotEnabled && !highContrast && (
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 backdrop-blur-md">
                  <ThemeMenubarEmblemBadge themeId={themeId} enabled size={20} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <GlassSearchField
                  ref={inputRef}
                  value={query}
                  onChange={(v) => {
                    setQuery(v);
                    setPage(0);
                  }}
                  placeholder="搜索已授权应用…"
                  aria-label="搜索启动台应用"
                />
              </div>
            </motion.div>

            {/* Paginated Row-1 Col-1 CSS Grid stage inside horizontally centered canvas */}
            <div
              ref={stageRef}
              className="relative mx-auto mt-6 flex min-h-0 w-full max-w-[1080px] flex-1 items-start justify-center overflow-hidden px-6 pt-6 sm:px-14 sm:pt-8"
              onClick={handleBackgroundClick}
            >
              {totalPages > 1 && safePage > 0 && (
                <button
                  type="button"
                  aria-label="上一页"
                  data-testid="launchpad-prev-page"
                  onClick={() => goToPage(safePage - 1)}
                  className="swhi-focus-ring touch-target absolute left-0 top-1/2 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/85 backdrop-blur-md transition-colors hover:bg-white/20 hover:text-white"
                >
                  <ChevronLeft className="size-5" aria-hidden="true" />
                </button>
              )}

              {totalPages > 1 && safePage < totalPages - 1 && (
                <button
                  type="button"
                  aria-label="下一页"
                  data-testid="launchpad-next-page"
                  onClick={() => goToPage(safePage + 1)}
                  className="swhi-focus-ring touch-target absolute right-0 top-1/2 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/85 backdrop-blur-md transition-colors hover:bg-white/20 hover:text-white"
                >
                  <ChevronRight className="size-5" aria-hidden="true" />
                </button>
              )}

              <AnimatePresence mode="wait" initial={false}>
                {pageItems.length === 0 ? (
                  <motion.div
                    key="launchpad-empty"
                    data-testid="launchpad-empty"
                    initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      reduceMotion
                        ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                        : { opacity: 0, y: -8, transition: motionTransitions.dismiss }
                    }
                    transition={pickTransition(reduceMotion, motionTransitions.view)}
                    className="my-auto flex flex-col items-center text-center text-white/75"
                  >
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10">
                      <LayoutGrid className="h-8 w-8 text-white/60" aria-hidden="true" />
                    </div>
                    <p className="mt-4 text-section-title font-medium text-white">
                      {grantedApps.length === 0
                        ? catalogError
                          ? '应用权限目录加载失败'
                          : '当前账号暂无已授权的业务应用'
                        : `未找到匹配「${query}」的应用`}
                    </p>
                    <p className="mt-1.5 max-w-md text-caption text-white/60">
                      {grantedApps.length === 0
                        ? (catalogError ?? '应用目录由平台管理员按权限授予；如需访问业务系统，请联系管理员授权后刷新目录。')
                        : '尝试使用其他关键词、拼音别名或应用标识进行检索。'}
                    </p>
                    {grantedApps.length === 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        data-testid="launchpad-refresh-catalog"
                        disabled={refreshingCatalog}
                        onClick={() => void handleRefreshCatalog()}
                        className="mt-4 gap-1.5 border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                      >
                        <RefreshCw
                          className={`size-3.5 ${refreshingCatalog ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        {refreshingCatalog ? '正在刷新目录…' : '刷新应用目录'}
                      </Button>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key={`launchpad-page-${safePage}-${searching ? 'search' : 'browse'}`}
                    data-testid={`launchpad-page-${safePage}`}
                    initial={reduceMotion ? false : { opacity: 0, x: pageDirection * 56 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={
                      reduceMotion
                        ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                        : { opacity: 0, x: pageDirection * -48, transition: motionTransitions.dismiss }
                    }
                    transition={pickTransition(reduceMotion, motionTransitions.view)}
                    className="flex w-full justify-center pb-6"
                  >
                    <SortableList
                      items={pageIds}
                      orientation="grid"
                      disabled={!sortable}
                      reduceMotion={reduceMotion}
                      onReorder={handlePageReorder}
                      overlayClassName="rounded-2xl"
                      renderOverlay={(activeId) => {
                        const entry = pageItemById.get(activeId);
                        if (!entry) return null;
                        return <LaunchpadDragOverlayTile entry={entry} />;
                      }}
                    >
                      <div
                        data-testid="launchpad-grid"
                        data-cols={grid.cols}
                        data-rows={grid.rows}
                        className="mx-auto grid w-full content-start justify-items-center gap-x-6 gap-y-7"
                        style={{
                          maxWidth: computeLaunchpadGridMaxWidth(grid.cols),
                          gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
                        }}
                      >
                        {pageItems.map((entry, idx) => (
                          <SortableItem
                            key={entry.manifest.id}
                            id={entry.manifest.id}
                            disabled={!sortable}
                          >
                            {({ setNodeRef, attributes, listeners, style, isDragging }) => (
                              <div
                                ref={setNodeRef}
                                style={{ ...style, maxWidth: LAUNCHPAD_TILE_WIDTH }}
                                className="w-full"
                                data-launchpad-dragging={isDragging ? 'true' : undefined}
                                {...(sortable ? attributes : {})}
                                {...(sortable ? listeners : {})}
                              >
                                <LaunchpadAppTile
                                  entry={entry}
                                  index={idx}
                                  pinned={pinnedIds.includes(entry.manifest.id)}
                                  reduceMotion={reduceMotion}
                                  onOpen={openApp}
                                  onTogglePin={workspace.togglePinApp}
                                />
                              </div>
                            )}
                          </SortableItem>
                        ))}
                      </div>
                    </SortableList>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom macOS pagination indicator dots */}
            <div className="mt-4 flex shrink-0 flex-col items-center gap-1.5">
              {totalPages > 1 && (
                <div
                  role="tablist"
                  aria-label="启动台页面切换"
                  data-testid="launchpad-pagination"
                  className="flex items-center justify-center gap-2 rounded-full bg-white/10 px-3 py-1.5 backdrop-blur-md"
                >
                  {Array.from({ length: totalPages }).map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      role="tab"
                      aria-selected={i === safePage}
                      aria-label={`第 ${i + 1} 页，共 ${totalPages} 页`}
                      onClick={() => goToPage(i)}
                      className={`swhi-focus-ring touch-target h-2 rounded-full transition-[width,background-color] ${
                        i === safePage
                          ? 'w-5 bg-white'
                          : 'w-2 bg-white/40 hover:bg-white/75'
                      }`}
                    />
                  ))}
                </div>
              )}
              {totalPages > 1 && (
                <span className="text-caption text-white/55">
                  第 {safePage + 1} / {totalPages} 页 · 支持左右键或滚轮翻页
                </span>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const LaunchpadDragOverlayTile: React.FC<{ entry: GrantedApp }> = ({ entry }) => {
  const manifest = entry.manifest;
  return (
    <div
      style={{ maxWidth: LAUNCHPAD_TILE_WIDTH }}
      className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/10 p-2 text-white backdrop-blur-md"
    >
      <AppIcon icon={manifest.icon} name={manifest.name} size={68} accentColor={manifest.accentColor} />
      <span className="max-w-[120px] truncate text-caption font-medium text-white drop-shadow">
        {manifest.name}
      </span>
      <span className="max-w-[120px] truncate text-caption text-white/70">
        {LAUNCHPAD_TRUST_LABEL[manifest.trustMode]}
      </span>
    </div>
  );
};

const LaunchpadAppTile: React.FC<{
  entry: GrantedApp;
  index: number;
  pinned: boolean;
  reduceMotion: boolean;
  onOpen: (id: AppId) => void;
  onTogglePin: (id: AppId) => void;
}> = ({ entry, index, pinned, reduceMotion, onOpen, onTogglePin }) => {
  const manifest = entry.manifest;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, scale: 0.9, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION } : { opacity: 0, scale: 0.9, transition: motionTransitions.dismiss }}
          transition={pickTransition(reduceMotion, SPRING_REFLOW)}
          className="group relative flex flex-col items-center"
        >
          <motion.button
            type="button"
            data-testid={`launchpad-app-${manifest.id}`}
            data-launchpad-tile-index={index}
            whileHover={reduceMotion ? undefined : { scale: 1.07, y: -3 }}
            whileTap={reduceMotion ? undefined : { scale: 0.94 }}
            transition={pickTransition(reduceMotion, SPRING_POPOVER)}
            onClick={() => onOpen(manifest.id)}
            className="swhi-focus-ring flex flex-col items-center gap-1.5 rounded-xl p-2"
          >
            <AppIcon icon={manifest.icon} name={manifest.name} size={68} accentColor={manifest.accentColor} />
            <span className="max-w-[120px] truncate text-caption font-medium text-white drop-shadow">{manifest.name}</span>
            <span className="max-w-[120px] truncate text-caption text-white/70">{LAUNCHPAD_TRUST_LABEL[manifest.trustMode]}</span>
          </motion.button>
        </motion.div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-44">
        <ContextMenuItem onSelect={() => onOpen(manifest.id)}>打开「{manifest.name}」</ContextMenuItem>
        <ContextMenuItem className="gap-2" onSelect={() => onTogglePin(manifest.id)}>
          {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
          <span>{pinned ? '从程序坞移除' : '固定到程序坞'}</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
};
