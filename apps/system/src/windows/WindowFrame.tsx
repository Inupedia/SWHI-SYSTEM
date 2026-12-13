import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  EASE_APPLE,
  FULL_RECT_CLIP_PATH,
  MOTION_SPRINGS,
  RESTORED_WINDOW_TRANSFORM,
  SPRING_WINDOW,
  animate,
  computeFlipTransform,
  computeMinimizeTargetTransform,
  dockAppAnchorId,
  motion,
  motionTransitions,
  pickTransition,
  resolveDockTargetAnchor,
  useMotionValue,
  type MinimizeTransformTarget,
} from '@swhi/system-ui/motion';
import type { WindowBounds, WindowInstance } from '@swhi/system-contracts';
import { clampWindowBounds } from '@swhi/system-core';
import {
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
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';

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

  const [interaction, setInteraction] = useState<'idle' | 'drag' | 'resize'>('idle');
  const [draftBounds, setDraftBounds] = useState<WindowBounds | null>(null);
  const [dirtyDialogOpen, setDirtyDialogOpen] = useState(false);
  const [minimizeTarget, setMinimizeTarget] = useState<MinimizeTransformTarget | null>(null);

  const prevModeRef = useRef(win.mode);
  const prevBoundsRef = useRef<WindowBounds>(win.bounds);

  // GPU-composited drag delta: updates at native 60/120Hz with ZERO React re-renders or layout reflows
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);

  // GPU-composited FLIP transform for normal <-> maximized (eliminates per-frame left/top/width/height reflow)
  const flipX = useMotionValue(0);
  const flipY = useMotionValue(0);
  const flipScaleX = useMotionValue(1);
  const flipScaleY = useMotionValue(1);
  const flipControlsRef = useRef<Array<{ stop: () => void }>>([]);

  const stopFlipAnimations = () => {
    for (const ctrl of flipControlsRef.current) ctrl.stop();
    flipControlsRef.current = [];
  };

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

  // Compute real Dock target coordinates right before minimizing (or refreshing while minimized)
  useLayoutEffect(() => {
    if (win.mode !== 'minimized') {
      return;
    }
    const viewport = {
      width: typeof window === 'undefined' ? 1366 : window.innerWidth,
      height: typeof window === 'undefined' ? 768 : window.innerHeight,
    };
    const anchor = resolveDockTargetAnchor(
      dockAppAnchorId(win.appId),
      dockPosition,
      viewport,
      dockIconSize
    );
    const target = computeMinimizeTargetTransform({
      windowBounds: win.bounds,
      targetAnchor: anchor,
      dockPosition,
      style: reduceMotion ? 'scale' : 'genie',
    });
    setMinimizeTarget(target);
  }, [win.mode, win.appId, win.bounds, dockPosition, dockIconSize, reduceMotion]);

  // FLIP GPU transform on normal <-> maximized toggles & maximized workArea resizes (NEVER on drag/resize)
  useLayoutEffect(() => {
    const prevMode = prevModeRef.current;
    const prevBounds = prevBoundsRef.current;
    prevModeRef.current = win.mode;
    prevBoundsRef.current = win.bounds;

    const isMaxToggle =
      (prevMode === 'normal' && win.mode === 'maximized') ||
      (prevMode === 'maximized' && win.mode === 'normal');
    const isMaximizedWorkAreaResize =
      prevMode === 'maximized' &&
      win.mode === 'maximized' &&
      (prevBounds.x !== win.bounds.x ||
        prevBounds.y !== win.bounds.y ||
        prevBounds.width !== win.bounds.width ||
        prevBounds.height !== win.bounds.height);

    if ((!isMaxToggle && !isMaximizedWorkAreaResize) || reduceMotion || interaction !== 'idle') {
      return;
    }

    const delta = computeFlipTransform(prevBounds, win.bounds);
    stopFlipAnimations();
    flipX.set(delta.x);
    flipY.set(delta.y);
    flipScaleX.set(delta.scaleX);
    flipScaleY.set(delta.scaleY);

    const transition = MOTION_SPRINGS.maximize;
    flipControlsRef.current = [
      animate(flipX, 0, transition),
      animate(flipY, 0, transition),
      animate(flipScaleX, 1, transition),
      animate(flipScaleY, 1, transition),
    ];

    return () => {
      stopFlipAnimations();
    };
  }, [win.mode, win.bounds, reduceMotion, interaction, flipX, flipY, flipScaleX, flipScaleY]);

  // Immediately cancel any in-flight FLIP if user starts dragging or resizing
  useEffect(() => {
    if (interaction !== 'idle') {
      stopFlipAnimations();
      flipX.set(0);
      flipY.set(0);
      flipScaleX.set(1);
      flipScaleY.set(1);
    }
  }, [interaction, flipX, flipY, flipScaleX, flipScaleY]);

  // Reset GPU drag offset in lockstep with committed core bounds to guarantee zero post-drop jump/flash
  useLayoutEffect(() => {
    if (interaction === 'idle') {
      dragX.set(0);
      dragY.set(0);
    }
  }, [win.bounds.x, win.bounds.y, interaction, dragX, dragY]);

  // Release focus inside a minimized (aria-hidden) window so keyboard focus never hides inside aria-hidden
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

  const isMinimized = win.mode === 'minimized';
  const bounds = draftBounds ?? win.bounds;

  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || (win.mode !== 'normal' && win.mode !== 'maximized')) return;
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
    if (e.button !== 0 || win.mode !== 'normal' || !win.resizable) return;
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

  const effectiveMinimizeTarget = minimizeTarget ?? {
    x: 0,
    y: 260,
    scaleX: 0.14,
    scaleY: 0.14,
    opacity: 0,
    clipPath: FULL_RECT_CLIP_PATH,
    borderRadius: 28,
  };

  const sectionAnimate = isMinimized
    ? reduceMotion
      ? {
          opacity: 0,
          x: 0,
          y: 0,
          scaleX: 1,
          scaleY: 1,
          clipPath: FULL_RECT_CLIP_PATH,
          transition: pickTransition(true, motionTransitions.windowMinimize),
        }
      : {
          opacity: effectiveMinimizeTarget.opacity,
          x: effectiveMinimizeTarget.x,
          y: effectiveMinimizeTarget.y,
          scaleX: effectiveMinimizeTarget.scaleX,
          scaleY: effectiveMinimizeTarget.scaleY,
          clipPath: effectiveMinimizeTarget.clipPath,
          borderRadius: effectiveMinimizeTarget.borderRadius,
          transition: pickTransition(false, motionTransitions.windowMinimize),
        }
    : {
        opacity: RESTORED_WINDOW_TRANSFORM.opacity,
        x: RESTORED_WINDOW_TRANSFORM.x,
        y: RESTORED_WINDOW_TRANSFORM.y,
        scaleX: RESTORED_WINDOW_TRANSFORM.scaleX,
        scaleY: RESTORED_WINDOW_TRANSFORM.scaleY,
        clipPath: RESTORED_WINDOW_TRANSFORM.clipPath,
        borderRadius: RESTORED_WINDOW_TRANSFORM.borderRadius,
        transition: pickTransition(reduceMotion, SPRING_WINDOW),
      };

  return (
    <>
      {/* Layer 1: Outer fixed geometry & GPU drag wrapper (preserves iframe across minimize/restore) */}
      <motion.div
        className={win.mode === 'maximized' ? 'p-1.5' : undefined}
        style={{
          position: 'fixed',
          left: bounds.x,
          top: bounds.y,
          width: bounds.width,
          height: bounds.height,
          zIndex: paintZIndex ?? win.zIndex,
          x: dragX,
          y: dragY,
          pointerEvents: isMinimized ? 'none' : 'auto',
          willChange: interaction === 'drag' ? 'transform' : undefined,
        }}
      >
        {/* Layer 2: GPU FLIP maximize/restore transform wrapper (zero CSS layout reflow) */}
        <motion.div
          className="h-full w-full"
          style={{
            x: flipX,
            y: flipY,
            scaleX: flipScaleX,
            scaleY: flipScaleY,
            transformOrigin: '50% 50%',
          }}
        >
          {/* Layer 3: Open / Close / Dock-targeted Genie Minimize & Interruptible Restore */}
          <motion.section
            ref={sectionRef}
            role="region"
            aria-label={win.title}
            aria-hidden={isMinimized ? 'true' : undefined}
            data-testid={`window-${win.appId}`}
            data-window-id={win.id}
            data-window-mode={win.mode}
            data-focused={String(isFocused)}
            data-minimize-target-x={isMinimized ? String(effectiveMinimizeTarget.x) : undefined}
            data-minimize-target-y={isMinimized ? String(effectiveMinimizeTarget.y) : undefined}
            onMouseDown={() => {
              if (!isMinimized) core.focusWindow(win.id);
            }}
            initial={
              reduceMotion
                ? false
                : {
                    opacity: 0,
                    scaleX: 0.9,
                    scaleY: 0.9,
                    y: 20,
                    clipPath: FULL_RECT_CLIP_PATH,
                  }
            }
            animate={sectionAnimate}
            exit={
              reduceMotion
                ? undefined
                : {
                    opacity: 0,
                    scaleX: 0.92,
                    scaleY: 0.92,
                    y: 12,
                    transition: { duration: 0.18, ease: EASE_APPLE },
                  }
            }
            className={windowSurfaceClassName()}
            style={{
              transformOrigin: '50% 50%',
              ...windowSurfaceStyle(isFocused),
            }}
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
                if (win.maximizable) core.maximizeWindow(win.id);
              }}
              onClose={handleCloseClick}
              onMinimize={() => core.minimizeWindow(win.id)}
              onMaximize={() => core.maximizeWindow(win.id)}
            />

            {/* Content Slot with Pointer Shield during drag/resize + click-to-focus catcher for unfocused background iframes */}
            <div className="relative flex-1 overflow-hidden bg-transparent">
              <ShellErrorBoundary areaLabel={`窗口「${win.title}」`}>{children}</ShellErrorBoundary>
              {!isFocused && !isMinimized && interaction === 'idle' && win.status === 'ready' && (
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
            {win.mode === 'normal' && win.resizable && (
              <WindowResizeHandles onResizeStart={(dir, event) => startResize(dir)(event)} />
            )}
          </motion.section>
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
