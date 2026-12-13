import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  EASE_APPLE,
  SPRING_WINDOW,
  dockAppAnchorId,
  motion,
  pickTransition,
  useMotionValue,
} from '@swhi/system-ui/motion';
import type { WindowBounds, WindowInstance } from '@swhi/system-contracts';
import { clampWindowBounds } from '@swhi/system-core';
import {
  AppIcon,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  WindowResizeHandles,
  WindowTitlebar,
  windowSurfaceClassName,
  windowSurfaceStyle,
} from '@swhi/system-ui';
import { X } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useMissionControl } from '../mission-control/MissionControlContext';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { useWindowMotion } from './useWindowMotion';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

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
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const dockPosition = useWorkspaceSnapshot((s) => s.preferences.dock.position);
  const dockIconSize = useWorkspaceSnapshot((s) => s.preferences.dock.iconSize);
  const minimizeEffect = useWorkspaceSnapshot((s) => s.preferences.dock.minimizeEffect ?? 'scale');

  const missionControl = useMissionControl();
  const overviewTransform =
    missionControl.active && win.mode !== 'minimized' && win.runtimeState !== 'unloaded'
      ? (missionControl.transforms[win.id] ?? null)
      : null;
  const inLiveOverview = overviewTransform !== null;
  const overviewHovered = inLiveOverview && missionControl.hoveredId === win.id;

  const [interaction, setInteraction] = useState<'idle' | 'drag' | 'resize'>('idle');
  const [draftBounds, setDraftBounds] = useState<WindowBounds | null>(null);
  const [dirtyDialogOpen, setDirtyDialogOpen] = useState(false);

  // GPU-composited drag delta: updates at native 60/120Hz with ZERO React re-renders or layout reflows
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);

  const dragMetaRef = useRef<{
    kind: 'drag' | 'resize' | 'pending-unmax-drag';
    dir?: ResizeDir;
    startX: number;
    startY: number;
    orig: WindowBounds;
  } | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const latestBoundsRef = useRef<WindowBounds>(win.bounds);
  const rafRef = useRef<number | null>(null);

  const isMinimized = win.mode === 'minimized';
  const bounds = draftBounds ?? win.bounds;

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
  });

  // Reset GPU drag offset in lockstep with committed core bounds to guarantee zero post-drop jump/flash
  useLayoutEffect(() => {
    if (interaction === 'idle') {
      dragX.set(0);
      dragY.set(0);
    }
  }, [win.bounds.x, win.bounds.y, interaction, dragX, dragY]);

  // Release focus inside a minimized (inert + aria-hidden) window so keyboard focus never hides inside
  useEffect(() => {
    if (win.mode !== 'minimized') return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && sectionRef.current?.contains(active)) {
      active.blur();
    }
  }, [win.mode]);

  useEffect(() => {
    if (interaction === 'idle') return;
    document.documentElement.dataset.swhiWindowDragging = 'true';

    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      const dx = e.clientX - meta.startX;
      const dy = e.clientY - meta.startY;
      const workArea = core.getState().workArea;

      if (meta.kind === 'pending-unmax-drag') {
        if (Math.hypot(dx, dy) < 6) return;
        const restoredSize = win.restoreBounds ?? {
          x: workArea.x + 40,
          y: workArea.y + 32,
          width: Math.min(840, workArea.width - 48),
          height: Math.min(560, workArea.height - 48),
        };
        const ratio =
          meta.orig.width > 0
            ? Math.min(0.85, Math.max(0.15, (meta.startX - meta.orig.x) / meta.orig.width))
            : 0.5;
        const nextBounds = clampWindowBounds(
          {
            x: Math.round(e.clientX - restoredSize.width * ratio),
            y: Math.round(Math.max(workArea.y, e.clientY - 20)),
            width: restoredSize.width,
            height: restoredSize.height,
          },
          workArea,
          { minWidth: win.minWidth, minHeight: win.minHeight }
        );
        core.restoreWindow(win.id, { bounds: nextBounds });
        meta.kind = 'drag';
        meta.startX = e.clientX;
        meta.startY = e.clientY;
        meta.orig = nextBounds;
        latestBoundsRef.current = nextBounds;
        dragX.set(0);
        dragY.set(0);
        return;
      }

      if (meta.kind === 'drag') {
        const clamped = clampWindowBounds(
          {
            ...meta.orig,
            x: meta.orig.x + dx,
            y: meta.orig.y + dy,
          },
          workArea,
          { minWidth: win.minWidth, minHeight: win.minHeight }
        );
        latestBoundsRef.current = clamped;
        dragX.set(clamped.x - meta.orig.x);
        dragY.set(clamped.y - meta.orig.y);
        return;
      }

      const dir = meta.dir!;
      const effectiveMinW = Math.min(win.minWidth, workArea.width);
      const effectiveMinH = Math.min(win.minHeight, workArea.height);
      let { x, y, width, height } = meta.orig;
      if (dir.includes('e')) {
        const maxW = Math.max(effectiveMinW, workArea.x + workArea.width - meta.orig.x);
        width = Math.min(maxW, Math.max(effectiveMinW, meta.orig.width + dx));
      }
      if (dir.includes('s')) {
        const maxH = Math.max(effectiveMinH, workArea.y + workArea.height - meta.orig.y);
        height = Math.min(maxH, Math.max(effectiveMinH, meta.orig.height + dy));
      }
      if (dir.includes('w')) {
        const rightEdge = meta.orig.x + meta.orig.width;
        const maxW = Math.min(workArea.width, Math.max(effectiveMinW, rightEdge - workArea.x));
        const proposedW = Math.min(maxW, Math.max(effectiveMinW, meta.orig.width - dx));
        x = rightEdge - proposedW;
        width = proposedW;
      }
      if (dir.includes('n')) {
        const bottomEdge = meta.orig.y + meta.orig.height;
        const maxH = Math.min(workArea.height, Math.max(effectiveMinH, bottomEdge - workArea.y));
        const proposedH = Math.min(maxH, Math.max(effectiveMinH, meta.orig.height - dy));
        y = Math.max(workArea.y, bottomEdge - proposedH);
        height = bottomEdge - y;
      }
      const clampedResize = clampWindowBounds({ x, y, width, height }, workArea, {
        minWidth: win.minWidth,
        minHeight: win.minHeight,
      });
      latestBoundsRef.current = clampedResize;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          setDraftBounds({ ...latestBoundsRef.current });
        });
      }
    };

    const handlePointerUp = () => {
      const meta = dragMetaRef.current;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (meta && meta.kind !== 'pending-unmax-drag') {
        const finalBounds = latestBoundsRef.current;
        if (meta.kind === 'drag') {
          core.moveWindow(win.id, { x: finalBounds.x, y: finalBounds.y });
        } else {
          core.resizeWindow(win.id, finalBounds);
        }
      }
      dragMetaRef.current = null;
      setDraftBounds(null);
      setInteraction('idle');
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      delete document.documentElement.dataset.swhiWindowDragging;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [interaction, core, win.id, win.minWidth, win.minHeight, win.restoreBounds, dragX, dragY]);

  const startDrag = (e: React.PointerEvent) => {
    if (inLiveOverview || e.button !== 0 || (win.mode !== 'normal' && win.mode !== 'maximized')) return;
    e.preventDefault();
    core.focusWindow(win.id);
    latestBoundsRef.current = win.bounds;
    dragMetaRef.current = {
      kind: win.mode === 'maximized' ? 'pending-unmax-drag' : 'drag',
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...win.bounds },
    };
    setInteraction('drag');
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent) => {
    if (inLiveOverview || e.button !== 0 || win.mode !== 'normal' || !win.resizable) return;
    e.stopPropagation();
    e.preventDefault();
    core.focusWindow(win.id);
    latestBoundsRef.current = win.bounds;
    dragMetaRef.current = {
      kind: 'resize',
      dir,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...win.bounds },
    };
    setInteraction('resize');
  };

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
      {/* Layer 1: Window Geometry + GPU Drag + inert isolation when minimized */}
      <motion.div
        inert={isMinimized || undefined}
        className={
          // Keep the maximized inset while minimized-from-maximized so the flight's first frame
          // never jumps 6px outward when the mode flips to 'minimized'.
          (win.mode === 'maximized' || (isMinimized && win.restoreMode === 'maximized')) &&
          !inLiveOverview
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
              className={`relative h-full w-full rounded-2xl ${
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
              <motion.div
                data-testid={`window-clip-${win.appId}`}
                className={windowSurfaceClassName('border-0 shadow-none')}
              >
                <WindowTitlebar
                  title={win.title}
                  dirty={win.dirty}
                  focused={isFocused}
                  maximized={win.mode === 'maximized'}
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
                  onClose={handleCloseClick}
                  onMinimize={() => core.minimizeWindow(win.id)}
                  onMaximize={() => core.maximizeWindow(win.id)}
                />

                {/* Layer 5: Content Slot (iframe stays mounted & alive across minimize/restore/Mission Control) */}
                <div className="relative flex-1 overflow-hidden bg-transparent">
                  <ShellErrorBoundary areaLabel={`窗口「${win.title}」`}>{children}</ShellErrorBoundary>
                  {!isFocused && !isMinimized && !inLiveOverview && interaction === 'idle' && win.status === 'ready' && (
                    <div
                      aria-hidden="true"
                      data-testid={`window-focus-catcher-${win.appId}`}
                      onPointerDown={() => core.focusWindow(win.id)}
                      className="absolute inset-0 z-20 cursor-default bg-transparent"
                    />
                  )}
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
              </motion.div>

              {/* Live Mission Control interactive selection overlay on the real scaled WindowFrame */}
              {inLiveOverview && (
                <div
                  data-mission-card="true"
                  data-testid={`mission-control-live-${win.appId}`}
                  onMouseEnter={() => missionControl.setHoveredId(win.id)}
                  onMouseLeave={() =>
                    missionControl.setHoveredId(
                      missionControl.hoveredId === win.id ? null : missionControl.hoveredId
                    )
                  }
                  className="absolute inset-0 z-50 flex flex-col justify-between rounded-2xl"
                >
                  <button
                    type="button"
                    aria-label={`切换到窗口 ${win.title}`}
                    data-testid={`mission-control-select-${win.appId}`}
                    onClick={() => {
                      core.setOverlay('none');
                      core.focusWindow(win.id);
                    }}
                    className="h-full w-full cursor-pointer rounded-2xl bg-transparent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-sm"
                    aria-label={`关闭窗口 ${win.title}`}
                    data-testid={`mission-control-close-${win.appId}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseClick();
                    }}
                    className="absolute -right-3 -top-3 z-10 size-9 rounded-full border border-border bg-card/95 text-foreground shadow-float hover:bg-destructive hover:text-destructive-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                  <div className="pointer-events-none absolute -bottom-11 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-black/75 px-3.5 py-1.5 text-supporting font-medium text-white shadow-float backdrop-blur-md">
                    <AppIcon
                      icon={appEntry?.manifest.icon ?? 'icon:default'}
                      name={win.title}
                      size={20}
                      accentColor={appEntry?.manifest.accentColor}
                    />
                    <span>
                      {win.dirty ? '● ' : ''}
                      {win.title}
                    </span>
                  </div>
                </div>
              )}
            </motion.section>
            </motion.div>
          </motion.div>
        </motion.div>
      </motion.div>

      {/* Unsaved Changes Confirmation Dialog (plan.md §7.5) */}
      <Dialog open={dirtyDialogOpen} onOpenChange={setDirtyDialogOpen}>
        <DialogContent>
          <DialogTitle>确认关闭「{win.title}」？</DialogTitle>
          <DialogDescription>
            该应用当前存在未保存的编辑内容。继续关闭将丢弃未保存修改；宿主不会静默自动提交业务数据。
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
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
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
