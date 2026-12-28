import React, { useEffect, useState } from 'react';
import { isClipboardToggleShortcut } from '@swhi/system-contracts';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import { selectIsSettingsFrontmost } from '@swhi/system-core';
import {
  CloseButton,
  REDUCED_OPACITY_TRANSITION,
  isOverlayOpen,
  motionTransitions,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { WallpaperLayer } from '@swhi/system-ui/desktop-themes';
import { AlertCircle, Monitor } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { ClipboardShelfOverlay } from '../clipboard/ClipboardShelfOverlay';
import { captureClipboardPasteOrigin } from '../clipboard/clipboard-target-registry';
import { ControlCenterPanel } from '../control-center/ControlCenterPanel';
import { Dock } from '../dock/Dock';
import { SystemFilePickerModal } from '../files-overlay/SystemFilePickerModal';
import { SystemFilePreviewModal } from '../files-overlay/SystemFilePreviewModal';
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
import { ShellClickParticles } from './ShellClickParticles';

export const DesktopShell: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();

  const session = useWorkspaceSnapshot((s) => s.session);
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const banner = useWorkspaceSnapshot((s) => s.bannerMessage);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const [anchorPulses, setAnchorPulses] = useState<Record<string, number>>({});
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
      activeOverlay !== 'clipboard'
    ) {
      return;
    }
    const onBlur = () => {
      if (document.documentElement.dataset.swhiClipboardDragging === 'true') {
        return;
      }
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
      // Security & UX invariant: never trigger desktop shortcuts while session is locked or IME composing
      if (locked || e.isComposing) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        core.toggleOverlay('spotlight');
        return;
      }
      if (isClipboardToggleShortcut(e)) {
        e.preventDefault();
        if (activeOverlay !== 'clipboard') {
          captureClipboardPasteOrigin(focusedWindowId);
        }
        core.toggleOverlay('clipboard');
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
        // Let Launchpad/Spotlight/Mission Control/Clipboard handle their own Escape (e.g. clearing search / restoring opener focus)
        if (
          activeOverlay === 'launchpad' ||
          activeOverlay === 'spotlight' ||
          activeOverlay === 'mission-control' ||
          activeOverlay === 'clipboard'
        ) {
          return;
        }
        e.preventDefault();
        core.setOverlay('none');
        return;
      }
      if (activeOverlay !== 'none' || isOverlayOpen()) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      if (typing) return;

      // Alt+D: reversible Show Desktop / Restore Desktop Windows
      if (
        e.altKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        (e.code === 'KeyD' || e.key.toLowerCase() === 'd')
      ) {
        e.preventDefault();
        core.toggleShowDesktop();
        return;
      }

      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();

      // Ctrl/Cmd+Alt+H: reversible Focus Current Window (Hide/Restore Others)
      if (e.altKey && !e.shiftKey && (e.code === 'KeyH' || key === 'h')) {
        e.preventDefault();
        core.toggleFocusCurrentWindow();
        return;
      }

      if (settingsFrontmost && (key === 'w' || key === 'm')) {
        e.preventDefault();
        if (key === 'w') core.setSettingsOpen(false);
        else core.setSettingsMinimized(true);
        return;
      }
      if (!focusedWindowId) return;
      if (key === 'w' || key === 'm' || (e.altKey && (key === 'f' || e.code === 'KeyF'))) {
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
      onMouseDown={(e) => {
        if (
          activeOverlay !== 'none' &&
          (e.target === e.currentTarget ||
            (e.target instanceof Element && e.target.closest('[data-testid="wallpaper-layer"]')))
        ) {
          core.setOverlay('none');
        }
      }}
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <WallpaperLayer
        themeId={themeId}
        resolvedTheme={resolvedTheme}
        anchorPulses={anchorPulses}
        reduceMotion={reduceMotion}
        interactive={!locked}
        onAnchorInteract={(anchor) => {
          setAnchorPulses((prev) => ({ ...prev, [anchor.id]: (prev[anchor.id] ?? 0) + 1 }));
        }}
      />

      <MenuBar />

      {/* Narrow viewport graceful notice (non-blocking, ADR-007) */}
      <div className="pointer-events-none fixed inset-x-0 top-9 z-[var(--z-notice)] flex justify-center px-3">
        <AnimatePresence>
          {narrowWarning && (
            <motion.div
              key="narrow-viewport-warning"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.97 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.stage,
              }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                  : { opacity: 0, y: -8, scale: 0.98, transition: motionTransitions.dismiss }
              }
              className="pointer-events-auto flex items-center gap-2 rounded-full bg-black/75 px-4 py-1.5 text-supporting text-white backdrop-blur-md"
            >
              <Monitor className="h-3.5 w-3.5 text-primary" />
              <span>当前视窗较窄，建议使用桌面宽屏（≥1280×720）以获得完整多窗口体验</span>
              <CloseButton
                size="sm"
                tone="on-dark"
                aria-label="关闭提示"
                onClick={() => setNarrowWarning(false)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Controlled System Banner (deep link errors, offline notices) */}
      <div className="pointer-events-none fixed inset-x-0 top-10 z-[var(--z-banner)] flex justify-center px-3">
        <AnimatePresence>
          {banner && (
            <motion.div
              key="system-banner"
              role="alert"
              data-testid="system-banner"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.97 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.stage,
              }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                  : { opacity: 0, y: -8, scale: 0.98, transition: motionTransitions.dismiss }
              }
              className="pointer-events-auto flex max-w-lg items-center gap-2.5 rounded-xl border border-warning/40 bg-popover px-4 py-2 text-supporting text-warning shadow-md"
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
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Desktop Widget Surface (recedes smoothly with spatial depth when Launchpad or Mission Control opens) */}
      <main
        className="pointer-events-none relative z-10 h-full w-full overflow-visible p-6 pt-12"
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
      >
        <ShellErrorBoundary areaLabel="桌面小组件">
          <WidgetBoard />
        </ShellErrorBoundary>
      </main>

      {/* Optional Themed-Skin Click Particles (silent on native default theme) */}
      <ShellClickParticles />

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
      <SystemFilePreviewModal />
      <SystemFilePickerModal />
      <ControlCenterPanel />
      <NotificationCenterPanel />
      <ClipboardShelfOverlay />
      <Dock />

    </div>
    <AnimatePresence>
      {locked && <LockScreenOverlay key="lock-screen-overlay" />}
    </AnimatePresence>
    </>
  );
};
