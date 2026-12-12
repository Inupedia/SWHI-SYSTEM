import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useMotionValue } from '@swhi/system-ui/motion';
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
import { EASE_APPLE, EASE_GENIE, SPRING_WINDOW, pickTransition } from '../motion/tokens';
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

  const [interaction, setInteraction] = useState<'idle' | 'drag' | 'resize'>('idle');
  const [draftBounds, setDraftBounds] = useState<WindowBounds | null>(null);
  const [dirtyDialogOpen, setDirtyDialogOpen] = useState(false);
  const [modeTransitioning, setModeTransitioning] = useState(false);
  const prevModeRef = useRef(win.mode);
  const prevMaxBoundsRef = useRef<WindowBounds | null>(win.mode === 'maximized' ? win.bounds : null);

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

  // Enable smooth CSS geometry transition on normal <-> maximized toggles
  // AND when a maximized window expands/shrinks due to Dock autoHide or viewport updates
  // (NEVER on drag/resize drop!)
  useLayoutEffect(() => {
    const prevMode = prevModeRef.current;
    prevModeRef.current = win.mode;
    const isMaxToggle =
      (prevMode === 'normal' && win.mode === 'maximized') ||
      (prevMode === 'maximized' && win.mode === 'normal');
    const prevMax = prevMaxBoundsRef.current;
    const isMaximizedWorkAreaResize =
      prevMode === 'maximized' &&
      win.mode === 'maximized' &&
      prevMax !== null &&
      (prevMax.x !== win.bounds.x ||
        prevMax.y !== win.bounds.y ||
        prevMax.width !== win.bounds.width ||
        prevMax.height !== win.bounds.height);
    prevMaxBoundsRef.current = win.mode === 'maximized' ? win.bounds : null;

    if ((isMaxToggle || isMaximizedWorkAreaResize) && !reduceMotion) {
      setModeTransitioning(true);
      const timer = window.setTimeout(() => setModeTransitioning(false), 280);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [win.mode, win.bounds, reduceMotion]);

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
        // Direct GPU transform update — exact 1:1 match with committed Core bounds, zero post-drop jump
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

  // Smooth maximize/restore geometry transitions ONLY during explicit normal <-> maximized toggles
  const geometryTransition =
    !reduceMotion && interaction === 'idle' && modeTransitioning
      ? 'left 260ms cubic-bezier(0.22, 1, 0.36, 1), top 260ms cubic-bezier(0.22, 1, 0.36, 1), width 260ms cubic-bezier(0.22, 1, 0.36, 1), height 260ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 220ms ease, box-shadow 200ms ease'
      : undefined;

  return (
    <>
      {/* Outer position & GPU drag wrapper (preserves iframe across minimize/restore) */}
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
          transition: geometryTransition,
          pointerEvents: isMinimized ? 'none' : 'auto',
          willChange: interaction === 'drag' ? 'transform' : undefined,
        }}
      >
        <motion.section
          ref={sectionRef}
          role="region"
          aria-label={win.title}
          aria-hidden={isMinimized ? 'true' : undefined}
          data-testid={`window-${win.appId}`}
          data-window-id={win.id}
          data-window-mode={win.mode}
          data-focused={String(isFocused)}
          onMouseDown={() => {
            if (!isMinimized) core.focusWindow(win.id);
          }}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.86, y: 24 }}
          animate={
            isMinimized
              ? {
                  opacity: 0,
                  scale: 0.28,
                  y: 300,
                  transition: pickTransition(reduceMotion, { duration: 0.32, ease: EASE_GENIE }),
                }
              : { opacity: 1, scale: 1, y: 0 }
          }
          exit={
            reduceMotion
              ? undefined
              : {
                  opacity: 0,
                  scale: 0.88,
                  y: 16,
                  transition: { duration: 0.18, ease: EASE_APPLE },
                }
          }
          transition={pickTransition(reduceMotion, SPRING_WINDOW)}
          className={windowSurfaceClassName()}
          style={{
            transformOrigin: 'center bottom',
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
