import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { selectDockEntries } from '@swhi/system-core';
import { AppIcon } from '@swhi/system-ui';
import { Pin, PinOff, X } from 'lucide-react';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';

/**
 * macOS-grade Dock preserving ThanasOS cosine-bell magnification curve & glass finish,
 * powered strictly by SystemCore selectors (single source of truth).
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
  const [pointerAxis, setPointerAxis] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    appId: string;
    x: number;
    y: number;
    pinned: boolean;
    windowId: string | null;
  } | null>(null);
  const [bouncingId, setBouncingId] = useState<string | null>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const isVertical = dockPrefs.position === 'left' || dockPrefs.position === 'right';
  const baseSize = dockPrefs.iconSize;
  const maxScale = dockPrefs.magnification && !reduceMotion ? 1.42 : 1.0;
  const effectRadius = 120;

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

  const computeScale = useCallback(
    (itemIndex: number): number => {
      if (pointerAxis === null || maxScale <= 1 || isVertical) return 1;
      const step = baseSize + 10;
      const center = itemIndex * step + baseSize / 2;
      const dist = Math.abs(pointerAxis - center);
      if (dist > effectRadius) return 1;
      // Cosine-bell magnification curve inherited from ThanasOS
      const factor = (1 + Math.cos((dist / effectRadius) * Math.PI)) / 2;
      return 1 + factor * (maxScale - 1);
    },
    [pointerAxis, maxScale, baseSize, isVertical]
  );

  const triggerBounce = (id: string) => {
    if (reduceMotion) return;
    setBouncingId(id);
    window.setTimeout(() => setBouncingId((curr) => (curr === id ? null : curr)), 260);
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
      ? `left-2.5 top-1/2 -translate-y-1/2 flex-col ${hiddenByAutoHide ? '-translate-x-[110%] opacity-0' : 'translate-x-0 opacity-100'}`
      : dockPrefs.position === 'right'
        ? `right-2.5 top-1/2 -translate-y-1/2 flex-col ${hiddenByAutoHide ? 'translate-x-[110%] opacity-0' : 'translate-x-0 opacity-100'}`
        : `bottom-2.5 left-1/2 -translate-x-1/2 flex-row ${hiddenByAutoHide ? 'translate-y-[110%] opacity-0' : 'translate-y-0 opacity-100'}`;

  return (
    <>
      {dockPrefs.autoHide && (
        <div
          aria-hidden="true"
          onMouseEnter={() => setHovered(true)}
          className={
            dockPrefs.position === 'left'
              ? 'fixed bottom-0 left-0 top-7 z-[510] w-5'
              : dockPrefs.position === 'right'
                ? 'fixed bottom-0 right-0 top-7 z-[510] w-5'
                : 'fixed bottom-0 left-0 right-0 z-[510] h-5'
          }
        />
      )}

      <nav
        ref={dockRef}
        aria-label="程序坞"
        data-testid="system-dock"
        onMouseEnter={() => setHovered(true)}
        onMouseMove={(e) => {
          if (isVertical || !dockPrefs.magnification || reduceMotion || !dockRef.current) return;
          const rect = dockRef.current.getBoundingClientRect();
          setPointerAxis(e.clientX - rect.left - 12);
        }}
        onMouseLeave={() => {
          setHovered(false);
          setPointerAxis(null);
        }}
        className={`fixed z-[520] flex items-end gap-2.5 rounded-[22px] p-2.5 transition-all duration-300 ${positionClasses}`}
        style={{
          background: 'var(--swhi-dock-bg)',
          border: '1px solid var(--swhi-dock-border)',
          backdropFilter: 'blur(48px) saturate(190%)',
          WebkitBackdropFilter: 'blur(48px) saturate(190%)',
          boxShadow:
            '0 18px 44px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(0,0,0,0.2)',
        }}
      >
        {/* Launchpad Built-in System Trigger */}
        <DockTile
          label="启动台"
          icon="icon:launchpad"
          size={baseSize}
          scale={computeScale(0)}
          active={activeOverlay === 'launchpad'}
          bouncing={bouncingId === '__launchpad'}
          testId="dock-launchpad"
          onClick={() => {
            triggerBounce('__launchpad');
            core.toggleOverlay('launchpad');
          }}
        />

        {dockEntries.length > 0 && (
          <div
            aria-hidden="true"
            className={isVertical ? 'h-px w-9 bg-white/20' : 'mx-0.5 h-10 w-px self-center bg-white/20'}
          />
        )}

        {/* Authorized Pinned & Running Business Apps (Single Source of Truth) */}
        {dockEntries.map((entry, idx) => (
          <DockTile
            key={entry.app.manifest.id}
            label={entry.app.manifest.name}
            icon={entry.app.manifest.icon}
            accentColor={entry.app.manifest.accentColor}
            size={baseSize}
            scale={computeScale(idx + 1)}
            running={entry.running}
            minimized={entry.minimized}
            active={entry.focused}
            bouncing={bouncingId === entry.app.manifest.id}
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
          className={isVertical ? 'h-px w-9 bg-white/20' : 'mx-0.5 h-10 w-px self-center bg-white/20'}
        />

        {/* System Settings Built-in Surface */}
        <DockTile
          label="系统设置"
          icon="icon:settings"
          size={baseSize}
          scale={computeScale(dockEntries.length + 1)}
          active={settingsOpen}
          running={settingsOpen}
          bouncing={bouncingId === '__settings'}
          testId="dock-settings"
          onClick={() => {
            triggerBounce('__settings');
            core.setSettingsOpen(!settingsOpen);
          }}
        />
      </nav>

      {/* Dock Context Menu */}
      {contextMenu && (
        <div
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
          className="swhi-glass-strong fixed z-[700] w-44 rounded-xl p-1.5 text-xs text-foreground shadow-2xl"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              workspace.togglePinApp(contextMenu.appId);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-primary hover:text-primary-foreground"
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
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-destructive hover:bg-destructive hover:text-destructive-foreground"
            >
              <X className="h-3.5 w-3.5" />
              <span>关闭应用窗口</span>
            </button>
          )}
        </div>
      )}
    </>
  );
};

interface DockTileProps {
  label: string;
  icon: string;
  accentColor?: string;
  size: number;
  scale: number;
  running?: boolean;
  minimized?: boolean;
  active?: boolean;
  bouncing?: boolean;
  testId?: string;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

const DockTile: React.FC<DockTileProps> = ({
  label,
  icon,
  accentColor,
  size,
  scale,
  running,
  minimized,
  active,
  bouncing,
  testId,
  onClick,
  onContextMenu,
}) => {
  const scaled = Math.round(size * scale);
  return (
    <div className="group relative flex flex-col items-center">
      <div
        role="tooltip"
        className="pointer-events-none absolute -top-9 whitespace-nowrap rounded-lg bg-black/80 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg backdrop-blur-md transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {label}
      </div>
      <button
        type="button"
        data-testid={testId}
        aria-label={label}
        onClick={onClick}
        onContextMenu={onContextMenu}
        className="swhi-focus-ring relative flex items-center justify-center rounded-2xl transition-transform duration-150"
        style={{
          width: scaled,
          height: scaled,
          transform: bouncing ? 'translateY(-10px)' : undefined,
        }}
      >
        <AppIcon
          icon={icon}
          name={label}
          size={scaled}
          accentColor={accentColor}
          className={active ? 'ring-2 ring-white/70' : undefined}
        />
      </button>
      {running && (
        <span
          aria-hidden="true"
          className={`mt-1 h-1.5 w-1.5 rounded-full ${
            minimized ? 'bg-white/45' : 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]'
          }`}
        />
      )}
    </div>
  );
};
