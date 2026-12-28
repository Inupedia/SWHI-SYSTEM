import React, { useEffect, useRef, useState } from 'react';
import {
  EASE_APPLE,
  SPRING_WINDOW,
  dockAppAnchorId,
  motion,
  pickTransition,
} from '@swhi/system-ui/motion';
import type { WindowInstance } from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  WindowResizeHandles,
  WindowTitlebar,
  windowSurfaceClassName,
  windowSurfaceStyle,
} from '@swhi/system-ui';
import { ThemeWindowChrome } from '@swhi/system-ui/desktop-themes';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { openHostLocalContextMenu } from '../context-menu/context-menu-coordinator';
import { buildAppWindowTitlebarContextMenu } from '../context-menu/host-context-menu-builders';
import { useMissionControl } from '../mission-control/MissionControlContext';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { MissionControlWindowOverlay } from './MissionControlWindowOverlay';
import { WindowSnapPreview } from './WindowSnapPreview';
import type { EdgeSnapTarget } from './snap-detection';
import { useWindowInteraction } from './useWindowInteraction';
import { useWindowMotion } from './useWindowMotion';

export interface WindowFrameProps {
  win: WindowInstance;
  children: React.ReactNode;
  /** Shell paint order. Core z-index still decides which window is in front. */
  paintZIndex?: number;
}

export const WindowFrame: React.FC<WindowFrameProps> = ({ win, children, paintZIndex }) => {
  const core = useSystemCore();
  const isFocused = useSystemSelector((s) => s.focusedWindowId === win.id);
  const appEntry = useSystemSelector(
    (s) => s.catalog[win.appId] ?? s.transientApps?.[win.appId]
  );
  const isOfficial = appEntry?.manifest.trustMode === 'trusted_internal';
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const frameMascotEnabled = useWorkspaceSnapshot((s) => s.preferences.immersion.frameMascotEnabled);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const dockPosition = useWorkspaceSnapshot((s) => s.preferences.dock.position);
  const dockIconSize = useWorkspaceSnapshot((s) => s.preferences.dock.iconSize);
  const minimizeEffect = useWorkspaceSnapshot((s) => s.preferences.dock.minimizeEffect ?? 'scale');
  const edgeSnapEnabled = useWorkspaceSnapshot((s) => s.preferences.windows?.edgeSnap ?? true);
  const workArea = useSystemSelector((s) => s.workArea);

  const missionControl = useMissionControl();
  const overviewTransform =
    missionControl.active && win.mode !== 'minimized' && win.runtimeState !== 'unloaded'
      ? (missionControl.transforms[win.id] ?? null)
      : null;
  const inLiveOverview = overviewTransform !== null;
  const overviewHovered = inLiveOverview && missionControl.hoveredId === win.id;

  const [dirtyDialogOpen, setDirtyDialogOpen] = useState(false);
  const [snapPreviewTarget, setSnapPreviewTarget] = useState<EdgeSnapTarget | null>(null);
  const snapDropOriginRef = useRef<typeof win.bounds | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const isMinimized = win.mode === 'minimized';
  const isMaximized = win.mode === 'maximized';
  const isSnapped = win.mode === 'normal' && Boolean(win.snapZone);

  const consumeSnapDropOrigin = React.useCallback(() => {
    const origin = snapDropOriginRef.current;
    snapDropOriginRef.current = null;
    return origin;
  }, []);

  const {
    interaction,
    activeBounds: bounds,
    dragX,
    dragY,
    startDrag,
    startResize,
  } = useWindowInteraction({
    bounds: win.bounds,
    maximized: isMaximized,
    snapped: isSnapped,
    minimized: isMinimized,
    resizable: win.resizable,
    maximizable: win.maximizable,
    enableEdgeSnap: edgeSnapEnabled,
    inLiveOverview,
    minWidth: win.minWidth,
    minHeight: win.minHeight,
    getWorkArea: () => core.getState().workArea,
    getRestoreBounds: (currentWorkArea) =>
      win.restoreBounds ?? {
        x: currentWorkArea.x + 40,
        y: currentWorkArea.y + 32,
        width: Math.min(840, currentWorkArea.width - 48),
        height: Math.min(560, currentWorkArea.height - 48),
      },
    frameRef,
    sectionRef,
    onFocus: () => core.focusWindow(win.id),
    onUnmaximizeDrag: (nextBounds) => core.restoreWindow(win.id, { bounds: nextBounds }),
    onCommitMove: (finalBounds) => core.moveWindow(win.id, { x: finalBounds.x, y: finalBounds.y }),
    onCommitResize: (finalBounds) => core.resizeWindow(win.id, finalBounds),
    onSnapPreviewChange: setSnapPreviewTarget,
    onCommitSnap: (target, releaseBounds) => {
      snapDropOriginRef.current = releaseBounds;
      if (target === 'maximize') {
        core.maximizeWindow(win.id);
      } else {
        core.snapWindow(win.id, target);
      }
    },
  });

  const motionState = useWindowMotion({
    anchorId: dockAppAnchorId(win.appId),
    mode: win.mode,
    bounds: win.bounds,
    interaction,
    dockPosition,
    dockIconSize,
    minimizeEffect,
    reduceMotion,
    overviewTransform,
    consumeSnapDropOrigin,
  });

  const handleCloseClick = () => {
    const res = core.closeWindow(win.id);
    if (!res.ok && res.code === 'WINDOW_DIRTY') {
      setDirtyDialogOpen(true);
    }
  };

  useEffect(() => {
    const onAction = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; action?: string }>).detail;
      if (!detail || detail.id !== win.id) return;
      if (detail.action === 'close') {
        const res = core.closeWindow(win.id);
        if (!res.ok && res.code === 'WINDOW_DIRTY') setDirtyDialogOpen(true);
      } else if (detail.action === 'minimize') {
        core.minimizeWindow(win.id);
      } else if (detail.action === 'maximize' && win.maximizable) {
        core.maximizeWindow(win.id);
      }
    };
    window.addEventListener('swhi-window-action', onAction);
    return () => window.removeEventListener('swhi-window-action', onAction);
  }, [core, win.id, win.maximizable]);

  const effectiveZIndex = inLiveOverview
    ? overviewHovered
      ? 616
      : 612
    : (paintZIndex ?? win.zIndex);

  return (
    <>
      <WindowSnapPreview
        target={snapPreviewTarget}
        workArea={workArea}
        zIndex={effectiveZIndex}
        reduceMotion={reduceMotion}
        highContrast={highContrast}
      />

      {/* Layer 1: Window Geometry + GPU Drag + inert isolation when minimized */}
      <motion.div
        ref={frameRef}
        inert={isMinimized || undefined}
        className={
          // Keep the maximized inset while minimized-from-maximized so the flight's first frame
          // never jumps 6px outward when the mode flips to 'minimized'.
          (isMaximized || (isMinimized && win.restoreMode === 'maximized')) && !inLiveOverview
            ? 'p-1.5'
            : undefined
        }
        style={{
          position: 'fixed',
          left: bounds.x,
          top: bounds.y,
          width: bounds.width,
          height: bounds.height,
          zIndex: effectiveZIndex,
          x: dragX,
          y: dragY,
          pointerEvents: isMinimized || inLiveOverview ? 'none' : 'auto',
          willChange: interaction === 'drag' || inLiveOverview ? 'transform' : undefined,
        }}
      >
        {/* Layer 2A: GPU FLIP Maximize / Restore Transform */}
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
          {/* Layer 2B: Independent Live Mission Control Overview Transform */}
          <motion.div
            className="h-full w-full"
            style={{
              x: motionState.overviewX,
              y: motionState.overviewY,
              scale: motionState.overviewScale,
              transformOrigin: '50% 50%',
            }}
          >
            {/* Layer 2C: Dock-targeted Minimize / Restore Transform (imperative MotionValues, zero prop conflict) */}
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
              {/* Layer 3: Open / Close Lifecycle + Unclipped Shadow Layer */}
              <motion.section
                ref={sectionRef}
                role="region"
                aria-label={win.title}
                aria-hidden={isMinimized ? 'true' : undefined}
                data-testid={`window-${win.appId}`}
                data-window-id={win.id}
                data-window-mode={win.mode}
                data-window-snap-zone={win.snapZone ?? undefined}
                data-focused={String(isFocused)}
                data-minimize-effect={minimizeEffect}
                data-window-transition={motionState.transition ?? undefined}
                data-mission-live={inLiveOverview ? 'true' : undefined}
                data-minimize-target-x={
                  isMinimized && motionState.lastMinimizeTarget
                    ? String(motionState.lastMinimizeTarget.x)
                    : undefined
                }
                data-minimize-target-y={
                  isMinimized && motionState.lastMinimizeTarget
                    ? String(motionState.lastMinimizeTarget.y)
                    : undefined
                }
                onMouseDown={() => {
                  if (!isMinimized && !inLiveOverview) core.focusWindow(win.id);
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
                        transition: { duration: 0.18, ease: EASE_APPLE },
                      }
                }
                transition={pickTransition(reduceMotion, SPRING_WINDOW)}
                className={`relative h-full w-full rounded-[var(--swhi-radius-window,16px)] ${
                  overviewHovered ? 'ring-2 ring-white/70' : inLiveOverview ? 'ring-1 ring-white/20' : ''
                }`}
                style={{
                  transformOrigin: '50% 50%',
                  pointerEvents: isMinimized ? 'none' : 'auto',
                  // Genie clips the whole surface (rim + content) so no rectangular outline survives
                  clipPath: motionState.clipPath,
                  ...windowSurfaceStyle(isFocused || overviewHovered, {
                    transition: motionState.transition,
                    effect: minimizeEffect,
                  }),
                }}
              >
                {/* Layer 4: Glass Material Layer (clip-path lives on Layer 3; none at rest) */}
                <div
                  data-testid={`window-clip-${win.appId}`}
                  className={windowSurfaceClassName('border-0 shadow-none')}
                >
                  <WindowTitlebar
                    title={win.title}
                    dirty={win.dirty}
                    focused={isFocused}
                    maximized={isMaximized}
                    maximizable={win.maximizable}
                    official={isOfficial}
                    titlebarTestId={`window-titlebar-${win.appId}`}
                    titleTestId={`window-title-${win.appId}`}
                    officialTestId={`window-official-badge-${win.appId}`}
                    closeTestId={`window-close-${win.appId}`}
                    minimizeTestId={`window-minimize-${win.appId}`}
                    maximizeTestId={`window-maximize-${win.appId}`}
                    onPointerDown={startDrag}
                    onDoubleClick={() => {
                      if (!inLiveOverview && win.maximizable) core.maximizeWindow(win.id);
                    }}
                    onContextMenu={(event) => {
                      if (inLiveOverview) return;
                      if (event.target instanceof Element && event.target.closest('button')) {
                        return;
                      }
                      event.preventDefault();
                      const built = buildAppWindowTitlebarContextMenu({
                        core,
                        win,
                        edgeSnapEnabled,
                        onRequestClose: handleCloseClick,
                      });
                      openHostLocalContextMenu({
                        x: event.clientX,
                        y: event.clientY,
                        items: built.items,
                        onSelectCustom: (id) => built.handlers.get(id)?.(),
                      });
                    }}
                    onClose={handleCloseClick}
                    onMinimize={() => core.minimizeWindow(win.id)}
                    onMaximize={() => core.maximizeWindow(win.id)}
                  />

                  {/* Layer 5: Solid Business Content Slot (iframe stays mounted & alive across minimize/restore/Mission Control) */}
                  <div
                    data-testid={`window-body-${win.appId}`}
                    data-window-body-id={win.id}
                    data-window-app-title={win.title}
                    className="swhi-window-body relative flex-1 overflow-hidden rounded-b-[calc(var(--swhi-radius-window,16px)-1px)]"
                  >
                    <ShellErrorBoundary areaLabel={`窗口「${win.title}」`}>{children}</ShellErrorBoundary>
                    {interaction !== 'idle' && (
                      <div
                        aria-hidden="true"
                        data-testid="window-pointer-shield"
                        className="absolute inset-0 z-50 cursor-grabbing bg-transparent"
                      />
                    )}
                  </div>

                  {/* 8-Edge & Corner Resize Handles */}
                  {win.mode === 'normal' && win.resizable && !inLiveOverview && (
                    <WindowResizeHandles onResizeStart={(dir, event) => startResize(dir)(event)} />
                  )}
                </div>

                {!inLiveOverview && !motionState.transition && (
                  <ThemeWindowChrome
                    themeId={themeId}
                    focused={isFocused}
                    maximized={isMaximized}
                    enabled={frameMascotEnabled}
                    reduceMotion={reduceMotion}
                    highContrast={highContrast}
                  />
                )}

                {/* Live Mission Control interactive selection overlay on the real scaled WindowFrame */}
                {inLiveOverview && (
                  <MissionControlWindowOverlay
                    targetId={win.id}
                    testIdSuffix={win.appId}
                    title={win.title}
                    dirty={win.dirty}
                    icon={appEntry?.manifest.icon ?? 'icon:default'}
                    accentColor={appEntry?.manifest.accentColor}
                    onSelect={() => {
                      core.setOverlay('none');
                      core.focusWindow(win.id);
                    }}
                    onClose={handleCloseClick}
                  />
                )}
              </motion.section>
            </motion.div>
          </motion.div>
        </motion.div>
      </motion.div>

      {/* Unsaved Changes Confirmation Dialog (ADR-006) */}
      <Dialog open={dirtyDialogOpen} onOpenChange={setDirtyDialogOpen}>
        <DialogContent
          hideCloseButton
          footer={
            <DialogFooter>
              <Button
                variant="outline"
                data-testid="dirty-close-cancel"
                onClick={() => setDirtyDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                variant="destructive"
                data-testid="dirty-close-confirm"
                onClick={() => {
                  setDirtyDialogOpen(false);
                  core.closeWindow(win.id, { force: true });
                }}
              >
                放弃修改并关闭
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader className="pr-0">
            <DialogTitle>确认关闭「{win.title}」？</DialogTitle>
            <DialogDescription>
              该应用当前存在未保存的编辑内容。继续关闭将丢弃未保存修改；宿主不会静默自动提交业务数据。
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </>
  );
};
