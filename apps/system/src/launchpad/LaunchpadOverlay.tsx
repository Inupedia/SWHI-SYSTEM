import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppId, GrantedApp } from '@swhi/system-contracts';
import {
  AnimatePresence,
  EASE_APPLE,
  EASE_LAUNCHPAD,
  LayoutGroup,
  SPRING_POPOVER,
  SPRING_WINDOW,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import { SortableItem, SortableList } from '@swhi/system-ui/dnd';
import { selectGrantedApps } from '@swhi/system-core';
import { AppIcon, Button, ScrollArea, SearchField, resolveSurfaceOpener } from '@swhi/system-ui';
import { LayoutGrid, Pin, PinOff } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useModalFocusTrap } from '../desktop/useModalFocusTrap';
import { buildLaunchpadSections, LAUNCHPAD_TRUST_LABEL } from './launchpad-groups';

const PAGE_SIZE = 24;

export const LaunchpadOverlay: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.activeOverlay === 'launchpad');
  const catalog = useSystemSelector((s) => s.catalog);
  const windows = useSystemSelector((s) => s.windows);
  const pinnedIds = useWorkspaceSnapshot((s) => s.preferences.dock.pinnedAppIds);
  const appOrder = useWorkspaceSnapshot((s) => s.preferences.launchpad.appOrder);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const reduceTransparency = useWorkspaceSnapshot(
    (s) => s.preferences.accessibility.reduceTransparency || s.preferences.material === 'solid'
  );

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [launchCounts, setLaunchCounts] = useState<Record<string, number>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const launchedAppRef = useRef(false);
  useModalFocusTrap(open, rootRef);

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return grantedApps;
    return grantedApps.filter((entry) => {
      const m = entry.manifest;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [grantedApps, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const searching = query.trim().length > 0;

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

  const sections = useMemo(
    () =>
      searching
        ? []
        : buildLaunchpadSections(grantedApps, pinnedIds, recentIds, frequentIds, appOrder),
    [searching, grantedApps, pinnedIds, recentIds, frequentIds, appOrder]
  );

  const handleSectionReorder = useCallback(
    (sectionId: string, nextSectionIds: string[]) => {
      if (sectionId === 'pinned') {
        workspace.updatePreferences((prev) => {
          const present = new Set(nextSectionIds);
          const rest = prev.dock.pinnedAppIds.filter((id) => !present.has(id));
          return {
            ...prev,
            dock: { ...prev.dock, pinnedAppIds: [...nextSectionIds, ...rest] },
          };
        });
        return;
      }

      workspace.updatePreferences((prev) => {
        const merged = new Set<string>(prev.launchpad.appOrder);
        for (const entry of grantedApps) merged.add(entry.manifest.id);
        const currentOrder = Array.from(merged);
        const targetSet = new Set(nextSectionIds);
        const nextOrder: string[] = [];
        let inserted = false;
        for (const id of currentOrder) {
          if (targetSet.has(id)) {
            if (!inserted) {
              nextOrder.push(...nextSectionIds);
              inserted = true;
            }
          } else {
            nextOrder.push(id);
          }
        }
        if (!inserted) nextOrder.push(...nextSectionIds);
        return {
          ...prev,
          launchpad: {
            ...prev.launchpad,
            appOrder: nextOrder.slice(0, 100),
          },
        };
      });
    },
    [workspace, grantedApps]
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
    const previous = resolveSurfaceOpener(rootRef.current, '[aria-controls="launchpad-overlay"]');
    setQuery('');
    setPage(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => {
      window.clearTimeout(id);
      if (!launchedAppRef.current && previous?.isConnected) {
        previous.focus({ preventScroll: true });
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
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, core, pageItems, openApp]);

  const handleBackgroundClick = (e: React.MouseEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('button, input, a, [role="button"]')) return;
    core.setOverlay('none');
  };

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
          exit={{ opacity: 1, pointerEvents: 'none', transition: { duration: reduceMotion ? 0.01 : 0.32 } }}
          className="fixed inset-0 z-[600] overflow-hidden text-white"
        >
          {/* Layer 1: Pure opacity-only progressive blur backdrop (zero frame-1 stall) */}
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            transition={pickTransition(reduceMotion, { duration: 0.34, ease: EASE_APPLE })}
            onClick={() => core.setOverlay('none')}
            className="absolute inset-0"
            style={{
              background: reduceTransparency ? 'rgba(8, 12, 22, 0.88)' : 'rgba(8, 12, 22, 0.5)',
              WebkitBackdropFilter: reduceTransparency ? 'none' : 'blur(34px) saturate(170%)',
              backdropFilter: reduceTransparency ? 'none' : 'blur(34px) saturate(170%)',
              willChange: 'opacity',
            }}
          />

          {/* Layer 2: GPU-composited spatial grid zoom + LayoutGroup smooth filtering & dnd-kit sorting */}
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, scale: 1.1 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={
              reduceMotion
                ? undefined
                : { opacity: 0, scale: 1.07, transition: { duration: 0.24, ease: EASE_APPLE } }
            }
            transition={pickTransition(reduceMotion, { duration: 0.34, ease: EASE_LAUNCHPAD })}
            onClick={handleBackgroundClick}
            className="relative z-10 flex h-full w-full flex-col px-6 pb-28 pt-14"
            style={{ willChange: 'transform, opacity' }}
          >
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
              transition={pickTransition(reduceMotion, { duration: 0.3, ease: EASE_APPLE })}
              className="mx-auto w-full max-w-sm"
            >
              <SearchField
                ref={inputRef}
                value={query}
                onChange={(v) => {
                  setQuery(v);
                  setPage(0);
                }}
                placeholder="搜索已授权应用…"
                aria-label="搜索启动台应用"
              />
            </motion.div>

            <ScrollArea
              className="mx-auto mt-10 w-full max-w-5xl min-h-0 flex-1"
              onClick={handleBackgroundClick}
            >
              <LayoutGroup id="launchpad-grid">
                <div
                  className="flex w-full flex-col items-center justify-start"
                  onClick={handleBackgroundClick}
                >
                  {pageItems.length === 0 ? (
                    <motion.div
                      data-testid="launchpad-empty"
                      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={pickTransition(reduceMotion, { duration: 0.28, ease: EASE_APPLE })}
                      className="mt-16 flex flex-col items-center text-center text-white/75"
                    >
                      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10">
                        <LayoutGrid className="h-8 w-8 text-white/60" aria-hidden="true" />
                      </div>
                      <p className="mt-4 text-section-title font-medium text-white">
                        {grantedApps.length === 0 ? '当前账号暂无已授权的业务应用' : `未找到匹配「${query}」的应用`}
                      </p>
                      <p className="mt-1.5 max-w-md text-caption text-white/60">
                        {grantedApps.length === 0
                          ? '应用目录由平台管理员按权限授予；如需访问业务系统，请联系管理员授权后刷新目录。'
                          : '尝试使用其他关键词、拼音别名或应用标识进行检索。'}
                      </p>
                    </motion.div>
                  ) : searching ? (
                    <div className="grid w-full grid-cols-3 gap-x-6 gap-y-8 sm:grid-cols-4 md:grid-cols-6">
                      {pageItems.map((entry, idx) => (
                        <LaunchpadAppTile
                          key={entry.manifest.id}
                          entry={entry}
                          index={idx}
                          pinned={pinnedIds.includes(entry.manifest.id)}
                          reduceMotion={reduceMotion}
                          onOpen={openApp}
                          onTogglePin={workspace.togglePinApp}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="flex w-full flex-col gap-8">
                      {sections.map((section) => {
                        const sectionIds = section.apps.map((entry) => entry.manifest.id);
                        const sortable = section.apps.length > 1 && section.id !== 'recent' && section.id !== 'frequent';
                        return (
                          <section key={section.id} aria-label={section.title} className="w-full">
                            <div className="mb-4 flex items-center justify-between px-2">
                              <h2 className="text-caption font-medium text-white/75">{section.title}</h2>
                              {sortable && (
                                <span className="text-caption text-white/45">拖动图标调整顺序</span>
                              )}
                            </div>
                            <SortableList
                              items={sectionIds}
                              orientation="grid"
                              disabled={!sortable}
                              onReorder={(nextIds) => handleSectionReorder(section.id, nextIds)}
                            >
                              <div className="grid w-full grid-cols-3 gap-x-6 gap-y-8 sm:grid-cols-4 md:grid-cols-6">
                                {section.apps.map((entry, idx) => (
                                  <SortableItem
                                    key={entry.manifest.id}
                                    id={entry.manifest.id}
                                    disabled={!sortable}
                                  >
                                    {({ setNodeRef, attributes, listeners, style, isDragging }) => (
                                      <div
                                        ref={setNodeRef}
                                        style={style}
                                        data-launchpad-dragging={isDragging ? 'true' : undefined}
                                        {...attributes}
                                        {...listeners}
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
                          </section>
                        );
                      })}
                    </div>
                  )}
                </div>
              </LayoutGroup>
            </ScrollArea>

            {searching && totalPages > 1 && (
              <div className="mt-4 flex justify-center gap-2">
                {Array.from({ length: totalPages }).map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`第 ${i + 1} 页`}
                    onClick={() => setPage(i)}
                    className={`h-2 w-2 rounded-full transition-[transform,background-color] ${
                      i === safePage ? 'scale-125 bg-white' : 'bg-white/40 hover:bg-white/75'
                    }`}
                  />
                ))}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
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
    <motion.div
      layout={reduceMotion ? false : 'position'}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.68, y: 22 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={
        reduceMotion
          ? undefined
          : { opacity: 0, scale: 0.74, y: 18, transition: { duration: 0.2, ease: EASE_APPLE } }
      }
      transition={pickTransition(reduceMotion, {
        ...SPRING_WINDOW,
        delay: Math.min(index * 0.025, 0.2),
      })}
      className="group relative flex flex-col items-center"
    >
      <motion.button
        type="button"
        data-testid={`launchpad-app-${manifest.id}`}
        whileHover={reduceMotion ? undefined : { scale: 1.09, y: -4 }}
        whileTap={reduceMotion ? undefined : { scale: 0.93 }}
        transition={pickTransition(reduceMotion, SPRING_POPOVER)}
        onClick={() => onOpen(manifest.id)}
        className="swhi-focus-ring flex flex-col items-center gap-1.5 rounded-2xl p-2"
      >
        <AppIcon icon={manifest.icon} name={manifest.name} size={68} accentColor={manifest.accentColor} />
        <span className="max-w-[104px] truncate text-caption font-medium text-white drop-shadow">{manifest.name}</span>
        <span className="max-w-[104px] truncate text-caption text-white/70">
          {LAUNCHPAD_TRUST_LABEL[manifest.trustMode]}
        </span>
      </motion.button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={pinned ? `取消固定 ${manifest.name}` : `固定 ${manifest.name} 到程序坞`}
        title={pinned ? '取消固定到程序坞' : '固定到程序坞'}
        onClick={(event) => {
          event.stopPropagation();
          onTogglePin(manifest.id);
        }}
        className="absolute right-2 top-1 size-6 rounded-full bg-black/50 p-1 text-white/75 opacity-0 transition-opacity hover:bg-black/80 hover:text-white group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {pinned ? <PinOff className="size-3" /> : <Pin className="size-3" />}
      </Button>
    </motion.div>
  );
};
