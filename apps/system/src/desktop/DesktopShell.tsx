import React, { useEffect, useState } from 'react';
import { WallpaperLayer } from '@swhi/system-ui';
import { AlertCircle, Monitor, X } from 'lucide-react';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { ControlCenterPanel } from '../control-center/ControlCenterPanel';
import { Dock } from '../dock/Dock';
import { IntelligencePanel } from '../intelligence/IntelligencePanel';
import { LaunchpadOverlay } from '../launchpad/LaunchpadOverlay';
import { LockScreenOverlay } from '../login/LockScreenOverlay';
import { MenuBar } from '../menubar/MenuBar';
import { NotificationCenterPanel } from '../notifications/NotificationCenterPanel';
import { SettingsWindow } from '../settings/SettingsWindow';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { SpotlightOverlay } from '../spotlight/SpotlightOverlay';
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

  const [narrowWarning, setNarrowWarning] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 900
  );

  useEffect(() => {
    const onResize = () => setNarrowWarning(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Global keyboard shortcuts (Ctrl/Meta+K Spotlight, Escape overlay close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        core.toggleOverlay('spotlight');
        return;
      }
      if (e.key === 'Escape' && activeOverlay !== 'none') {
        e.preventDefault();
        core.setOverlay('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [core, activeOverlay]);

  return (
    <div
      data-testid="desktop-shell"
      className="relative h-screen w-screen overflow-hidden"
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <WallpaperLayer wallpaperId={wallpaperId} />

      <MenuBar />

      {/* Narrow viewport graceful notice (non-blocking, plan.md §8.2) */}
      {narrowWarning && (
        <div className="fixed left-1/2 top-9 z-[540] flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/75 px-4 py-1.5 text-xs text-white backdrop-blur-md">
          <Monitor className="h-3.5 w-3.5 text-primary" />
          <span>当前视窗较窄，建议使用桌面宽屏（≥1280×720）以获得完整多窗口体验</span>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => setNarrowWarning(false)}
            className="rounded-full p-0.5 hover:bg-white/20"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Controlled System Banner (deep link errors, offline notices) */}
      {banner && (
        <div
          role="alert"
          data-testid="system-banner"
          className="fixed left-1/2 top-10 z-[690] flex max-w-lg -translate-x-1/2 items-center gap-2.5 rounded-xl border border-amber-400/40 bg-black/80 px-4 py-2 text-xs text-amber-100 shadow-2xl backdrop-blur-xl"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>{banner.text}</span>
          <button
            type="button"
            aria-label="关闭系统提示"
            onClick={() => workspace.clearBanner()}
            className="ml-1 rounded-md p-0.5 hover:bg-white/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Desktop Widget Surface (recedes smoothly with spatial depth when Launchpad opens) */}
      <main
        className="relative z-10 h-full w-full overflow-visible p-6 pt-12"
        style={{
          transform: activeOverlay === 'launchpad' && !reduceMotion ? 'scale(0.95)' : 'scale(1)',
          opacity: activeOverlay === 'launchpad' ? 0.35 : 1,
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

      {/* Window Layer */}
      <ShellErrorBoundary areaLabel="窗口管理器">
        <WindowLayer />
      </ShellErrorBoundary>

      {/* Built-in System Surfaces & Overlays */}
      <SettingsWindow />
      <LaunchpadOverlay />
      <SpotlightOverlay />
      <ControlCenterPanel />
      <NotificationCenterPanel />
      <IntelligencePanel />
      <Dock />

      {/* Server-enforced Lock Screen */}
      {session?.status === 'locked' && <LockScreenOverlay />}
    </div>
  );
};
