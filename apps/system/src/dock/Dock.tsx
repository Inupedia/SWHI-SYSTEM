import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  EASE_APPLE,
  MOTION_SPRINGS,
  SHELL_ANCHOR_IDS,
  computeDockFrameLayout,
  dockAppAnchorId,
  motion,
  motionValue,
  pickTransition,
  registerShellAnchor,
  useMotionValue,
  useSpring,
  type MotionValue,
} from '@swhi/system-ui/motion';
import { selectDockEntries, selectIsSettingsFrontmost } from '@swhi/system-core';
import {
  AppIcon,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  SortableItem,
  SortableList,
  ThemeFrameEffect,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { PauseCircle, Pin, PinOff, X } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { isDockHiddenByAutoHide } from './dock-autohide';

const DOCK_GAP = 10;
const DOCK_PAD = 12;
const DIVIDER_SPAN = 13; // 1px divider + 6px breathing space each side
const EFFECT_RADIUS = 140;

interface DockSlotPool {
  scales: MotionValue<number>[];
  shifts: MotionValue<number>[];
  dividers: [MotionValue<number>, MotionValue<number>];
}

function ensureSlotPool(pool: DockSlotPool, count: number): void {
  while (pool.scales.length < count) {
    pool.scales.push(motionValue(1));
    pool.shifts.push(motionValue(0));
  }
}

/**
 * macOS-grade System Dock 3.0 (ADR-021 / UX 2.1):
 * - Centralized O(n) prefix-sum magnification engine (replaces O(n²) per-tile scanning)
 * - Cached resting container geometry (zero getBoundingClientRect calls inside pointermove)
 * - GPU transform-driven scale + exact symmetric neighbor displacement (zero width/height reflow)
 * - Registers live visible icon button in ShellAnchorRegistry for exact minimize/restore targeting
 * - Interruptible spring auto-hide, directional multi-hop bounce, dnd-kit pinned reordering,
 *   and responsive fit-scaling for 30+ apps without viewport overflow
 */
export const Dock: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const dockPrefs = useWorkspaceSnapshot((s) => s.preferences.dock);
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const catalog = useSystemSelector((s) => s.catalog);
  const windows = useSystemSelector((s) => s.windows);
  const focusedWindowId = useSystemSelector((s) => s.focusedWindowId);
  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const settingsOpen = useSystemSelector((s) => s.settingsOpen);
  const settingsMinimized = useSystemSelector((s) => s.settingsMinimized);
  const settingsFrontmost = useSystemSelector(selectIsSettingsFrontmost);
  const transientApps = useSystemSelector((s) => s.transientApps);

  const dockEntries = useMemo(
    () =>
      selectDockEntries(
        {
          catalog,
          transientApps,
          windows,
          focusedWindowId,
          instances: {},
          nextZIndex: 20,
          workArea: core.getState().workArea,
          activeOverlay,
          settingsOpen,
          settingsMinimized,
          activeContext: null,
          windowCommands: {},
        },
        dockPrefs.pinnedAppIds
      ),
    [
      catalog,
      transientApps,
      windows,
      focusedWindowId,
      dockPrefs.pinnedAppIds,
      core,
      activeOverlay,
      settingsOpen,
      settingsMinimized,
    ]
  );

  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [viewportSpan, setViewportSpan] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth
  );
  const [dockMenuAppId, setDockMenuAppId] = useState<string | null>(null);
  const [bouncingIds, setBouncingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null);
  // One timer per app so launching several apps in a row never cancels an earlier bounce
  const bounceTimersRef = useRef<Map<string, number>>(new Map());
  const dockRef = useRef<HTMLElement>(null);
  // Cached resting container bounding rect (updated on mouseEnter / resize / layout change, NEVER per mousemove)
  const cachedDockRectRef = useRef<{ start: number; innerSpan: number } | null>(null);

  const isVertical = dockPrefs.position === 'left' || dockPrefs.position === 'right';
  const baseSize = dockPrefs.iconSize;
  const magnificationEnabled = dockPrefs.magnification && !reduceMotion && draggingAppId === null;
  const maxScale = magnificationEnabled ? 1.46 : 1.0;

  // Deterministic resting centers in tile order (Launchpad, Spotlight, ...apps, Settings)
  const layoutGeometry = useMemo(() => {
    let cursor = 0;
    const centers: number[] = [];

    // 0: Built-in Launchpad
    centers.push(cursor + baseSize / 2);
    cursor += baseSize + DOCK_GAP;

    // 1: Built-in Spotlight
    centers.push(cursor + baseSize / 2);
    cursor += baseSize;

    // Divider before authorized apps (if any)
    if (dockEntries.length > 0) {
      cursor += DOCK_GAP + DIVIDER_SPAN + DOCK_GAP;
      for (let i = 0; i < dockEntries.length; i += 1) {
        centers.push(cursor + baseSize / 2);
        cursor += baseSize + (i < dockEntries.length - 1 ? DOCK_GAP : 0);
      }
    }

    // Divider before System Settings
    cursor += DOCK_GAP + DIVIDER_SPAN + DOCK_GAP;
    centers.push(cursor + baseSize / 2);
    cursor += baseSize;

    return {
      centers,
      tileCount: centers.length,
      totalSpan: cursor,
      capsuleSpan: cursor + DOCK_PAD * 2,
      settingsIndex: 2 + dockEntries.length,
      dividerBeforeCounts: [2, 2 + dockEntries.length] as const,
    };
  }, [baseSize, dockEntries]);

  // Persistent O(n) MotionValue pool (zero React re-renders during pointer sweep)
  const slotPoolRef = useRef<DockSlotPool | null>(null);
  if (!slotPoolRef.current) {
    slotPoolRef.current = {
      scales: [],
      shifts: [],
      dividers: [motionValue(0), motionValue(0)],
    };
  }
  ensureSlotPool(slotPoolRef.current, layoutGeometry.tileCount);
  const slotPool = slotPoolRef.current;

  const capsuleScaleTarget = useMotionValue(1);
  const smoothCapsuleScale = useSpring(capsuleScaleTarget, MOTION_SPRINGS.dockMagnify);

  const resetMagnification = useCallback(() => {
    const pool = slotPoolRef.current;
    if (!pool) return;
    for (let i = 0; i < pool.scales.length; i += 1) {
      pool.scales[i]!.set(1);
      pool.shifts[i]!.set(0);
    }
    pool.dividers[0].set(0);
    pool.dividers[1].set(0);
    capsuleScaleTarget.set(1);
  }, [capsuleScaleTarget]);

  const measureRestingDockRect = useCallback(() => {
    const el = dockRef.current;
    if (!el) {
      cachedDockRectRef.current = null;
      return;
    }
    const rect = el.getBoundingClientRect();
    const start = isVertical ? rect.top : rect.left;
    const span = isVertical ? rect.height : rect.width;
    cachedDockRectRef.current = {
      start,
      innerSpan: Math.max(1, span - DOCK_PAD * 2),
    };
  }, [isVertical]);

  const applyPointerCoordinate = useCallback(
    (clientCoord: number) => {
      if (!magnificationEnabled) return;
      if (!cachedDockRectRef.current) {
        measureRestingDockRect();
      }
      const cached = cachedDockRectRef.current;
      if (!cached) return;

      const rawOffset = clientCoord - cached.start - DOCK_PAD;
      const normalized = Math.max(0, Math.min(1, rawOffset / cached.innerSpan));
      const cursorPos = normalized * layoutGeometry.totalSpan;

      // Single O(n) prefix-sum pass for every tile, divider, and glass capsule
      const frame = computeDockFrameLayout({
        cursorPos,
        centers: layoutGeometry.centers,
        baseSize,
        maxScale,
        effectRadius: EFFECT_RADIUS,
        restingCapsuleSpan: layoutGeometry.capsuleSpan,
        dividerBeforeCounts: layoutGeometry.dividerBeforeCounts,
      });

      const pool = slotPoolRef.current!;
      for (let i = 0; i < frame.scales.length; i += 1) {
        pool.scales[i]!.set(frame.scales[i]!);
        pool.shifts[i]!.set(frame.shifts[i]!);
      }
      pool.dividers[0].set(frame.dividerShifts[0] ?? 0);
      pool.dividers[1].set(frame.dividerShifts[1] ?? 0);
      capsuleScaleTarget.set(frame.capsuleScale);
    },
    [
      magnificationEnabled,
      measureRestingDockRect,
      layoutGeometry,
      baseSize,
      maxScale,
      capsuleScaleTarget,
    ]
  );

  const setDockNavRef = useCallback((el: HTMLElement | null) => {
    dockRef.current = el;
    registerShellAnchor(SHELL_ANCHOR_IDS.dockContainer, el);
  }, []);

  useEffect(() => {
    if (!magnificationEnabled) {
      resetMagnification();
    }
  }, [magnificationEnabled, resetMagnification]);

  // Re-cache Dock resting rect whenever viewport size, icon count, side, icon size or fit scale changes
  useEffect(() => {
    const measure = () => {
      setViewportSpan(isVertical ? window.innerHeight : window.innerWidth);
      cachedDockRectRef.current = null;
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isVertical, layoutGeometry.tileCount, dockPrefs.position, baseSize]);

  // Any Dock box change (fit scale, pinned reorder, theme metrics) invalidates the cached rect
  useEffect(() => {
    const el = dockRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      cachedDockRectRef.current = null;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const timers = bounceTimersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
      registerShellAnchor(SHELL_ANCHOR_IDS.dockContainer, null);
    };
  }, []);

  // Safe responsive scaling down to 0.52 so even 30+ icons never overflow the viewport
  const fitScale = Math.min(
    1,
    Math.max(0.52, (viewportSpan - 32) / Math.max(1, layoutGeometry.capsuleSpan))
  );

  const triggerBounce = (id: string) => {
    if (reduceMotion) return;
    const timers = bounceTimersRef.current;
    const existing = timers.get(id);
    if (existing !== undefined) window.clearTimeout(existing);
    setBouncingIds((prev) => new Set(prev).add(id));
    timers.set(
      id,
      window.setTimeout(() => {
        timers.delete(id);
        setBouncingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, 620)
    );
  };

  const handleDockAppClick = (appId: string, windowId: string | null, minimized: boolean) => {
    if (!windowId) {
      triggerBounce(appId);
    }
    if (windowId && minimized) {
      core.restoreWindow(windowId);
      return;
    }
    // Only toggle minimize if the app is truly frontmost with no overlay or Settings covering it
    if (
      windowId &&
      focusedWindowId === windowId &&
      activeOverlay === 'none' &&
      !settingsFrontmost
    ) {
      core.minimizeWindow(windowId);
      return;
    }
    core.launchApp(appId);
  };

  const pinnedEntryIds = useMemo(
    () => dockEntries.filter((e) => e.pinned).map((e) => e.app.manifest.id),
    [dockEntries]
  );
  const dockEntryById = useMemo(() => {
    const map = new Map<string, (typeof dockEntries)[number]>();
    for (const entry of dockEntries) {
      map.set(entry.app.manifest.id, entry);
    }
    return map;
  }, [dockEntries]);

  const handleReorderPinned = useCallback(
    (nextIds: string[]) => {
      setDraggingAppId(null);
      cachedDockRectRef.current = null;
      workspace.updatePreferences((prev) => {
        const present = new Set(nextIds);
        const hiddenPinned = prev.dock.pinnedAppIds.filter((id) => !present.has(id));
        return {
          ...prev,
          dock: {
            ...prev.dock,
            pinnedAppIds: [...nextIds, ...hiddenPinned],
          },
        };
      });
    },
    [workspace]
  );

  const hiddenByAutoHide = isDockHiddenByAutoHide({
    autoHide: dockPrefs.autoHide,
    hovered,
    focusWithin,
    menuOpen: Boolean(dockMenuAppId),
    dragging: Boolean(draggingAppId),
  });

  const anchorPositionClass =
    dockPrefs.position === 'left'
      ? 'fixed left-3 top-1/2 z-[620] -translate-y-1/2'
      : dockPrefs.position === 'right'
        ? 'fixed right-3 top-1/2 z-[620] -translate-y-1/2'
        : 'fixed bottom-2.5 left-1/2 z-[620] -translate-x-1/2';

  const navFlexClass =
    dockPrefs.position === 'left'
      ? 'flex-col items-start'
      : dockPrefs.position === 'right'
        ? 'flex-col items-end'
        : 'flex-row items-end';

  const autoHideAnimate = hiddenByAutoHide
    ? dockPrefs.position === 'left'
      ? { x: -(baseSize + 44), y: 0, opacity: 0 }
      : dockPrefs.position === 'right'
        ? { x: baseSize + 44, y: 0, opacity: 0 }
        : { x: 0, y: baseSize + 44, opacity: 0 }
    : { x: 0, y: 0, opacity: 1 };

  return (
    <TooltipProvider delayDuration={150} disableHoverableContent>
      <>
        {dockPrefs.autoHide && (
          <div
            aria-hidden="true"
            data-testid="dock-autohide-sensor"
            onMouseEnter={() => {
              setHovered(true);
              cachedDockRectRef.current = null;
            }}
            className={
              dockPrefs.position === 'left'
                ? 'fixed bottom-0 left-0 top-7 z-[610] w-4'
                : dockPrefs.position === 'right'
                  ? 'fixed bottom-0 right-0 top-7 z-[610] w-4'
                  : 'fixed bottom-0 left-0 right-0 z-[610] h-4'
            }
          />
        )}

        <div className={`${anchorPositionClass} pointer-events-none`}>
          <motion.nav
            ref={setDockNavRef}
            aria-label="程序坞"
            data-testid="system-dock"
            data-dock-position={dockPrefs.position}
            data-dock-autohide={String(dockPrefs.autoHide)}
            data-dock-hidden={String(hiddenByAutoHide)}
            animate={autoHideAnimate}
            transition={pickTransition(reduceMotion, MOTION_SPRINGS.dockAutoHide)}
            onAnimationComplete={() => {
              // Auto-hide reveal / hide finished: the resting rect is final now
              cachedDockRectRef.current = null;
            }}
            onMouseEnter={() => {
              setHovered(true);
              // While auto-hide is sliding in, the rect is mid-flight; measure lazily instead
              if (hiddenByAutoHide) cachedDockRectRef.current = null;
              else measureRestingDockRect();
            }}
            onMouseMove={(e) => {
              applyPointerCoordinate(isVertical ? e.clientY : e.clientX);
            }}
            onMouseLeave={() => {
              setHovered(false);
              resetMagnification();
            }}
            onFocus={() => {
              setFocusWithin(true);
              cachedDockRectRef.current = null;
            }}
            onBlur={(e) => {
              const nextTarget = e.relatedTarget as Node | null;
              if (!nextTarget || !e.currentTarget.contains(nextTarget)) {
                setFocusWithin(false);
              }
            }}
            className={`relative flex overflow-visible rounded-[22px] ${navFlexClass} ${
              hiddenByAutoHide ? 'pointer-events-none focus-within:pointer-events-auto' : 'pointer-events-auto'
            }`}
            style={{
              gap: `${DOCK_GAP}px`,
              padding: isVertical
                ? `${DOCK_PAD}px 10px`
                : `8px ${DOCK_PAD}px 11px ${DOCK_PAD}px`,
              height: isVertical ? undefined : `${baseSize + 19}px`,
              width: isVertical ? `${baseSize + 20}px` : undefined,
              zoom: fitScale,
              willChange: 'transform, opacity',
            }}
          >
            {/* GPU-composited Liquid Glass capsule backdrop (O(n) prefix-sum driven, 100% Theme Engine tokenized) */}
            <motion.div
              aria-hidden="true"
              className="swhi-dock-glass pointer-events-none absolute inset-0 rounded-[22px]"
              style={{
                scaleX: isVertical ? 1 : smoothCapsuleScale,
                scaleY: isVertical ? smoothCapsuleScale : 1,
                transformOrigin: '50% 50%',
              }}
            >
              <ThemeFrameEffect
                themeId={themeId}
                variant="dock"
                focused
                reduceMotion={reduceMotion}
                highContrast={highContrast}
              />
            </motion.div>

            {/* Built-in Launchpad */}
            <DockTile
              anchorId={SHELL_ANCHOR_IDS.dockLaunchpad}
              label="启动台"
              icon="icon:launchpad"
              size={baseSize}
              targetScale={slotPool.scales[0]!}
              targetShift={slotPool.shifts[0]!}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={activeOverlay === 'launchpad'}
              bouncing={bouncingIds.has('__launchpad')}
              testId="dock-launchpad"
              expanded={activeOverlay === 'launchpad'}
              controls="launchpad-overlay"
              onClick={() => core.toggleOverlay('launchpad')}
            />

            {/* Built-in Spotlight Search */}
            <DockTile
              anchorId={SHELL_ANCHOR_IDS.dockSpotlight}
              label="全局搜索"
              icon="icon:spotlight"
              size={baseSize}
              targetScale={slotPool.scales[1]!}
              targetShift={slotPool.shifts[1]!}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={activeOverlay === 'spotlight'}
              bouncing={bouncingIds.has('__spotlight')}
              testId="dock-spotlight"
              expanded={activeOverlay === 'spotlight'}
              controls="spotlight-overlay"
              onClick={() => core.toggleOverlay('spotlight')}
            />

            {dockEntries.length > 0 && (
              <DockDivider
                isVertical={isVertical}
                baseSize={baseSize}
                targetShift={slotPool.dividers[0]}
              />
            )}

            {/* Authorized Pinned (dnd-kit sortable) & Running Business Apps */}
            <SortableList
              items={pinnedEntryIds}
              orientation={isVertical ? 'vertical' : 'horizontal'}
              disabled={pinnedEntryIds.length < 2}
              reduceMotion={reduceMotion}
              overlayClassName="rounded-[22.5%]"
              renderOverlay={(activeId) => {
                const entry = dockEntryById.get(activeId);
                if (!entry) return null;
                const overlaySize = Math.max(28, Math.round(baseSize * fitScale));
                return (
                  <div style={{ width: overlaySize, height: overlaySize }}>
                    <AppIcon
                      icon={entry.app.manifest.icon}
                      name={entry.app.manifest.name}
                      size={overlaySize}
                      fluid
                      accentColor={entry.app.manifest.accentColor}
                    />
                  </div>
                );
              }}
              onDragStart={(id) => {
                setDraggingAppId(id);
                resetMagnification();
              }}
              onDragCancel={() => setDraggingAppId(null)}
              onReorder={handleReorderPinned}
            >
              <AnimatePresence initial={false}>
                {dockEntries.map((entry, idx) => {
                  const appId = entry.app.manifest.id;
                  const windowId = entry.windowId;
                  const appWindow = windowId ? windows[windowId] : undefined;
                  const slotIdx = 2 + idx;
                  const tileNode = (
                    <DockTile
                      anchorId={dockAppAnchorId(appId)}
                      label={entry.app.manifest.name}
                      icon={entry.app.manifest.icon}
                      accentColor={entry.app.manifest.accentColor}
                      size={baseSize}
                      targetScale={slotPool.scales[slotIdx]!}
                      targetShift={slotPool.shifts[slotIdx]!}
                      dockPosition={dockPrefs.position}
                      reduceMotion={reduceMotion}
                      running={entry.running}
                      minimized={entry.minimized}
                      suspended={appWindow?.runtimeState === 'unloaded'}
                      bouncing={bouncingIds.has(appId)}
                      launching={appWindow?.status === 'loading'}
                      testId={`dock-app-${appId}`}
                      onClick={() => handleDockAppClick(appId, windowId, entry.minimized)}
                      onMenuOpenChange={(open) =>
                        setDockMenuAppId((current) =>
                          open ? appId : current === appId ? null : current
                        )
                      }
                      menu={
                        <ContextMenuContent className="w-44">
                          <ContextMenuItem
                            className="gap-2"
                            onSelect={() => workspace.togglePinApp(appId)}
                          >
                            {entry.pinned ? (
                              <PinOff className="size-3.5" />
                            ) : (
                              <Pin className="size-3.5" />
                            )}
                            <span>{entry.pinned ? '从程序坞移除' : '固定到程序坞'}</span>
                          </ContextMenuItem>
                          {windowId &&
                            appWindow &&
                            appWindow.runtimeState !== 'unloaded' &&
                            !appWindow.dirty && (
                              <ContextMenuItem
                                className="gap-2 text-warning focus:bg-warning-soft focus:text-warning"
                                data-testid={`dock-suspend-${entry.app.manifest.id}`}
                                title="卸载后台 iframe 释放内存（再次点击图标将按当前路由恢复，页面内未提交草稿将被重置）"
                                onSelect={() => core.unloadWindow(windowId)}
                              >
                                <PauseCircle className="size-3.5" />
                                <span>挂起并重置草稿</span>
                              </ContextMenuItem>
                            )}
                          {windowId && (
                            <ContextMenuItem
                              className="gap-2 text-destructive focus:bg-destructive focus:text-destructive-foreground"
                              onSelect={() =>
                                window.dispatchEvent(
                                  new CustomEvent('swhi-window-action', {
                                    detail: { id: windowId, action: 'close' },
                                  })
                                )
                              }
                            >
                              <X className="size-3.5" />
                              <span>关闭应用窗口</span>
                            </ContextMenuItem>
                          )}
                        </ContextMenuContent>
                      }
                    />
                  );

                  if (!entry.pinned) {
                    return (
                      <motion.div
                        key={appId}
                        initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={reduceMotion ? undefined : { scale: 0.4, opacity: 0 }}
                        transition={pickTransition(reduceMotion, MOTION_SPRINGS.popover)}
                        className="relative z-10 flex shrink-0"
                      >
                        {tileNode}
                      </motion.div>
                    );
                  }

                  return (
                    <SortableItem key={appId} id={appId} disabled={pinnedEntryIds.length < 2}>
                      {({ setNodeRef, attributes, listeners, style, isDragging }) => (
                        <div
                          ref={setNodeRef}
                          style={style}
                          data-dock-dragging={isDragging ? 'true' : undefined}
                          className="relative z-10 flex shrink-0"
                          {...attributes}
                          {...listeners}
                        >
                          {tileNode}
                        </div>
                      )}
                    </SortableItem>
                  );
                })}
              </AnimatePresence>
            </SortableList>

            <DockDivider
              isVertical={isVertical}
              baseSize={baseSize}
              targetShift={slotPool.dividers[1]}
            />

            {/* Built-in System Settings */}
            <DockTile
              anchorId={SHELL_ANCHOR_IDS.dockSettings}
              label="系统设置"
              icon="icon:settings"
              size={baseSize}
              targetScale={slotPool.scales[layoutGeometry.settingsIndex]!}
              targetShift={slotPool.shifts[layoutGeometry.settingsIndex]!}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={settingsOpen}
              minimized={settingsMinimized}
              bouncing={bouncingIds.has('__settings')}
              testId="dock-settings"
              expanded={settingsOpen && !settingsMinimized}
              controls="settings-window"
              onClick={() => {
                if (!settingsOpen) {
                  triggerBounce('__settings');
                  core.setSettingsOpen(true);
                } else if (settingsMinimized || !settingsFrontmost || activeOverlay !== 'none') {
                  core.focusSettings();
                } else {
                  core.setSettingsMinimized(true);
                }
              }}
              onMenuOpenChange={(open) =>
                setDockMenuAppId((current) =>
                  open ? '__settings' : current === '__settings' ? null : current
                )
              }
              menu={
                <ContextMenuContent className="w-44">
                  {!settingsOpen ? (
                    <ContextMenuItem onSelect={() => core.setSettingsOpen(true)}>
                      <span>打开系统设置</span>
                    </ContextMenuItem>
                  ) : (
                    <>
                      <ContextMenuItem
                        onSelect={() =>
                          settingsMinimized || !settingsFrontmost
                            ? core.focusSettings()
                            : core.setSettingsMinimized(true)
                        }
                      >
                        <span>
                          {settingsMinimized || !settingsFrontmost
                            ? '显示系统设置'
                            : '最小化系统设置'}
                        </span>
                      </ContextMenuItem>
                      <ContextMenuItem
                        className="gap-2 text-destructive focus:bg-destructive focus:text-destructive-foreground"
                        onSelect={() => core.setSettingsOpen(false)}
                      >
                        <X className="size-3.5" />
                        <span>关闭系统设置</span>
                      </ContextMenuItem>
                    </>
                  )}
                </ContextMenuContent>
              }
            />
          </motion.nav>
        </div>
      </>
    </TooltipProvider>
  );
};

interface DockDividerProps {
  isVertical: boolean;
  baseSize: number;
  targetShift: MotionValue<number>;
}

const DockDivider: React.FC<DockDividerProps> = ({ isVertical, baseSize, targetShift }) => {
  const smoothShift = useSpring(targetShift, MOTION_SPRINGS.dockMagnify);

  return (
    <motion.div
      aria-hidden="true"
      className="relative z-10 shrink-0 self-center rounded-full bg-foreground/20 dark:bg-white/22"
      style={
        isVertical
          ? { height: 1, width: Math.round(baseSize * 0.68), margin: '6px 0', y: smoothShift }
          : { width: 1, height: Math.round(baseSize * 0.68), margin: '0 6px', x: smoothShift }
      }
    />
  );
};

interface DockTileProps {
  anchorId: string;
  label: string;
  icon: string;
  accentColor?: string;
  size: number;
  targetScale: MotionValue<number>;
  targetShift: MotionValue<number>;
  dockPosition: 'bottom' | 'left' | 'right';
  reduceMotion: boolean;
  running?: boolean;
  minimized?: boolean;
  suspended?: boolean;
  bouncing?: boolean;
  /** App window is still loading: keep bouncing (macOS style) until it is ready. */
  launching?: boolean;
  testId?: string;
  expanded?: boolean;
  controls?: string;
  onClick: () => void;
  menu?: React.ReactNode;
  onMenuOpenChange?: (open: boolean) => void;
}

const DockTile: React.FC<DockTileProps> = ({
  anchorId,
  label,
  icon,
  accentColor,
  size,
  targetScale,
  targetShift,
  dockPosition,
  reduceMotion,
  running,
  minimized,
  suspended,
  bouncing,
  launching,
  testId,
  expanded,
  controls,
  onClick,
  menu,
  onMenuOpenChange,
}) => {
  const isVertical = dockPosition === 'left' || dockPosition === 'right';
  const smoothScale = useSpring(targetScale, MOTION_SPRINGS.dockMagnify);
  const smoothShift = useSpring(targetShift, MOTION_SPRINGS.dockMagnify);

  // Register the LIVE visible icon button (inside the scaled container) so minimize/restore
  // targets the exact rendered visual center even while magnified or displaced
  const setButtonAnchorRef = useCallback(
    (node: HTMLButtonElement | null) => {
      registerShellAnchor(anchorId, node);
    },
    [anchorId]
  );

  useEffect(() => {
    return () => {
      registerShellAnchor(anchorId, null);
    };
  }, [anchorId]);

  const tooltipSide = dockPosition === 'left' ? 'right' : dockPosition === 'right' ? 'left' : 'top';

  const transformOrigin =
    dockPosition === 'left'
      ? '0% 50%'
      : dockPosition === 'right'
        ? '100% 50%'
        : '50% 100%';

  const dotPosClass =
    dockPosition === 'left'
      ? '-left-2 top-1/2 -translate-y-1/2'
      : dockPosition === 'right'
        ? '-right-2 top-1/2 -translate-y-1/2'
        : '-bottom-[7px] left-1/2 -translate-x-1/2';

  const isBouncing = (bouncing || launching) && !reduceMotion;
  const bounceAnimate = isBouncing
    ? dockPosition === 'left'
      ? { x: [0, 14, 0, 6, 0], y: 0 }
      : dockPosition === 'right'
        ? { x: [0, -14, 0, -6, 0], y: 0 }
        : { x: 0, y: [0, -16, 0, -7, 0] }
    : { x: 0, y: 0 };

  const tile = (
    <motion.div
      className="relative z-10 flex shrink-0 items-center justify-center overflow-visible"
      style={{
        width: size,
        height: size,
        x: isVertical ? 0 : smoothShift,
        y: isVertical ? smoothShift : 0,
      }}
    >
      <motion.div
        className="h-full w-full"
        style={{
          scale: smoothScale,
          transformOrigin,
        }}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <motion.button
              ref={setButtonAnchorRef}
              type="button"
              data-testid={testId}
              aria-label={label}
              aria-expanded={expanded}
              aria-controls={controls}
              onClick={onClick}
              initial={false}
              animate={bounceAnimate}
              whileTap={reduceMotion ? undefined : { scale: 0.91 }}
              transition={
                isBouncing
                  ? {
                      duration: 0.58,
                      times: [0, 0.28, 0.54, 0.78, 1],
                      ease: EASE_APPLE,
                      // Loop until the window reports ready; settle via the idle transition below
                      repeat: launching ? Infinity : 0,
                      repeatDelay: 0.08,
                    }
                  : { duration: 0.18, ease: EASE_APPLE }
              }
              className="swhi-focus-ring relative h-full w-full rounded-[22.5%] p-0"
            >
              <AppIcon icon={icon} name={label} size={size} fluid accentColor={accentColor} />
            </motion.button>
          </TooltipTrigger>
          <TooltipContent
            side={tooltipSide}
            sideOffset={12}
            data-testid={testId ? `${testId}-tooltip` : undefined}
            className="pointer-events-none whitespace-nowrap"
          >
            {label}
          </TooltipContent>
        </Tooltip>
      </motion.div>

      {/* macOS running indicator dot tucked neatly inside Dock baseline */}
      <AnimatePresence>
        {running && (
          <motion.span
            aria-hidden="true"
            initial={reduceMotion ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduceMotion ? undefined : { scale: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_APPLE }}
            className={`pointer-events-none absolute ${dotPosClass} h-1 w-1 rounded-full ${
              suspended
                ? 'bg-transparent ring-2 ring-warning'
                : minimized
                  ? 'bg-muted-foreground/55'
                  : 'bg-foreground'
            }`}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );

  if (!menu) return tile;
  return (
    <ContextMenu onOpenChange={onMenuOpenChange}>
      <ContextMenuTrigger asChild>{tile}</ContextMenuTrigger>
      {menu}
    </ContextMenu>
  );
};
