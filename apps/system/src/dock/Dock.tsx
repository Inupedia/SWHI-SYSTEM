import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  EASE_APPLE,
  MOTION_SPRINGS,
  SHELL_ANCHOR_IDS,
  computeDockCapsuleScale,
  computeDockDividerShift,
  computeDockTileTransform,
  dockAppAnchorId,
  motion,
  pickTransition,
  registerShellAnchor,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from '@swhi/system-ui/motion';
import { SortableItem, SortableList } from '@swhi/system-ui/dnd';
import { selectDockEntries, selectIsSettingsFrontmost } from '@swhi/system-core';
import {
  AppIcon,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@swhi/system-ui';
import { PauseCircle, Pin, PinOff, X } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

const DOCK_GAP = 10;
const DOCK_PAD = 12;
const DIVIDER_SPAN = 13; // 1px divider + 6px breathing space each side
const EFFECT_RADIUS = 140;

/**
 * macOS-grade System Dock (ADR-021):
 * - Zero React re-renders on pointer move (pure MotionValue + useSpring)
 * - GPU transform-driven scale + exact symmetric neighbor displacement (zero per-frame width/height reflow)
 * - Registers live DOM anchors for real-coordinate window minimize/restore targeting
 * - Interruptible spring auto-hide, multi-hop damped directional launch bounce, and dnd-kit pinned reordering
 */
export const Dock: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const dockPrefs = useWorkspaceSnapshot((s) => s.preferences.dock);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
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
  const [viewportSpan, setViewportSpan] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth
  );
  const [dockMenuAppId, setDockMenuAppId] = useState<string | null>(null);
  const [bouncingId, setBouncingId] = useState<string | null>(null);
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null);
  const bounceTimerRef = useRef<number | null>(null);
  const dockRef = useRef<HTMLElement>(null);

  // Normalized cursor coordinate in unscaled resting space (Infinity when pointer leaves Dock)
  const restingCursor = useMotionValue(Infinity);

  const isVertical = dockPrefs.position === 'left' || dockPrefs.position === 'right';
  const baseSize = dockPrefs.iconSize;
  const magnificationEnabled = dockPrefs.magnification && !reduceMotion && draggingAppId === null;
  const maxScale = magnificationEnabled ? 1.46 : 1.0;

  // Precompute deterministic resting centers in tile order so GPU transform math never self-oscillates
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
      totalSpan: cursor,
      capsuleSpan: cursor + DOCK_PAD * 2,
      settingsIndex: 2 + dockEntries.length,
    };
  }, [baseSize, dockEntries]);

  const setDockNavRef = useCallback((el: HTMLElement | null) => {
    dockRef.current = el;
    registerShellAnchor(SHELL_ANCHOR_IDS.dockContainer, el);
  }, []);

  useEffect(() => {
    if (!magnificationEnabled) {
      restingCursor.set(Infinity);
    }
  }, [magnificationEnabled, restingCursor]);

  useEffect(() => {
    const measure = () => {
      setViewportSpan(isVertical ? window.innerHeight : window.innerWidth);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isVertical]);

  useEffect(() => {
    return () => {
      if (bounceTimerRef.current !== null) window.clearTimeout(bounceTimerRef.current);
      registerShellAnchor(SHELL_ANCHOR_IDS.dockContainer, null);
    };
  }, []);

  const fitScale = Math.min(
    1,
    Math.max(0.72, (viewportSpan - 32) / (layoutGeometry.capsuleSpan))
  );

  const capsuleTargetScale = useTransform(restingCursor, (cursorPos) =>
    computeDockCapsuleScale({
      cursorPos,
      centers: layoutGeometry.centers,
      baseSize,
      maxScale,
      effectRadius: EFFECT_RADIUS,
      restingCapsuleSpan: layoutGeometry.capsuleSpan,
    })
  );
  const smoothCapsuleScale = useSpring(capsuleTargetScale, MOTION_SPRINGS.dockMagnify);

  const triggerBounce = (id: string) => {
    if (reduceMotion) return;
    if (bounceTimerRef.current !== null) window.clearTimeout(bounceTimerRef.current);
    setBouncingId(id);
    bounceTimerRef.current = window.setTimeout(() => {
      bounceTimerRef.current = null;
      setBouncingId((current) => (current === id ? null : current));
    }, 620);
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

  const handleReorderPinned = useCallback(
    (nextIds: string[]) => {
      setDraggingAppId(null);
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

  const hiddenByAutoHide = dockPrefs.autoHide && !hovered && !dockMenuAppId && !draggingAppId;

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
            onMouseEnter={() => setHovered(true)}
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
            animate={autoHideAnimate}
            transition={pickTransition(reduceMotion, MOTION_SPRINGS.dockAutoHide)}
            onMouseEnter={() => setHovered(true)}
            onMouseMove={(e) => {
              if (!magnificationEnabled || !dockRef.current) return;
              const rect = dockRef.current.getBoundingClientRect();
              const innerSpan = Math.max(1, (isVertical ? rect.height : rect.width) - DOCK_PAD * 2);
              const rawOffset = (isVertical ? e.clientY - rect.top : e.clientX - rect.left) - DOCK_PAD;
              const normalized = Math.max(0, Math.min(1, rawOffset / innerSpan));
              restingCursor.set(normalized * layoutGeometry.totalSpan);
            }}
            onMouseLeave={() => {
              setHovered(false);
              restingCursor.set(Infinity);
            }}
            className={`relative flex overflow-visible rounded-[22px] ${navFlexClass} ${
              hiddenByAutoHide ? 'pointer-events-none' : 'pointer-events-auto'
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
            {/* GPU-composited Liquid Glass capsule backdrop (expands cleanly with magnification) */}
            <motion.div
              aria-hidden="true"
              className="swhi-dock-glass pointer-events-none absolute inset-0 rounded-[22px]"
              style={{
                border: '0.5px solid var(--swhi-dock-border)',
                boxShadow:
                  '0 10px 30px -6px rgba(0,0,0,0.36), 0 2px 8px rgba(0,0,0,0.18), inset 0 0.5px 0 rgba(255,255,255,0.35), inset 0 -0.5px 0 rgba(0,0,0,0.2)',
                scaleX: isVertical ? 1 : smoothCapsuleScale,
                scaleY: isVertical ? smoothCapsuleScale : 1,
                transformOrigin: '50% 50%',
              }}
            />

            {/* Built-in Launchpad */}
            <DockTile
              anchorId={SHELL_ANCHOR_IDS.dockLaunchpad}
              label="启动台"
              icon="icon:launchpad"
              size={baseSize}
              maxScale={maxScale}
              tileIndex={0}
              centers={layoutGeometry.centers}
              restingCursor={restingCursor}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={activeOverlay === 'launchpad'}
              bouncing={bouncingId === '__launchpad'}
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
              maxScale={maxScale}
              tileIndex={1}
              centers={layoutGeometry.centers}
              restingCursor={restingCursor}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={activeOverlay === 'spotlight'}
              bouncing={bouncingId === '__spotlight'}
              testId="dock-spotlight"
              expanded={activeOverlay === 'spotlight'}
              controls="spotlight-overlay"
              onClick={() => core.toggleOverlay('spotlight')}
            />

            {dockEntries.length > 0 && (
              <DockDivider
                isVertical={isVertical}
                baseSize={baseSize}
                beforeTileCount={2}
                centers={layoutGeometry.centers}
                maxScale={maxScale}
                restingCursor={restingCursor}
              />
            )}

            {/* Authorized Pinned (draggable to reorder) & Running Business Apps */}
            <SortableList
              items={pinnedEntryIds}
              orientation={isVertical ? 'vertical' : 'horizontal'}
              disabled={pinnedEntryIds.length < 2}
              onDragStart={(id) => {
                setDraggingAppId(id);
                restingCursor.set(Infinity);
              }}
              onDragCancel={() => setDraggingAppId(null)}
              onReorder={handleReorderPinned}
            >
              <AnimatePresence initial={false}>
                {dockEntries.map((entry, idx) => {
                  const appId = entry.app.manifest.id;
                  const windowId = entry.windowId;
                  const appWindow = windowId ? windows[windowId] : undefined;
                  const tileNode = (
                    <DockTile
                      anchorId={dockAppAnchorId(appId)}
                      label={entry.app.manifest.name}
                      icon={entry.app.manifest.icon}
                      accentColor={entry.app.manifest.accentColor}
                      size={baseSize}
                      maxScale={maxScale}
                      tileIndex={2 + idx}
                      centers={layoutGeometry.centers}
                      restingCursor={restingCursor}
                      dockPosition={dockPrefs.position}
                      reduceMotion={reduceMotion}
                      running={entry.running}
                      minimized={entry.minimized}
                      suspended={appWindow?.runtimeState === 'unloaded'}
                      bouncing={bouncingId === appId}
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
              beforeTileCount={2 + dockEntries.length}
              centers={layoutGeometry.centers}
              maxScale={maxScale}
              restingCursor={restingCursor}
            />

            {/* Built-in System Settings */}
            <DockTile
              anchorId={SHELL_ANCHOR_IDS.dockSettings}
              label="系统设置"
              icon="icon:settings"
              size={baseSize}
              maxScale={maxScale}
              tileIndex={layoutGeometry.settingsIndex}
              centers={layoutGeometry.centers}
              restingCursor={restingCursor}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={settingsOpen}
              minimized={settingsMinimized}
              bouncing={bouncingId === '__settings'}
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
  beforeTileCount: number;
  centers: readonly number[];
  maxScale: number;
  restingCursor: MotionValue<number>;
}

const DockDivider: React.FC<DockDividerProps> = ({
  isVertical,
  baseSize,
  beforeTileCount,
  centers,
  maxScale,
  restingCursor,
}) => {
  const targetShift = useTransform(restingCursor, (cursorPos) =>
    computeDockDividerShift({
      cursorPos,
      centers,
      beforeTileCount,
      baseSize,
      maxScale,
      effectRadius: EFFECT_RADIUS,
    })
  );
  const smoothShift = useSpring(targetShift, MOTION_SPRINGS.dockMagnify);

  return (
    <motion.div
      aria-hidden="true"
      className="relative z-10 shrink-0 self-center rounded-full bg-black/15 dark:bg-white/20"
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
  maxScale: number;
  tileIndex: number;
  centers: readonly number[];
  restingCursor: MotionValue<number>;
  dockPosition: 'bottom' | 'left' | 'right';
  reduceMotion: boolean;
  running?: boolean;
  minimized?: boolean;
  suspended?: boolean;
  bouncing?: boolean;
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
  maxScale,
  tileIndex,
  centers,
  restingCursor,
  dockPosition,
  reduceMotion,
  running,
  minimized,
  suspended,
  bouncing,
  testId,
  expanded,
  controls,
  onClick,
  menu,
  onMenuOpenChange,
}) => {
  const isVertical = dockPosition === 'left' || dockPosition === 'right';

  const targetScale = useTransform(restingCursor, (cursorPos) =>
    computeDockTileTransform({
      cursorPos,
      centers,
      tileIndex,
      baseSize: size,
      maxScale,
      effectRadius: EFFECT_RADIUS,
    }).scale
  );

  const targetShift = useTransform(restingCursor, (cursorPos) =>
    computeDockTileTransform({
      cursorPos,
      centers,
      tileIndex,
      baseSize: size,
      maxScale,
      effectRadius: EFFECT_RADIUS,
    }).shift
  );

  const smoothScale = useSpring(targetScale, MOTION_SPRINGS.dockMagnify);
  const smoothShift = useSpring(targetShift, MOTION_SPRINGS.dockMagnify);

  const setTileRef = useCallback(
    (node: HTMLDivElement | null) => {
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

  const bounceAnimate =
    bouncing && !reduceMotion
      ? dockPosition === 'left'
        ? { x: [0, 14, 0, 6, 0], y: 0 }
        : dockPosition === 'right'
          ? { x: [0, -14, 0, -6, 0], y: 0 }
          : { x: 0, y: [0, -16, 0, -7, 0] }
      : { x: 0, y: 0 };

  const tile = (
    <motion.div
      ref={setTileRef}
      className="relative z-10 flex shrink-0 items-center justify-center overflow-visible"
      style={{
        width: size,
        height: size,
        x: isVertical ? 0 : smoothShift,
        y: isVertical ? smoothShift : 0,
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <motion.div
            className="h-full w-full"
            style={{
              scale: smoothScale,
              transformOrigin,
            }}
          >
            <motion.button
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
                bouncing && !reduceMotion
                  ? { duration: 0.58, times: [0, 0.28, 0.54, 0.78, 1], ease: EASE_APPLE }
                  : { duration: 0.18, ease: EASE_APPLE }
              }
              className="swhi-focus-ring relative h-full w-full rounded-[22.5%] p-0"
            >
              <AppIcon icon={icon} name={label} size={size} fluid accentColor={accentColor} />
            </motion.button>
          </motion.div>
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

      {/* macOS running indicator dot tucked neatly inside Dock baseline (never distorted by icon scale) */}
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
