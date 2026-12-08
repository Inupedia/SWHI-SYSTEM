import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from '@swhi/system-ui/motion';
import { selectDockEntries } from '@swhi/system-core';
import { AppIcon } from '@swhi/system-ui';
import { PauseCircle, Pin, PinOff, X } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, SPRING_POPOVER, pickTransition } from '../motion/tokens';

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

  const dockEntries = useMemo(
    () =>
      selectDockEntries(
        {
          catalog,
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
    [catalog, windows, focusedWindowId, dockPrefs.pinnedAppIds, core, activeOverlay, settingsOpen, settingsMinimized]
  );

  const [hovered, setHovered] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    appId: string;
    x: number;
    y: number;
    pinned: boolean;
    windowId: string | null;
  } | null>(null);
  const [bounceTokens, setBounceTokens] = useState<Record<string, number>>({});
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
    if (!contextMenu) return;
    const onClose = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', onClose);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onClose);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const triggerBounce = (id: string) => {
    if (reduceMotion) return;
    setBounceTokens((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  };

  const handleDockAppClick = (appId: string, windowId: string | null, minimized: boolean) => {
    if (!windowId) {
      triggerBounce(appId);
    }
    if (windowId && minimized) {
      core.restoreWindow(windowId);
      return;
    }
    if (windowId && focusedWindowId === windowId) {
      core.minimizeWindow(windowId);
      return;
    }
    core.launchApp(appId);
  };

  const hiddenByAutoHide = dockPrefs.autoHide && !hovered && !contextMenu;

  const positionClasses =
    dockPrefs.position === 'left'
      ? `left-3 top-1/2 -translate-y-1/2 flex-col items-start ${hiddenByAutoHide ? '-translate-x-[120%] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'}`
      : dockPrefs.position === 'right'
        ? `right-3 top-1/2 -translate-y-1/2 flex-col items-end ${hiddenByAutoHide ? 'translate-x-[120%] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'}`
        : `bottom-2.5 left-1/2 -translate-x-1/2 flex-row items-end ${hiddenByAutoHide ? 'translate-y-[120%] opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'}`;

  return (
    <>
      {dockPrefs.autoHide && (
        <div
          aria-hidden="true"
          onMouseEnter={() => setHovered(true)}
          className={
            dockPrefs.position === 'left'
              ? 'fixed bottom-0 left-0 top-7 z-[610] w-2'
              : dockPrefs.position === 'right'
                ? 'fixed bottom-0 right-0 top-7 z-[610] w-2'
                : 'fixed bottom-0 left-0 right-0 z-[610] h-2'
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
        className={`fixed z-[620] flex overflow-visible rounded-[22px] ${positionClasses}`}
        style={{
          gap: `${DOCK_GAP}px`,
          padding: isVertical
            ? `${DOCK_PAD}px 10px`
            : `8px ${DOCK_PAD}px 11px ${DOCK_PAD}px`,
          height: isVertical ? undefined : `${baseSize + 19}px`,
          width: isVertical ? `${baseSize + 20}px` : undefined,
          background: 'var(--swhi-dock-bg)',
          border: '0.5px solid var(--swhi-dock-border)',
          backdropFilter: 'blur(36px) saturate(190%)',
          WebkitBackdropFilter: 'blur(36px) saturate(190%)',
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
          bounceToken={bounceTokens.__launchpad ?? 0}
          testId="dock-launchpad"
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
          bounceToken={bounceTokens.__spotlight ?? 0}
          testId="dock-spotlight"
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
        {dockEntries.map((entry) => (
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
            bounceToken={bounceTokens[entry.app.manifest.id] ?? 0}
            testId={`dock-app-${entry.app.manifest.id}`}
            onClick={() =>
              handleDockAppClick(entry.app.manifest.id, entry.windowId, entry.minimized)
            }
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu({
                appId: entry.app.manifest.id,
                x: Math.min(window.innerWidth - 190, e.clientX),
                y: Math.max(40, e.clientY - 120),
                pinned: entry.pinned,
                windowId: entry.windowId,
              });
            }}
          />
        ))}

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
          bounceToken={bounceTokens.__settings ?? 0}
          testId="dock-settings"
          onClick={() => {
            if (!settingsOpen) {
              core.setSettingsOpen(true);
            } else if (settingsMinimized) {
              core.setSettingsMinimized(false);
            } else {
              core.setSettingsMinimized(true);
            }
          }}
        />
      </nav>

      {/* Dock Context Menu */}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            role="menu"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.94, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, scale: 0.95, y: 4 }}
            transition={pickTransition(reduceMotion, SPRING_POPOVER)}
            onMouseDown={(e) => e.stopPropagation()}
            className="swhi-glass-strong fixed z-[700] w-44 rounded-xl p-1.5 text-xs text-foreground shadow-2xl"
            style={{ left: contextMenu.x, top: contextMenu.y, transformOrigin: 'bottom left' }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                workspace.togglePinApp(contextMenu.appId);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-primary hover:text-primary-foreground"
            >
              {contextMenu.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
              <span>{contextMenu.pinned ? '从程序坞移除' : '固定到程序坞'}</span>
            </button>
            {contextMenu.windowId &&
              windows[contextMenu.windowId]?.runtimeState !== 'unloaded' &&
              !windows[contextMenu.windowId]?.dirty && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`dock-suspend-${contextMenu.appId}`}
                  title="卸载后台 iframe 释放内存（再次点击图标将按当前路由恢复，页面内未提交草稿将被重置）"
                  onClick={() => {
                    core.unloadWindow(contextMenu.windowId!);
                    setContextMenu(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-primary hover:text-primary-foreground"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  <span>挂起释放内存</span>
                </button>
              )}
            {contextMenu.windowId && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  core.closeWindow(contextMenu.windowId!);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-destructive transition-colors hover:bg-destructive hover:text-destructive-foreground"
              >
                <X className="h-3.5 w-3.5" />
                <span>关闭应用窗口</span>
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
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
  bounceToken: number;
  testId?: string;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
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
  bounceToken,
  testId,
  onClick,
  onContextMenu,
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

  const tooltipPosClass =
    dockPosition === 'left'
      ? 'left-full ml-3 top-1/2 -translate-y-1/2'
      : dockPosition === 'right'
        ? 'right-full mr-3 top-1/2 -translate-y-1/2'
        : 'bottom-full mb-3 left-1/2 -translate-x-1/2';

  const dotPosClass =
    dockPosition === 'left'
      ? '-left-2 top-1/2 -translate-y-1/2'
      : dockPosition === 'right'
        ? '-right-2 top-1/2 -translate-y-1/2'
        : '-bottom-[7px] left-1/2 -translate-x-1/2';

  return (
    <motion.div
      className="group relative flex shrink-0 items-center justify-center overflow-visible"
      style={{
        width: smoothSize,
        height: smoothSize,
      }}
    >
        {/* Floating macOS-style label tooltip with crisp contrast on light & dark surfaces */}
      <div
        role="tooltip"
        data-testid={testId ? `${testId}-tooltip` : undefined}
        className={`pointer-events-none absolute ${tooltipPosClass} z-50 translate-y-1 whitespace-nowrap rounded-lg border border-white/20 bg-neutral-950/95 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-xl backdrop-blur-md transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100`}
      >
        {label}
        {!isVertical && (
          <span
            aria-hidden="true"
            className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-b border-r border-white/20 bg-neutral-950/95"
          />
        )}
      </div>

      {/* Subtle click-launch hop (only on new launch, never detaching icon from Dock) */}
      <motion.button
        key={bounceToken}
        type="button"
        data-testid={testId}
        aria-label={label}
        onClick={onClick}
        onContextMenu={onContextMenu}
        initial={false}
        animate={
          bounceToken > 0 && !reduceMotion
            ? { y: isVertical ? 0 : [0, -10, 0] }
            : undefined
        }
        whileTap={reduceMotion ? undefined : { scale: 0.92 }}
        transition={{ duration: 0.3, ease: EASE_APPLE }}
        className="swhi-focus-ring relative h-full w-full rounded-[22.5%] p-0"
      >
        <AppIcon icon={icon} name={label} size={size} fluid accentColor={accentColor} />
      </motion.button>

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
              minimized
                ? 'bg-neutral-400/70 dark:bg-white/40'
                : 'bg-neutral-800/85 dark:bg-white/95 dark:shadow-[0_0_5px_rgba(255,255,255,0.75)]'
            }`}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
};
