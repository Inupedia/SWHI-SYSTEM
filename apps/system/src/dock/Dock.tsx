import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from '@swhi/system-ui/motion';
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
import { EASE_APPLE } from '../motion/tokens';

const DOCK_GAP = 10;
const DOCK_PAD = 12;
const DIVIDER_SPAN = 13; // 1px divider + 6px breathing space each side
const EFFECT_RADIUS = 140;
const DOCK_SPRING = {
  mass: 0.12,
  stiffness: 220,
  damping: 18,
} as const;

/**
 * Mature macOS-style Dock:
 * - Zero React re-renders on pointer move (pure MotionValue + useSpring)
 * - Normalized resting-coordinate distance math (zero feedback-loop jitter/wobble)
 * - Icons grow smoothly upward from a locked bottom baseline inside a fixed-height frosted capsule
 * - Running/minimized state indicated solely by a clean 4px dot tucked inside the bottom padding
 * - Stays above Launchpad (z-620 > z-600) and below Spotlight (z-650)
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
  const bounceTimerRef = useRef<number | null>(null);
  const dockRef = useRef<HTMLElement>(null);

  // Normalized cursor coordinate in unscaled resting space (Infinity when pointer leaves Dock)
  const restingCursor = useMotionValue(Infinity);

  const isVertical = dockPrefs.position === 'left' || dockPrefs.position === 'right';
  const baseSize = dockPrefs.iconSize;
  const magnificationEnabled = dockPrefs.magnification && !reduceMotion;
  const maxScale = magnificationEnabled ? 1.46 : 1.0;

  // Precompute deterministic resting centers for every icon so magnification math never self-oscillates
  const layoutGeometry = useMemo(() => {
    let cursor = 0;
    const centers: Record<string, number> = {};

    // Built-in Launchpad
    centers.__launchpad = cursor + baseSize / 2;
    cursor += baseSize + DOCK_GAP;

    // Built-in Spotlight
    centers.__spotlight = cursor + baseSize / 2;
    cursor += baseSize;

    // Divider before authorized apps (if any)
    if (dockEntries.length > 0) {
      cursor += DOCK_GAP + DIVIDER_SPAN + DOCK_GAP;
      for (let i = 0; i < dockEntries.length; i++) {
        const id = dockEntries[i]!.app.manifest.id;
        centers[id] = cursor + baseSize / 2;
        cursor += baseSize + (i < dockEntries.length - 1 ? DOCK_GAP : 0);
      }
    }

    // Divider before System Settings
    cursor += DOCK_GAP + DIVIDER_SPAN + DOCK_GAP;
    centers.__settings = cursor + baseSize / 2;
    cursor += baseSize;

    return { centers, totalSpan: cursor };
  }, [baseSize, dockEntries]);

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
    };
  }, []);

  const fitScale = Math.min(
    1,
    Math.max(0.72, (viewportSpan - 32) / (layoutGeometry.totalSpan + DOCK_PAD * 2))
  );

  const triggerBounce = (id: string) => {
    if (reduceMotion) return;
    if (bounceTimerRef.current !== null) window.clearTimeout(bounceTimerRef.current);
    setBouncingId(id);
    bounceTimerRef.current = window.setTimeout(() => {
      bounceTimerRef.current = null;
      setBouncingId((current) => (current === id ? null : current));
    }, 340);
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

  const hiddenByAutoHide = dockPrefs.autoHide && !hovered && !dockMenuAppId;

  const positionClasses =
    dockPrefs.position === 'left'
      ? `left-3 top-1/2 -translate-y-1/2 flex-col items-start ${hiddenByAutoHide ? '-translate-x-[120%] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'}`
      : dockPrefs.position === 'right'
        ? `right-3 top-1/2 -translate-y-1/2 flex-col items-end ${hiddenByAutoHide ? 'translate-x-[120%] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'}`
        : `bottom-2.5 left-1/2 -translate-x-1/2 flex-row items-end ${hiddenByAutoHide ? 'translate-y-[120%] opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'}`;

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

      <nav
        ref={dockRef}
        aria-label="程序坞"
        data-testid="system-dock"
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
        className={`swhi-dock-glass fixed z-[620] flex overflow-visible rounded-[22px] ${positionClasses}`}
        style={{
          gap: `${DOCK_GAP}px`,
          padding: isVertical
            ? `${DOCK_PAD}px 10px`
            : `8px ${DOCK_PAD}px 11px ${DOCK_PAD}px`,
          height: isVertical ? undefined : `${baseSize + 19}px`,
          width: isVertical ? `${baseSize + 20}px` : undefined,
          border: '0.5px solid var(--swhi-dock-border)',
          zoom: fitScale,
          boxShadow:
            '0 10px 30px -6px rgba(0,0,0,0.36), 0 2px 8px rgba(0,0,0,0.18), inset 0 0.5px 0 rgba(255,255,255,0.3), inset 0 -0.5px 0 rgba(0,0,0,0.2)',
          transition: reduceMotion
            ? undefined
            : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
          willChange: 'transform',
        }}
      >
        {/* Built-in Launchpad */}
        <DockTile
          label="启动台"
          icon="icon:launchpad"
          size={baseSize}
          maxScale={maxScale}
          restingCenter={layoutGeometry.centers.__launchpad!}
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
          label="全局搜索"
          icon="icon:spotlight"
          size={baseSize}
          maxScale={maxScale}
          restingCenter={layoutGeometry.centers.__spotlight!}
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
          <div
            aria-hidden="true"
            className="shrink-0 self-center rounded-full bg-black/15 dark:bg-white/20"
            style={
              isVertical
                ? { height: 1, width: Math.round(baseSize * 0.68), margin: '6px 0' }
                : { width: 1, height: Math.round(baseSize * 0.68), margin: '0 6px' }
            }
          />
        )}

        {/* Authorized Pinned & Running Business Apps */}
        {dockEntries.map((entry) => {
          const windowId = entry.windowId;
          const appWindow = windowId ? windows[windowId] : undefined;
          return (
            <DockTile
              key={entry.app.manifest.id}
              label={entry.app.manifest.name}
              icon={entry.app.manifest.icon}
              accentColor={entry.app.manifest.accentColor}
              size={baseSize}
              maxScale={maxScale}
              restingCenter={layoutGeometry.centers[entry.app.manifest.id]!}
              restingCursor={restingCursor}
              dockPosition={dockPrefs.position}
              reduceMotion={reduceMotion}
              running={entry.running}
              minimized={entry.minimized}
              suspended={appWindow?.runtimeState === 'unloaded'}
              bouncing={bouncingId === entry.app.manifest.id}
              testId={`dock-app-${entry.app.manifest.id}`}
              onClick={() => handleDockAppClick(entry.app.manifest.id, windowId, entry.minimized)}
              onMenuOpenChange={(open) =>
                setDockMenuAppId((current) => (open ? entry.app.manifest.id : current === entry.app.manifest.id ? null : current))
              }
              menu={
                <ContextMenuContent className="w-44">
                  <ContextMenuItem className="gap-2" onSelect={() => workspace.togglePinApp(entry.app.manifest.id)}>
                    {entry.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                    <span>{entry.pinned ? '从程序坞移除' : '固定到程序坞'}</span>
                  </ContextMenuItem>
                  {windowId && appWindow && appWindow.runtimeState !== 'unloaded' && !appWindow.dirty && (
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
                          new CustomEvent('swhi-window-action', { detail: { id: windowId, action: 'close' } })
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
        })}

        <div
          aria-hidden="true"
          className="shrink-0 self-center rounded-full bg-black/15 dark:bg-white/20"
          style={
            isVertical
              ? { height: 1, width: Math.round(baseSize * 0.68), margin: '6px 0' }
              : { width: 1, height: Math.round(baseSize * 0.68), margin: '0 6px' }
          }
        />

        {/* Built-in System Settings */}
        <DockTile
          label="系统设置"
          icon="icon:settings"
          size={baseSize}
          maxScale={maxScale}
          restingCenter={layoutGeometry.centers.__settings!}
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
            setDockMenuAppId((current) => (open ? '__settings' : current === '__settings' ? null : current))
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
                    <span>{settingsMinimized || !settingsFrontmost ? '显示系统设置' : '最小化系统设置'}</span>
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
      </nav>
    </>
    </TooltipProvider>
  );
};

interface DockTileProps {
  label: string;
  icon: string;
  accentColor?: string;
  size: number;
  maxScale: number;
  restingCenter: number;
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
  label,
  icon,
  accentColor,
  size,
  maxScale,
  restingCenter,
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

  const targetSize = useTransform(restingCursor, (cursorPos) => {
    if (!Number.isFinite(cursorPos) || maxScale <= 1) return size;
    const dist = Math.abs(cursorPos - restingCenter);
    if (dist >= EFFECT_RADIUS) return size;
    // Smooth cosine-bell curve (identical stability to ThanasOS & macOS Dock)
    const factor = (1 + Math.cos((dist / EFFECT_RADIUS) * Math.PI)) / 2;
    return size * (1 + factor * (maxScale - 1));
  });

  const smoothSize = useSpring(targetSize, DOCK_SPRING);

  const tooltipSide = dockPosition === 'left' ? 'right' : dockPosition === 'right' ? 'left' : 'top';

  const dotPosClass =
    dockPosition === 'left'
      ? '-left-2 top-1/2 -translate-y-1/2'
      : dockPosition === 'right'
        ? '-right-2 top-1/2 -translate-y-1/2'
        : '-bottom-[7px] left-1/2 -translate-x-1/2';

  const tile = (
    <motion.div
      className="relative flex shrink-0 items-center justify-center overflow-visible"
      style={{
        width: smoothSize,
        height: smoothSize,
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <motion.button
            type="button"
            data-testid={testId}
            aria-label={label}
            aria-expanded={expanded}
            aria-controls={controls}
            onClick={onClick}
            initial={false}
            animate={
              bouncing && !reduceMotion
                ? { y: isVertical ? 0 : [0, -10, 0] }
                : { y: 0 }
            }
            whileTap={reduceMotion ? undefined : { scale: 0.92 }}
            transition={{ duration: 0.3, ease: EASE_APPLE }}
            className="swhi-focus-ring relative h-full w-full rounded-[22.5%] p-0"
          >
            <AppIcon icon={icon} name={label} size={size} fluid accentColor={accentColor} />
          </motion.button>
        </TooltipTrigger>
        <TooltipContent
          side={tooltipSide}
          sideOffset={10}
          data-testid={testId ? `${testId}-tooltip` : undefined}
          className="pointer-events-none whitespace-nowrap"
        >
          {label}
        </TooltipContent>
      </Tooltip>

      {/* macOS running indicator dot tucked neatly inside bottom Dock padding */}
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
