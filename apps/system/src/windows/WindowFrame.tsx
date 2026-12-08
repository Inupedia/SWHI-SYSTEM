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
} from '@swhi/system-ui';
import { BadgeCheck, Maximize2, Minus, X } from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, EASE_GENIE, SPRING_WINDOW, pickTransition } from '../motion/tokens';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface WindowFrameProps {
  win: WindowInstance;
  children: React.ReactNode;
}

export const WindowFrame: React.FC<WindowFrameProps> = ({ win, children }) => {
  const core = useSystemCore();
  const isFocused = useSystemSelector((s) => s.focusedWindowId === win.id);
  const appEntry = useSystemSelector((s) => s.catalog[win.appId]);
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
    kind: 'drag' | 'resize';
    dir?: ResizeDir;
    startX: number;
    startY: number;
    orig: WindowBounds;
  } | null>(null);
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

  useEffect(() => {
    if (interaction === 'idle') return;

    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      const dx = e.clientX - meta.startX;
      const dy = e.clientY - meta.startY;

      if (meta.kind === 'drag') {
        const clamped = clampWindowBounds(
          {
            ...meta.orig,
            x: meta.orig.x + dx,
            y: meta.orig.y + dy,
          },
          core.getState().workArea,
          { minWidth: win.minWidth, minHeight: win.minHeight }
        );
        latestBoundsRef.current = clamped;
        // Direct GPU transform update — exact 1:1 match with committed Core bounds, zero post-drop jump
        dragX.set(clamped.x - meta.orig.x);
        dragY.set(clamped.y - meta.orig.y);
        return;
      }

      const dir = meta.dir!;
      let { x, y, width, height } = meta.orig;
      if (dir.includes('e')) width = Math.max(win.minWidth, meta.orig.width + dx);
      if (dir.includes('s')) height = Math.max(win.minHeight, meta.orig.height + dy);
      if (dir.includes('w')) {
        const proposedW = Math.max(win.minWidth, meta.orig.width - dx);
        x = meta.orig.x + (meta.orig.width - proposedW);
        width = proposedW;
      }
      if (dir.includes('n')) {
        const proposedH = Math.max(win.minHeight, meta.orig.height - dy);
        y = Math.max(28, meta.orig.y + (meta.orig.height - proposedH));
        height = meta.orig.y + meta.orig.height - y;
      }
      latestBoundsRef.current = { x, y, width, height };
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
      if (meta) {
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
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [interaction, core, win.id, win.minWidth, win.minHeight, dragX, dragY]);

  const isMinimized = win.mode === 'minimized';
  const bounds = draftBounds ?? win.bounds;

  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || win.mode !== 'normal') return;
    e.preventDefault();
    core.focusWindow(win.id);
    latestBoundsRef.current = win.bounds;
    dragMetaRef.current = {
      kind: 'drag',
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
          zIndex: win.zIndex,
          x: dragX,
          y: dragY,
          transition: geometryTransition,
          pointerEvents: isMinimized ? 'none' : 'auto',
          willChange: interaction === 'drag' ? 'transform' : undefined,
        }}
      >
        <motion.section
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
          className="swhi-window-glass flex h-full w-full flex-col overflow-hidden rounded-2xl"
          style={{
            transformOrigin: 'center bottom',
            boxShadow: isFocused
              ? 'var(--swhi-window-shadow)'
              : '0 14px 36px -10px rgba(0, 0, 0, 0.28), 0 0 1px rgba(255, 255, 255, 0.1) inset',
            border: '1px solid var(--swhi-glass-outline)',
          }}
        >
          {/* macOS-style Glass Window Chrome (backdrop blur provided by parent .swhi-window-glass) */}
          <div
            data-testid={`window-titlebar-${win.appId}`}
            onPointerDown={startDrag}
            onDoubleClick={() => {
              if (win.maximizable) core.maximizeWindow(win.id);
            }}
            className="relative flex h-10 shrink-0 cursor-move items-center justify-between border-b border-border px-3.5 select-none"
            style={{
              background: 'var(--swhi-window-chrome)',
            }}
          >
            {/* Subtle top-edge holiday skin shimmer hairline (invisible on default skin) */}
            <div
              aria-hidden="true"
              className="swhi-window-skin-hairline pointer-events-none absolute inset-x-0 top-0 h-[2px]"
            />
            {/* Traffic Lights with macOS cluster-wide hover reveal */}
            <div
              className="group/lights z-10 flex items-center gap-2"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-label={`关闭 ${win.title}`}
                data-testid={`window-close-${win.appId}`}
                onClick={handleCloseClick}
                className="flex h-3 w-3 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  background: isFocused ? 'var(--swhi-traffic-red)' : 'var(--swhi-traffic-inactive)',
                }}
              >
                <X
                  className="h-2 w-2 text-[#6b0000] opacity-0 transition-opacity duration-150 group-hover/lights:opacity-100"
                  strokeWidth={2.5}
                />
              </button>

              <button
                type="button"
                aria-label={`最小化 ${win.title}`}
                data-testid={`window-minimize-${win.appId}`}
                onClick={() => core.minimizeWindow(win.id)}
                className="flex h-3 w-3 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  background: isFocused ? 'var(--swhi-traffic-yellow)' : 'var(--swhi-traffic-inactive)',
                }}
              >
                <Minus
                  className="h-2 w-2 text-[#704000] opacity-0 transition-opacity duration-150 group-hover/lights:opacity-100"
                  strokeWidth={2.5}
                />
              </button>

              <button
                type="button"
                disabled={!win.maximizable}
                aria-label={win.mode === 'maximized' ? `还原 ${win.title}` : `最大化 ${win.title}`}
                data-testid={`window-maximize-${win.appId}`}
                onClick={() => core.maximizeWindow(win.id)}
                className="flex h-3 w-3 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  background: isFocused ? 'var(--swhi-traffic-green)' : 'var(--swhi-traffic-inactive)',
                }}
              >
                <Maximize2
                  className="h-2 w-2 text-[#004d00] opacity-0 transition-opacity duration-150 group-hover/lights:opacity-100"
                  strokeWidth={2.5}
                />
              </button>
            </div>

            {/* Centered Title (plain text only, XSS safe) */}
            <div
              data-testid={`window-title-${win.appId}`}
              className="pointer-events-none absolute left-1/2 max-w-[60%] -translate-x-1/2 truncate text-supporting font-semibold text-foreground"
            >
              {win.dirty ? '● ' : ''}
              {win.title}
            </div>

            {isOfficial ? (
              <span
                data-testid={`window-official-badge-${win.appId}`}
                title="InupediaOS · SWHI 官方应用"
                onPointerDown={(e) => e.stopPropagation()}
                className="z-10 inline-flex h-[20px] shrink-0 items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2 text-[11px] font-medium leading-none text-primary"
              >
                <BadgeCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>官方</span>
              </span>
            ) : (
              <div className="w-14" aria-hidden="true" />
            )}
          </div>

          {/* Content Slot with Pointer Shield during drag/resize so iframes never steal pointer events */}
          <div className="relative flex-1 overflow-hidden bg-transparent">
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
          {win.mode === 'normal' && win.resizable && (
            <>
              <div onPointerDown={startResize('n')} className="absolute left-2 right-2 top-0 h-1.5 cursor-ns-resize" />
              <div onPointerDown={startResize('s')} className="absolute bottom-0 left-2 right-2 h-1.5 cursor-ns-resize" />
              <div onPointerDown={startResize('w')} className="absolute bottom-2 left-0 top-2 w-1.5 cursor-ew-resize" />
              <div onPointerDown={startResize('e')} className="absolute bottom-2 right-0 top-2 w-1.5 cursor-ew-resize" />
              <div onPointerDown={startResize('nw')} className="absolute left-0 top-0 h-3 w-3 cursor-nwse-resize" />
              <div onPointerDown={startResize('ne')} className="absolute right-0 top-0 h-3 w-3 cursor-nesw-resize" />
              <div onPointerDown={startResize('sw')} className="absolute bottom-0 left-0 h-3 w-3 cursor-nesw-resize" />
              <div onPointerDown={startResize('se')} className="absolute bottom-0 right-0 h-3 w-3 cursor-nwse-resize" />
            </>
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
