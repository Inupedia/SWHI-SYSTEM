import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { selectDockEntries } from '@swhi/system-core';
import { AppIcon } from '@swhi/system-ui';
import { Pin, PinOff, X } from 'lucide-react';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, SPRING_DOCK_MAGNIFY, SPRING_POPOVER, pickTransition } from '../motion/tokens';

/**
 * macOS-grade Dock powered by zero-React-re-render Framer Motion MotionValues + springs
 * (cosine-bell magnification curve inspired by ThanasOS & macOS Sequoia) backed strictly
 * by SystemCore selectors.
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
          activeContext: null,
        },
        dockPrefs.pinnedAppIds
      ),
    [catalog, windows, focusedWindowId, dockPrefs.pinnedAppIds, core, activeOverlay, settingsOpen]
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

  // GPU-driven pointer coordinate: updates on pointer move with ZERO React re-renders
  const mouseAxis = useMotionValue(Infinity);

  const isVertical = dockPrefs.position === 'left' || dockPrefs.position === 'right';
  const baseSize = dockPrefs.iconSize;
  const magnificationEnabled = dockPrefs.magnification && !reduceMotion;
  const maxScale = magnificationEnabled ? 1.52 : 1.0;

  useEffect(() => {
    if (!magnificationEnabled) {
      mouseAxis.set(Infinity);
    }
  }, [magnificationEnabled, mouseAxis]);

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
    triggerBounce(appId);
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
      ? `left-2.5 top-1/2 -translate-y-1/2 flex-col ${hiddenByAutoHide ? '-translate-x-[115%] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'}`
      : dockPrefs.position === 'right'
        ? `right-2.5 top-1/2 -translate-y-1/2 flex-col ${hiddenByAutoHide ? 'translate-x-[115%] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'}`
        : `bottom-2.5 left-1/2 -translate-x-1/2 flex-row ${hiddenByAutoHide ? 'translate-y-[115%] opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'}`;

  return (
    <>
      {dockPrefs.autoHide && (
        <div
          aria-hidden="true"
          onMouseEnter={() => setHovered(true)}
          className={
            dockPrefs.position === 'left'
              ? 'fixed bottom-0 left-0 top-7 z-[510] w-6'
              : dockPrefs.position === 'right'
                ? 'fixed bottom-0 right-0 top-7 z-[510] w-6'
                : 'fixed bottom-0 left-0 right-0 z-[510] h-6'
          }
        />
      )}

      <nav
        aria-label="程序坞"
        data-testid="system-dock"
        onMouseEnter={() => setHovered(true)}
        onMouseMove={(e) => {
          if (!magnificationEnabled) return;
          mouseAxis.set(isVertical ? e.clientY : e.clientX);
        }}
        onMouseLeave={() => {
          setHovered(false);
          mouseAxis.set(Infinity);
        }}
        className={`fixed z-[520] flex items-end gap-2.5 rounded-[24px] p-2.5 ${positionClasses}`}
        style={{
          background: 'var(--swhi-dock-bg)',
          border: '1px solid var(--swhi-dock-border)',
          backdropFilter: 'blur(48px) saturate(190%)',
          WebkitBackdropFilter: 'blur(48px) saturate(190%)',
          boxShadow:
            '0 18px 44px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(0,0,0,0.2)',
          // Transition ONLY transform & opacity for auto-hide; never fight per-frame spring tile width!
          transition: reduceMotion
            ? undefined
            : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease',
          willChange: 'transform',
        }}
      >
        {/* Launchpad Built-in System Trigger */}
        <DockTile
          label="启动台"
          icon="icon:launchpad"
          size={baseSize}
          maxScale={maxScale}
          isVertical={isVertical}
          dockPosition={dockPrefs.position}
          mouseAxis={mouseAxis}
          reduceMotion={reduceMotion}
          active={activeOverlay === 'launchpad'}
          bounceToken={bounceTokens.__launchpad ?? 0}
          testId="dock-launchpad"
          onClick={() => {
            triggerBounce('__launchpad');
            core.toggleOverlay('launchpad');
          }}
        />

        {dockEntries.length > 0 && (
          <div
            aria-hidden="true"
            className={
              isVertical ? 'my-0.5 h-px w-9 self-center bg-white/20' : 'mx-0.5 h-10 w-px self-center bg-white/20'
            }
          />
        )}

        {/* Authorized Pinned & Running Business Apps (Single Source of Truth) */}
        {dockEntries.map((entry) => (
          <DockTile
            key={entry.app.manifest.id}
            label={entry.app.manifest.name}
            icon={entry.app.manifest.icon}
            accentColor={entry.app.manifest.accentColor}
            size={baseSize}
            maxScale={maxScale}
            isVertical={isVertical}
            dockPosition={dockPrefs.position}
            mouseAxis={mouseAxis}
            reduceMotion={reduceMotion}
            running={entry.running}
            minimized={entry.minimized}
            active={entry.focused}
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
          className={
            isVertical ? 'my-0.5 h-px w-9 self-center bg-white/20' : 'mx-0.5 h-10 w-px self-center bg-white/20'
          }
        />

        {/* System Settings Built-in Surface */}
        <DockTile
          label="系统设置"
          icon="icon:settings"
          size={baseSize}
          maxScale={maxScale}
          isVertical={isVertical}
          dockPosition={dockPrefs.position}
          mouseAxis={mouseAxis}
          reduceMotion={reduceMotion}
          active={settingsOpen}
          running={settingsOpen}
          bounceToken={bounceTokens.__settings ?? 0}
          testId="dock-settings"
          onClick={() => {
            triggerBounce('__settings');
            core.setSettingsOpen(!settingsOpen);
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
  isVertical: boolean;
  dockPosition: 'bottom' | 'left' | 'right';
  mouseAxis: MotionValue<number>;
  reduceMotion: boolean;
  running?: boolean;
  minimized?: boolean;
  active?: boolean;
  bounceToken: number;
  testId?: string;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

const EFFECT_RADIUS = 150;

const DockTile: React.FC<DockTileProps> = ({
  label,
  icon,
  accentColor,
  size,
  maxScale,
  isVertical,
  dockPosition,
  mouseAxis,
  reduceMotion,
  running,
  minimized,
  active,
  bounceToken,
  testId,
  onClick,
  onContextMenu,
}) => {
  const slotRef = useRef<HTMLDivElement>(null);

  const targetScale = useTransform(mouseAxis, (axisVal) => {
    if (!Number.isFinite(axisVal) || maxScale <= 1 || !slotRef.current) return 1;
    const rect = slotRef.current.getBoundingClientRect();
    const center = isVertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
    const dist = Math.abs(axisVal - center);
    if (dist >= EFFECT_RADIUS) return 1;
    // Smooth cosine-bell magnification curve
    const factor = (1 + Math.cos((dist / EFFECT_RADIUS) * Math.PI)) / 2;
    return 1 + factor * (maxScale - 1);
  });

  const smoothScale = useSpring(targetScale, SPRING_DOCK_MAGNIFY);
  const slotSize = useTransform(smoothScale, (s) => size * s);
  const hoverLift = useTransform(smoothScale, (s) => {
    const delta = (s - 1) * 14;
    if (dockPosition === 'left') return delta;
    if (dockPosition === 'right') return -delta;
    return -delta;
  });

  const tooltipPosClass =
    dockPosition === 'left'
      ? 'left-full ml-3 top-1/2 -translate-y-1/2'
      : dockPosition === 'right'
        ? 'right-full mr-3 top-1/2 -translate-y-1/2'
        : '-top-10 left-1/2 -translate-x-1/2';

  return (
    <motion.div
      ref={slotRef}
      className="group relative flex flex-col items-center justify-end"
      style={{
        width: isVertical ? size : slotSize,
        height: isVertical ? slotSize : size,
      }}
    >
      <div
        role="tooltip"
        className={`pointer-events-none absolute ${tooltipPosClass} translate-y-1 whitespace-nowrap rounded-lg bg-black/82 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg backdrop-blur-md transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100`}
      >
        {label}
      </div>

      <motion.div
        key={bounceToken}
        initial={false}
        animate={
          bounceToken > 0 && !reduceMotion
            ? {
                y: isVertical ? 0 : [0, -16, 0, -6, 0],
                x: dockPosition === 'left' ? [0, 12, 0, 4, 0] : dockPosition === 'right' ? [0, -12, 0, -4, 0] : 0,
              }
            : undefined
        }
        transition={{ duration: 0.42, ease: EASE_APPLE }}
        style={{
          y: isVertical ? 0 : hoverLift,
          x: isVertical ? hoverLift : 0,
          willChange: 'transform',
        }}
      >
        <motion.button
          type="button"
          data-testid={testId}
          aria-label={label}
          onClick={onClick}
          onContextMenu={onContextMenu}
          whileTap={reduceMotion ? undefined : { scale: 0.92 }}
          className="swhi-focus-ring relative flex items-center justify-center rounded-2xl"
          style={{
            width: size,
            height: size,
            scale: smoothScale,
            transformOrigin:
              dockPosition === 'left'
                ? 'center left'
                : dockPosition === 'right'
                  ? 'center right'
                  : 'bottom center',
            willChange: 'transform',
          }}
        >
          <AppIcon
            icon={icon}
            name={label}
            size={size}
            accentColor={accentColor}
            className={active ? 'ring-2 ring-white/75' : undefined}
          />
        </motion.button>
      </motion.div>

      <AnimatePresence>
        {running && (
          <motion.span
            aria-hidden="true"
            initial={reduceMotion ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reduceMotion ? undefined : { scale: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_APPLE }}
            className={`pointer-events-none absolute -bottom-1.5 h-1 w-1 rounded-full ${
              minimized ? 'bg-white/45' : 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.85)]'
            }`}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
};
