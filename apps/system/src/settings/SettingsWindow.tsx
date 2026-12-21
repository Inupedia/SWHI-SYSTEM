import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  EASE_APPLE,
  SHELL_ANCHOR_IDS,
  SPRING_WINDOW,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import { clampWindowBounds, selectIsSettingsFrontmost } from '@swhi/system-core';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AppShellNavItem,
  Button,
  FeedbackModal,
  ScrollArea,
  SidebarContent,
  ThemeFrameEffect,
  WindowResizeHandles,
  WindowTitlebar,
  resolveSurfaceOpener,
  windowSurfaceClassName,
  windowSurfaceStyle,
} from '@swhi/system-ui';
import type { MinimizeEffect, WindowBounds } from '@swhi/system-contracts';
import type { RuntimeCapabilities } from '@swhi/system-runtime';
import {
  Accessibility,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  HardDrive,
  Info,
  LayoutGrid,
  Palette,
  PanelBottom,
  Shield,
  Users,
} from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useMissionControl } from '../mission-control/MissionControlContext';
import { resolveEffectiveWidgetCatalog } from '../widgets/widget-registry';
import { MissionControlWindowOverlay } from '../windows/MissionControlWindowOverlay';
import { useWindowInteraction } from '../windows/useWindowInteraction';
import { useWindowMotion } from '../windows/useWindowMotion';
import { AboutSettingsTab } from './AboutSettingsTab';
import { AccessibilitySettingsTab } from './AccessibilitySettingsTab';
import { AccountSettingsTab } from './AccountSettingsTab';
import { AppearanceSettingsTab } from './AppearanceSettingsTab';
import { DockSettingsTab } from './DockSettingsTab';
import { PermissionsSettingsTab } from './PermissionsSettingsTab';
import { StorageSettingsTab } from './StorageSettingsTab';
import { WidgetsSettingsTab } from './WidgetsSettingsTab';

type SettingsTab =
  | 'appearance'
  | 'dock'
  | 'widgets'
  | 'accessibility'
  | 'account'
  | 'permissions'
  | 'storage'
  | 'about';

const SETTINGS_MIN_WIDTH = 680;
const SETTINGS_MIN_HEIGHT = 480;
const SETTINGS_STACKED_NAV_WIDTH = 520;

const SETTINGS_TABS: ReadonlyArray<{
  id: SettingsTab;
  label: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: 'appearance', label: '外观与壁纸', Icon: Palette },
  { id: 'dock', label: '程序坞', Icon: PanelBottom },
  { id: 'widgets', label: '桌面小组件', Icon: LayoutGrid },
  { id: 'accessibility', label: '辅助功能', Icon: Accessibility },
  { id: 'account', label: '账户与会话', Icon: Shield },
  { id: 'permissions', label: '权限与授权', Icon: Users, adminOnly: true },
  { id: 'storage', label: '存储管理', Icon: HardDrive, adminOnly: true },
  { id: 'about', label: '关于系统', Icon: Info },
];

function useStackedSettingsNav(open: boolean, ref: React.RefObject<HTMLElement | null>) {
  const [stacked, setStacked] = useState(false);
  useEffect(() => {
    if (!open) return;
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? element.clientWidth;
      setStacked(width < SETTINGS_STACKED_NAV_WIDTH);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [open, ref]);
  return stacked;
}

function computeDefaultSettingsBounds(workArea: WindowBounds): WindowBounds {
  const width = Math.min(900, Math.max(SETTINGS_MIN_WIDTH, workArea.width - 32));
  const height = Math.min(660, Math.max(SETTINGS_MIN_HEIGHT, workArea.height - 40));
  const x = Math.round(workArea.x + Math.max(16, (workArea.width - width) / 2));
  const y = Math.round(workArea.y + Math.max(12, (workArea.height - height) / 2));
  return clampWindowBounds({ x, y, width, height }, workArea, {
    minWidth: Math.min(SETTINGS_MIN_WIDTH, workArea.width),
    minHeight: Math.min(SETTINGS_MIN_HEIGHT, workArea.height),
  });
}

export const SettingsWindow: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.settingsOpen);
  const minimized = useSystemSelector((s) => s.settingsMinimized);
  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const isFrontmost = useSystemSelector(selectIsSettingsFrontmost);
  const workArea = useSystemSelector((s) => s.workArea);
  const prefs = useWorkspaceSnapshot((s) => s.preferences);
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const revision = useWorkspaceSnapshot((s) => s.preferencesRevision);
  const prefSync = useWorkspaceSnapshot((s) => s.preferencesSync);
  const prefError = useWorkspaceSnapshot((s) => s.preferencesError);
  const serverWidgetCatalog = useWorkspaceSnapshot((s) => s.widgetCatalog);
  const session = useWorkspaceSnapshot((s) => s.session);

  const effectiveWidgets = useMemo(
    () => resolveEffectiveWidgetCatalog(serverWidgetCatalog),
    [serverWidgetCatalog]
  );

  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [capabilities, setCapabilities] = useState<RuntimeCapabilities | null>(null);
  const [maximized, setMaximized] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [normalBounds, setNormalBounds] = useState<WindowBounds>(() =>
    computeDefaultSettingsBounds(workArea)
  );
  const [navScrollAffordance, setNavScrollAffordance] = useState({ left: false, right: false });

  const sectionRef = useRef<HTMLElement>(null);
  const prevOpenRef = useRef(open);
  const settingsOpenerRef = useRef<HTMLElement | null>(null);
  const settingsBodyRef = useRef<HTMLDivElement>(null);
  const stackedNavTrackRef = useRef<HTMLDivElement>(null);
  const stackedNav = useStackedSettingsNav(open, settingsBodyRef);

  const reduceMotion = prefs.accessibility.reduceMotion;
  const minimizeEffect: MinimizeEffect = prefs.dock.minimizeEffect ?? 'scale';
  const missionControl = useMissionControl();

  const updateNavScrollAffordance = useCallback(() => {
    const track = stackedNavTrackRef.current;
    if (!track) {
      setNavScrollAffordance({ left: false, right: false });
      return;
    }
    const left = track.scrollLeft > 2;
    const right = track.scrollLeft + track.clientWidth < track.scrollWidth - 2;
    setNavScrollAffordance((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);

  useEffect(() => {
    if (!open || !stackedNav) {
      setNavScrollAffordance({ left: false, right: false });
      return;
    }
    const track = stackedNavTrackRef.current;
    if (!track) return;
    updateNavScrollAffordance();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateNavScrollAffordance);
    observer.observe(track);
    return () => observer.disconnect();
  }, [open, stackedNav, updateNavScrollAffordance]);

  const scrollStackedNav = (delta: number) => {
    stackedNavTrackRef.current?.scrollBy({
      left: delta,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  // Re-center on fresh open (not when un-minimizing)
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !wasOpen) {
      setMaximized(false);
      setNormalBounds(computeDefaultSettingsBounds(core.getState().workArea));
    }
  }, [open, core]);

  // Return keyboard focus to whatever opened Settings, matching the shell overlays.
  useEffect(() => {
    if (open) {
      const current = settingsOpenerRef.current;
      if (current?.isConnected) return;
      settingsOpenerRef.current = resolveSurfaceOpener(
        document.getElementById('settings-window'),
        '[aria-controls="settings-window"]'
      );
      return;
    }
    const opener = settingsOpenerRef.current;
    settingsOpenerRef.current = null;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }, [open]);

  const committedBounds = useMemo<WindowBounds>(
    () =>
      maximized
        ? { x: workArea.x, y: workArea.y, width: workArea.width, height: workArea.height }
        : normalBounds,
    [maximized, workArea.x, workArea.y, workArea.width, workArea.height, normalBounds]
  );

  // Report live settings bounds to Mission Control so Settings joins the real-window overview
  useEffect(() => {
    missionControl.reportSettingsBounds(open ? committedBounds : null);
    return () => missionControl.reportSettingsBounds(null);
  }, [open, committedBounds, missionControl]);

  const overviewTransform =
    missionControl.active && open && !minimized
      ? (missionControl.transforms.__settings ?? null)
      : null;
  const inLiveOverview = overviewTransform !== null;
  const overviewHovered = inLiveOverview && missionControl.hoveredId === '__settings';

  const commitNormalBounds = useCallback(
    (candidate: WindowBounds) => {
      const currentWorkArea = core.getState().workArea;
      setNormalBounds(
        clampWindowBounds(candidate, currentWorkArea, {
          minWidth: Math.min(SETTINGS_MIN_WIDTH, currentWorkArea.width),
          minHeight: Math.min(SETTINGS_MIN_HEIGHT, currentWorkArea.height),
        })
      );
    },
    [core]
  );

  const { interaction, activeBounds, dragX, dragY, startDrag, startResize } = useWindowInteraction({
    bounds: committedBounds,
    maximized,
    minimized,
    resizable: true,
    inLiveOverview,
    minWidth: SETTINGS_MIN_WIDTH,
    minHeight: SETTINGS_MIN_HEIGHT,
    getWorkArea: () => core.getState().workArea,
    getRestoreBounds: () => normalBounds,
    sectionRef,
    onFocus: () => core.focusSettings(),
    onUnmaximizeDrag: (nextBounds) => {
      setMaximized(false);
      setNormalBounds(nextBounds);
    },
    onCommitMove: commitNormalBounds,
    onCommitResize: commitNormalBounds,
  });

  // Re-clamp settings bounds whenever viewport or Dock changes
  useEffect(() => {
    if (!open || interaction !== 'idle') return;
    setNormalBounds((prev) => {
      const clamped = clampWindowBounds(prev, workArea, {
        minWidth: Math.min(SETTINGS_MIN_WIDTH, workArea.width),
        minHeight: Math.min(SETTINGS_MIN_HEIGHT, workArea.height),
      });
      if (
        clamped.x === prev.x &&
        clamped.y === prev.y &&
        clamped.width === prev.width &&
        clamped.height === prev.height
      ) {
        return prev;
      }
      return clamped;
    });
  }, [open, workArea, interaction]);

  const motionState = useWindowMotion({
    anchorId: SHELL_ANCHOR_IDS.dockSettings,
    mode: minimized ? 'minimized' : maximized ? 'maximized' : 'normal',
    bounds: committedBounds,
    interaction,
    dockPosition: prefs.dock.position,
    dockIconSize: prefs.dock.iconSize,
    minimizeEffect,
    reduceMotion,
    overviewTransform,
  });

  useEffect(() => {
    if (!open || minimized) return;
    void workspace.runtime.getCapabilities().then(setCapabilities);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Never close Settings when a shell overlay or nested modal/menu is active above it
      if (activeOverlay !== 'none' || !isFrontmost || resetConfirmOpen) return;
      if (
        document.querySelector(
          '[role="alertdialog"][data-state="open"], [data-slot="dialog-content"][data-state="open"], [role="listbox"][data-state="open"], [role="menu"][data-state="open"]'
        )
      ) {
        return;
      }
      e.preventDefault();
      core.setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, minimized, activeOverlay, isFrontmost, resetConfirmOpen, workspace, core]);

  const isPlatformAdmin = Boolean(session?.user?.roles?.includes('platform_admin'));
  const visibleTabs = useMemo(
    () => SETTINGS_TABS.filter((item) => !item.adminOnly || isPlatformAdmin),
    [isPlatformAdmin]
  );

  useEffect(() => {
    if (!isPlatformAdmin && tab === 'permissions') {
      setTab('appearance');
    }
  }, [isPlatformAdmin, tab]);

  const activeTabMeta = visibleTabs.find((item) => item.id === tab) ?? visibleTabs[0]!;

  const handleSettingsNavKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const prevKey = stackedNav ? 'ArrowLeft' : 'ArrowUp';
    const nextKey = stackedNav ? 'ArrowRight' : 'ArrowDown';
    if (
      event.key !== prevKey &&
      event.key !== nextKey &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-slot="app-shell-nav-item"]')
    );
    const currentIndex = buttons.findIndex((btn) => btn === document.activeElement);
    if (currentIndex < 0 || buttons.length === 0) return;
    event.preventDefault();
    const targetIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : event.key === nextKey
            ? (currentIndex + 1) % buttons.length
            : (currentIndex - 1 + buttons.length) % buttons.length;
    const nextTab = visibleTabs[targetIndex];
    if (nextTab) setTab(nextTab.id);
    buttons[targetIndex]?.focus();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-root"
          inert={minimized || undefined}
          className={maximized && !inLiveOverview ? 'p-1.5' : undefined}
          style={{
            position: 'fixed',
            left: activeBounds.x,
            top: activeBounds.y,
            width: activeBounds.width,
            height: activeBounds.height,
            zIndex: inLiveOverview ? (overviewHovered ? 616 : 612) : isFrontmost ? 490 : 95,
            x: dragX,
            y: dragY,
            pointerEvents: minimized || inLiveOverview ? 'none' : 'auto',
            willChange: interaction === 'drag' || inLiveOverview ? 'transform' : undefined,
          }}
        >
          {/* Layer 2A: GPU FLIP maximize/restore */}
          <motion.div
            className="h-full w-full"
            style={{
              x: motionState.flipX,
              y: motionState.flipY,
              scaleX: motionState.flipScaleX,
              scaleY: motionState.flipScaleY,
              transformOrigin: '50% 50%',
            }}
          >
            {/* Layer 2B: Live Mission Control overview transform */}
            <motion.div
              className="h-full w-full"
              style={{
                x: motionState.overviewX,
                y: motionState.overviewY,
                scale: motionState.overviewScale,
                transformOrigin: '50% 50%',
              }}
            >
              {/* Layer 2C: Dock-targeted minimize/restore transform */}
              <motion.div
                className="h-full w-full"
                style={{
                  x: motionState.minX,
                  y: motionState.minY,
                  scaleX: motionState.minScaleX,
                  scaleY: motionState.minScaleY,
                  opacity: motionState.minOpacity,
                  transformOrigin: '50% 50%',
                }}
              >
                {/* Layer 3: Open/Close lifecycle + Unclipped Shadow */}
                <motion.section
                  ref={sectionRef}
                  id="settings-window"
                  role="dialog"
                  aria-modal="false"
                  aria-label="系统设置"
                  aria-hidden={minimized ? 'true' : undefined}
                  data-testid="settings-window"
                  data-window-mode={minimized ? 'minimized' : maximized ? 'maximized' : 'normal'}
                  data-focused={String(isFrontmost)}
                  data-minimize-effect={minimizeEffect}
                  data-window-transition={motionState.transition ?? undefined}
                  data-mission-live={inLiveOverview ? 'true' : undefined}
                  data-minimize-target-x={
                    minimized && motionState.lastMinimizeTarget
                      ? String(motionState.lastMinimizeTarget.x)
                      : undefined
                  }
                  data-minimize-target-y={
                    minimized && motionState.lastMinimizeTarget
                      ? String(motionState.lastMinimizeTarget.y)
                      : undefined
                  }
                  onMouseDown={() => {
                    if (!minimized && !inLiveOverview && !isFrontmost) core.focusSettings();
                  }}
                  initial={reduceMotion ? false : { opacity: 0, scale: 0.92, y: 18 }}
                  animate={{ opacity: 1, scale: overviewHovered ? 1.03 : 1, y: 0 }}
                  exit={
                    reduceMotion
                      ? undefined
                      : {
                          opacity: 0,
                          scale: 0.92,
                          y: 12,
                          transition: { duration: 0.16, ease: EASE_APPLE },
                        }
                  }
                  transition={pickTransition(reduceMotion, SPRING_WINDOW)}
                  style={{
                    transformOrigin: '50% 50%',
                    pointerEvents: minimized ? 'none' : 'auto',
                    clipPath: motionState.clipPath,
                    ...windowSurfaceStyle(isFrontmost || overviewHovered, {
                      transition: motionState.transition,
                      effect: minimizeEffect,
                    }),
                  }}
                  className={`relative h-full w-full rounded-2xl text-foreground ${
                    overviewHovered
                      ? 'ring-2 ring-white/70'
                      : inLiveOverview
                        ? 'ring-1 ring-white/20'
                        : ''
                  }`}
                >
                  {/* Layer 4: Glass Material + Clip Layer (clip-path strictly none at rest!) */}
                  <motion.div
                    data-testid="window-clip-settings"
                    className={windowSurfaceClassName('border-0 shadow-none text-foreground')}
                  >
                    <WindowTitlebar
                      title="系统设置"
                      focused={isFrontmost}
                      maximized={maximized}
                      titlebarTestId="settings-window-titlebar"
                      closeLabel="关闭系统设置"
                      minimizeLabel="最小化系统设置"
                      maximizeLabel="最大化系统设置"
                      restoreLabel="还原系统设置"
                      closeTestId="settings-window-close"
                      minimizeTestId="settings-window-minimize"
                      maximizeTestId="settings-window-maximize"
                      onPointerDown={startDrag}
                      onDoubleClick={() => setMaximized((current) => !current)}
                      onClose={() => core.setSettingsOpen(false)}
                      onMinimize={() => core.setSettingsMinimized(true)}
                      onMaximize={() => setMaximized((current) => !current)}
                      trailing={
                        <div className="z-10 flex items-center gap-2 text-caption text-muted-foreground">
                          <span className="hidden tabular sm:inline">
                            v{revision} ·{' '}
                            {prefSync === 'saving'
                              ? '保存中…'
                              : prefSync === 'unsynced'
                                ? '未同步'
                                : prefSync === 'conflict'
                                  ? '存在冲突'
                                  : '已同步'}
                          </span>
                          <span
                            data-testid="window-official-badge-settings"
                            title="InupediaOS 官方系统组件"
                            className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2 text-caption font-medium leading-none text-primary"
                          >
                            <BadgeCheck className="size-3 shrink-0" aria-hidden="true" />
                            <span>官方</span>
                          </span>
                        </div>
                      }
                    />

                    <FeedbackModal
                      open={Boolean(prefError)}
                      resetKey={prefError}
                      tone="warning"
                      title={prefSync === 'conflict' ? '偏好设置存在同步冲突' : '偏好设置同步失败'}
                      message={prefError ?? ''}
                      retryLabel={prefSync === 'conflict' ? '拉取最新' : '重试'}
                      testId="settings-pref-error-dialog"
                      onRetry={() => {
                        void (prefSync === 'conflict'
                          ? workspace.reloadPreferencesFromServer()
                          : workspace.flushPreferences());
                      }}
                    />

                    {/* Canonical macOS 26 Sidebar + Crisp ScrollArea Stage */}
                    <div
                      ref={settingsBodyRef}
                      className={`flex min-h-0 flex-1 ${stackedNav ? 'flex-col' : ''}`}
                    >
                      <aside
                        aria-label="设置分类"
                        onKeyDown={handleSettingsNavKeyDown}
                        className={
                          stackedNav
                            ? 'macos-sidebar-glass relative shrink-0 border-b border-sidebar-border'
                            : 'macos-sidebar-glass flex w-56 shrink-0 flex-col overflow-hidden rounded-bl-[15px] border-r border-sidebar-border'
                        }
                      >
                        {stackedNav ? (
                          <div className="relative flex items-center">
                            {navScrollAffordance.left && (
                              <div className="absolute inset-y-0 left-0 z-10 flex items-center bg-gradient-to-r from-sidebar via-sidebar/90 to-transparent pl-1 pr-3">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label="向左滚动设置分类"
                                  onClick={() => scrollStackedNav(-160)}
                                >
                                  <ChevronLeft size={14} aria-hidden="true" />
                                </Button>
                              </div>
                            )}
                            <div
                              ref={stackedNavTrackRef}
                              onScroll={updateNavScrollAffordance}
                              data-testid="settings-stacked-nav-track"
                              data-can-scroll-left={String(navScrollAffordance.left)}
                              data-can-scroll-right={String(navScrollAffordance.right)}
                              className="no-scrollbar flex w-full gap-1 overflow-x-auto px-2.5 py-2"
                            >
                              {visibleTabs.map(({ id, label, Icon }) => (
                                <div key={id} className="shrink-0">
                                  <AppShellNavItem
                                    testId={`settings-tab-${id}`}
                                    active={tab === id}
                                    indicatorGroup="settings-nav"
                                    icon={<Icon size={17} />}
                                    label={label}
                                    onClick={(e) => {
                                      setTab(id);
                                      e.currentTarget.scrollIntoView({
                                        inline: 'nearest',
                                        block: 'nearest',
                                        behavior: reduceMotion ? 'auto' : 'smooth',
                                      });
                                    }}
                                  />
                                </div>
                              ))}
                            </div>
                            {navScrollAffordance.right && (
                              <div className="absolute inset-y-0 right-0 z-10 flex items-center bg-gradient-to-l from-sidebar via-sidebar/90 to-transparent pl-3 pr-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label="向右滚动设置分类"
                                  onClick={() => scrollStackedNav(160)}
                                >
                                  <ChevronRight size={14} aria-hidden="true" />
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <SidebarContent className="px-2.5 py-3">
                            <div className="space-y-0.5">
                              {visibleTabs.map(({ id, label, Icon }) => (
                                <AppShellNavItem
                                  key={id}
                                  testId={`settings-tab-${id}`}
                                  active={tab === id}
                                  indicatorGroup="settings-nav"
                                  icon={<Icon size={17} />}
                                  label={label}
                                  onClick={() => setTab(id)}
                                />
                              ))}
                            </div>
                          </SidebarContent>
                        )}
                      </aside>

                      <ScrollArea
                        className={`macos-stage-surface min-h-0 flex-1 overflow-hidden ${
                          stackedNav ? 'rounded-b-[15px]' : 'rounded-br-[15px]'
                        }`}
                        contentClassName={stackedNav ? 'p-4' : 'p-6'}
                      >
                        <section aria-label={`系统设置：${activeTabMeta.label}`}>
                          <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                              key={tab}
                              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                              transition={pickTransition(reduceMotion, {
                                duration: 0.14,
                                ease: EASE_APPLE,
                              })}
                            >
                              {tab === 'appearance' && (
                                <AppearanceSettingsTab
                                  prefs={prefs}
                                  resolvedTheme={resolvedTheme}
                                  onUpdatePreferences={(updater) =>
                                    workspace.updatePreferences(updater)
                                  }
                                />
                              )}

                              {tab === 'dock' && (
                                <DockSettingsTab
                                  prefs={prefs}
                                  minimizeEffect={minimizeEffect}
                                  onUpdatePreferences={(updater) =>
                                    workspace.updatePreferences(updater)
                                  }
                                />
                              )}

                              {tab === 'widgets' && (
                                <WidgetsSettingsTab
                                  prefs={prefs}
                                  effectiveWidgets={effectiveWidgets}
                                  onUpdatePreferences={(updater) =>
                                    workspace.updatePreferences(updater)
                                  }
                                />
                              )}

                              {tab === 'accessibility' && (
                                <AccessibilitySettingsTab
                                  prefs={prefs}
                                  onUpdatePreferences={(updater) =>
                                    workspace.updatePreferences(updater)
                                  }
                                  onRequestReset={() => setResetConfirmOpen(true)}
                                />
                              )}

                              {tab === 'account' && (
                                <AccountSettingsTab
                                  session={session}
                                  onLock={() => {
                                    core.setSettingsOpen(false);
                                    void workspace.lock();
                                  }}
                                  onLogout={() => {
                                    core.setSettingsOpen(false);
                                    void workspace.logout();
                                  }}
                                  onChangePassword={(currentPassword, newPassword) =>
                                    workspace.changePassword(currentPassword, newPassword)
                                  }
                                  onUpdateAvatar={async (avatar) => {
                                    await workspace.updateAvatar(avatar);
                                  }}
                                />
                              )}

                              {tab === 'permissions' && isPlatformAdmin && (
                                <PermissionsSettingsTab
                                  sdk={workspace.api.sdk}
                                  currentUserId={session?.user?.id}
                                  enterpriseManaged={Boolean(session?.user?.enterpriseLogin)}
                                />
                              )}

                              {tab === 'storage' && isPlatformAdmin && (
                                <StorageSettingsTab sdk={workspace.api.sdk} />
                              )}

                              {tab === 'about' && (
                                <AboutSettingsTab
                                  runtimeKind={workspace.runtime.kind}
                                  capabilities={capabilities}
                                />
                              )}
                            </motion.div>
                          </AnimatePresence>
                        </section>
                      </ScrollArea>
                    </div>

                    {/* 8-Edge & Corner Resize Handles (matching WindowFrame) */}
                    {!maximized && !inLiveOverview && (
                      <WindowResizeHandles onResizeStart={(dir, event) => startResize(dir)(event)} />
                    )}
                  </motion.div>

                  {!inLiveOverview && !motionState.transition && (
                    <ThemeFrameEffect
                      themeId={prefs.themeId}
                      variant="window"
                      focused={isFrontmost}
                      reduceMotion={reduceMotion}
                      highContrast={prefs.accessibility.highContrast}
                    />
                  )}

                  {inLiveOverview && (
                    <MissionControlWindowOverlay
                      targetId="__settings"
                      testIdSuffix="__settings"
                      title="系统设置"
                      icon="icon:settings"
                      onSelect={() => {
                        core.setOverlay('none');
                        core.focusSettings();
                      }}
                      onClose={() => core.setSettingsOpen(false)}
                    />
                  )}
                </motion.section>
              </motion.div>
            </motion.div>
          </motion.div>

          <AlertDialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>恢复全部默认偏好？</AlertDialogTitle>
                <AlertDialogDescription>
                  这将重置当前账号的外观主题、壁纸、强调色、程序坞固定项与桌面小组件布局，并同步至服务器。
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>取消</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    setResetConfirmOpen(false);
                    void workspace.resetPreferencesToDefault();
                  }}
                >
                  确认恢复默认
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
