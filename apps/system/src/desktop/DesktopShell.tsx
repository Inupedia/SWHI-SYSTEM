import React, { useEffect, useState } from 'react';
import { selectIsSettingsFrontmost } from '@swhi/system-core';
import { CloseButton, WallpaperLayer } from '@swhi/system-ui';
import { AlertCircle, Monitor } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { ControlCenterPanel } from '../control-center/ControlCenterPanel';
import { Dock } from '../dock/Dock';
import { IntelligencePanel } from '../intelligence/IntelligencePanel';
import { LaunchpadOverlay } from '../launchpad/LaunchpadOverlay';
import { LockScreenOverlay } from '../login/LockScreenOverlay';
import { MenuBar } from '../menubar/MenuBar';
import { MissionControlProvider } from '../mission-control/MissionControlContext';
import { MissionControlOverlay } from '../mission-control/MissionControlOverlay';
import { NotificationCenterPanel } from '../notifications/NotificationCenterPanel';
import { SettingsWindow } from '../settings/SettingsWindow';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { SpotlightOverlay } from '../spotlight/SpotlightOverlay';
import { AppSwitcherOverlay } from '../switcher/AppSwitcherOverlay';
import { WidgetBoard } from '../widgets/WidgetBoard';
import { WindowLayer } from '../windows/WindowLayer';

export const DesktopShell: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const session = useWorkspaceSnapshot((s) => s.session);
  const wallpaperId = useWorkspaceSnapshot((s) => s.preferences.wallpaperId);
  const banner = useWorkspaceSnapshot((s) => s.bannerMessage);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const windows = useSystemSelector((s) => s.windows);
  const focusedWindowId = useSystemSelector((s) => s.focusedWindowId);
  const settingsFrontmost = useSystemSelector(selectIsSettingsFrontmost);
  const locked = session?.status === 'locked';

  const [narrowWarning, setNarrowWarning] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 900
  );

  useEffect(() => {
    const onResize = () => setNarrowWarning(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Dismiss non-modal shell panels when user clicks into a cross-origin app iframe (window blur)
  useEffect(() => {
    if (
      activeOverlay !== 'control-center' &&
      activeOverlay !== 'notifications' &&
      activeOverlay !== 'intelligence'
    ) {
      return;
    }
    const onBlur = () => {
      if (document.activeElement instanceof HTMLIFrameElement) {
        core.setOverlay('none');
      }
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [activeOverlay, core]);

  // Global keyboard shortcuts (Ctrl/Meta+K Spotlight, Escape overlay close, window shortcuts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Security & UX invariant: never trigger desktop shortcuts while session is locked
      if (locked) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        core.toggleOverlay('spotlight');
        return;
      }
      if (e.key === 'F3' || (e.ctrlKey && e.key === 'ArrowUp')) {
        const target = e.target instanceof HTMLElement ? e.target : null;
        const typing = Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT' ||
              target.isContentEditable)
        );
        if (!typing) {
          e.preventDefault();
          core.toggleOverlay('mission-control');
          return;
        }
      }
      if (e.key === 'Escape' && activeOverlay !== 'none') {
        // Let Launchpad/Spotlight/Mission Control handle their own Escape (e.g. clearing search / restoring opener focus)
        if (
          activeOverlay === 'launchpad' ||
          activeOverlay === 'spotlight' ||
          activeOverlay === 'mission-control'
        ) {
          return;
        }
        e.preventDefault();
        core.setOverlay('none');
        return;
      }
      if (activeOverlay !== 'none') return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      if (typing || !(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (settingsFrontmost && (key === 'w' || key === 'm')) {
        e.preventDefault();
        if (key === 'w') core.setSettingsOpen(false);
        else core.setSettingsMinimized(true);
        return;
      }
      if (!focusedWindowId) return;
      if (key === 'w' || key === 'm' || (e.altKey && key === 'f')) {
        e.preventDefault();
        const action = key === 'w' ? 'close' : key === 'm' ? 'minimize' : 'maximize';
        window.dispatchEvent(new CustomEvent('swhi-window-action', { detail: { id: focusedWindowId, action } }));
        return;
      }
      if (e.key === '`') {
        const ordered = Object.values(windows)
          .filter((win) => win.mode !== 'minimized')
          .sort((a, b) => b.zIndex - a.zIndex);
        if (ordered.length < 2) return;
        e.preventDefault();
        const index = ordered.findIndex((win) => win.id === focusedWindowId);
        const step = e.shiftKey ? -1 : 1;
        const next = ordered[(index + step + ordered.length) % ordered.length];
        if (next) core.focusWindow(next.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [core, activeOverlay, focusedWindowId, windows, settingsFrontmost, locked]);

  return (
    <>
    <div
      data-testid="desktop-shell"
      inert={locked || undefined}
      className="relative h-screen w-screen overflow-hidden"
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <WallpaperLayer wallpaperId={wallpaperId} />

      <MenuBar />

      {/* Narrow viewport graceful notice (non-blocking, plan.md §8.2) */}
      {narrowWarning && (
        <div className="fixed left-1/2 top-9 z-[540] flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/75 px-4 py-1.5 text-supporting text-white backdrop-blur-md">
          <Monitor className="h-3.5 w-3.5 text-primary" />
          <span>当前视窗较窄，建议使用桌面宽屏（≥1280×720）以获得完整多窗口体验</span>
          <CloseButton
            size="sm"
            tone="on-dark"
            aria-label="关闭提示"
            onClick={() => setNarrowWarning(false)}
          />
        </div>
      )}

      {/* Controlled System Banner (deep link errors, offline notices) */}
      {banner && (
        <div
          role="alert"
          data-testid="system-banner"
          className="fixed left-1/2 top-10 z-[690] flex max-w-lg -translate-x-1/2 items-center gap-2.5 rounded-xl border border-warning/40 bg-popover px-4 py-2 text-supporting text-warning shadow-md"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-warning" />
          <span>{banner.text}</span>
          <CloseButton
            size="sm"
            tone="subtle"
            aria-label="关闭系统提示"
            onClick={() => workspace.clearBanner()}
            className="ml-1"
          />
        </div>
      )}

      {/* Desktop Widget Surface (recedes smoothly with spatial depth when Launchpad or Mission Control opens) */}
      <main
        className="relative z-10 h-full w-full overflow-visible p-6 pt-12"
        style={{
          transform:
            (activeOverlay === 'launchpad' || activeOverlay === 'mission-control') && !reduceMotion
              ? 'scale(0.95)'
              : undefined,
          opacity: activeOverlay === 'launchpad' || activeOverlay === 'mission-control' ? 0.35 : 1,
          transition: reduceMotion
            ? undefined
            : 'transform 340ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity 280ms ease',
        }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && activeOverlay !== 'none') {
            core.setOverlay('none');
          }
        }}
      >
        <ShellErrorBoundary areaLabel="桌面小组件">
          <WidgetBoard />
        </ShellErrorBoundary>
      </main>

      {/* Window Layer + Real-Window Mission Control Coordinator */}
      <MissionControlProvider>
        <ShellErrorBoundary areaLabel="窗口管理器">
          <WindowLayer />
        </ShellErrorBoundary>

        {/* Built-in System Surfaces & Overlays */}
        <SettingsWindow />
        <MissionControlOverlay />
      </MissionControlProvider>
      <LaunchpadOverlay />
      <AppSwitcherOverlay />
      <SpotlightOverlay />
      <ControlCenterPanel />
      <NotificationCenterPanel />
      <IntelligencePanel />
      <Dock />

    </div>
    {locked && <LockScreenOverlay />}
    </>
  );
};
