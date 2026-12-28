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
  FeedbackModal,
  WindowResizeHandles,
  WindowTitlebar,
  isOverlayOpen,
  resolveSurfaceOpener,
  windowSurfaceClassName,
  windowSurfaceStyle,
} from '@swhi/system-ui';
import { ThemeWindowChrome } from '@swhi/system-ui/desktop-themes';
import type { MinimizeEffect, WindowBounds } from '@swhi/system-contracts';
import type { RuntimeCapabilities } from '@swhi/system-runtime';
import { BadgeCheck } from '@swhi/system-ui/icons';
import { SettingsBody, type SettingsTab } from './SettingsBody';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { openHostLocalContextMenu } from '../context-menu/context-menu-coordinator';
import { buildSettingsTitlebarContextMenu } from '../context-menu/host-context-menu-builders';
import {
  consumePendingSettingsTab,
  subscribeSettingsTabRequest,
} from '../desktop/shell-surface-actions';
import { useMissionControl } from '../mission-control/MissionControlContext';
import { MissionControlWindowOverlay } from '../windows/MissionControlWindowOverlay';
import { useWindowInteraction } from '../windows/useWindowInteraction';
import { useWindowMotion } from '../windows/useWindowMotion';

const SETTINGS_MIN_WIDTH = 680;
const SETTINGS_MIN_HEIGHT = 480;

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
  const revision = useWorkspaceSnapshot((s) => s.preferencesRevision);
  const prefSync = useWorkspaceSnapshot((s) => s.preferencesSync);
  const prefError = useWorkspaceSnapshot((s) => s.preferencesError);

  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [capabilities, setCapabilities] = useState<RuntimeCapabilities | null>(null);
  const [maximized, setMaximized] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [normalBounds, setNormalBounds] = useState<WindowBounds>(() =>
    computeDefaultSettingsBounds(workArea)
  );

  const frameRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const prevOpenRef = useRef(open);
  const settingsOpenerRef = useRef<HTMLElement | null>(null);

  const reduceMotion = prefs.accessibility.reduceMotion;
  const minimizeEffect: MinimizeEffect = prefs.dock.minimizeEffect ?? 'scale';
  const missionControl = useMissionControl();

  useEffect(() => {
    const pending = consumePendingSettingsTab();
    if (pending) setTab(pending);
    return subscribeSettingsTabRequest((requested) => {
      consumePendingSettingsTab();
      setTab(requested);
    });
  }, []);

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

  const { reportSettingsBounds } = missionControl;

  // Report live settings bounds to Mission Control so Settings joins the real-window overview
  useEffect(() => {
    reportSettingsBounds(open ? committedBounds : null);
    return () => reportSettingsBounds(null);
  }, [open, committedBounds, reportSettingsBounds]);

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
    frameRef,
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
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Never close Settings when a shell overlay or nested modal/menu is active above it
      if (activeOverlay !== 'none' || !isFrontmost || resetConfirmOpen) return;
      if (isOverlayOpen()) {
        return;
      }
      e.preventDefault();
      core.setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, minimized, activeOverlay, isFrontmost, resetConfirmOpen, workspace, core]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={frameRef}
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
                  onPointerDownCapture={() => {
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
                  className={`relative h-full w-full rounded-[var(--swhi-radius-window,16px)] text-foreground ${
                    overviewHovered
                      ? 'ring-2 ring-white/70'
                      : inLiveOverview
                        ? 'ring-1 ring-white/20'
                        : ''
                  }`}
                >
                  {/* Layer 4: Glass Material + Clip Layer (clip-path strictly none at rest!) */}
                  <div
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
                      onContextMenu={(event) => {
                        if (inLiveOverview) return;
                        if (event.target instanceof Element && event.target.closest('button')) {
                          return;
                        }
                        event.preventDefault();
                        const built = buildSettingsTitlebarContextMenu({
                          core,
                          maximized,
                          onToggleMaximize: () => setMaximized((current) => !current),
                        });
                        openHostLocalContextMenu({
                          x: event.clientX,
                          y: event.clientY,
                          items: built.items,
                          onSelectCustom: (id) => built.handlers.get(id)?.(),
                        });
                      }}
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

                    <SettingsBody
                      tab={tab}
                      setTab={setTab}
                      capabilities={capabilities}
                      minimizeEffect={minimizeEffect}
                      onRequestReset={() => setResetConfirmOpen(true)}
                    />

                    {/* 8-Edge & Corner Resize Handles (matching WindowFrame) */}
                    {!maximized && !inLiveOverview && (
                      <WindowResizeHandles onResizeStart={(dir, event) => startResize(dir)(event)} />
                    )}
                  </div>

                  {!inLiveOverview && !motionState.transition && (
                    <ThemeWindowChrome
                      themeId={prefs.themeId}
                      focused={isFrontmost}
                      maximized={maximized}
                      enabled={prefs.immersion.frameMascotEnabled}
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
