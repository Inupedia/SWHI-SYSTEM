import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMotionValue, type MotionValue } from '@swhi/system-ui/motion';
import type { WindowBounds } from '@swhi/system-contracts';
import { clampWindowBounds } from '@swhi/system-core';
import type { WindowResizeDirection } from '@swhi/system-ui';

export type WindowInteractionMode = 'idle' | 'drag' | 'resize';

export interface ResizeBoundsInput {
  orig: WindowBounds;
  dir: WindowResizeDirection;
  dx: number;
  dy: number;
  workArea: WindowBounds;
  minWidth: number;
  minHeight: number;
}

/**
 * Pure 8-direction window resize calculation clamped to the current work area.
 */
export function computeResizedWindowBounds({
  orig,
  dir,
  dx,
  dy,
  workArea,
  minWidth,
  minHeight,
}: ResizeBoundsInput): WindowBounds {
  const effectiveMinW = Math.min(minWidth, workArea.width);
  const effectiveMinH = Math.min(minHeight, workArea.height);
  let { x, y, width, height } = orig;

  if (dir.includes('e')) {
    const maxW = Math.max(effectiveMinW, workArea.x + workArea.width - orig.x);
    width = Math.min(maxW, Math.max(effectiveMinW, orig.width + dx));
  }
  if (dir.includes('s')) {
    const maxH = Math.max(effectiveMinH, workArea.y + workArea.height - orig.y);
    height = Math.min(maxH, Math.max(effectiveMinH, orig.height + dy));
  }
  if (dir.includes('w')) {
    const rightEdge = orig.x + orig.width;
    const maxW = Math.min(workArea.width, Math.max(effectiveMinW, rightEdge - workArea.x));
    const proposedW = Math.min(maxW, Math.max(effectiveMinW, orig.width - dx));
    x = rightEdge - proposedW;
    width = proposedW;
  }
  if (dir.includes('n')) {
    const bottomEdge = orig.y + orig.height;
    const maxH = Math.min(workArea.height, Math.max(effectiveMinH, bottomEdge - workArea.y));
    const proposedH = Math.min(maxH, Math.max(effectiveMinH, orig.height - dy));
    y = Math.max(workArea.y, bottomEdge - proposedH);
    height = bottomEdge - y;
  }

  return clampWindowBounds({ x, y, width, height }, workArea, {
    minWidth: effectiveMinW,
    minHeight: effectiveMinH,
  });
}

export interface UseWindowInteractionOptions {
  bounds: WindowBounds;
  maximized: boolean;
  minimized: boolean;
  resizable: boolean;
  inLiveOverview: boolean;
  minWidth: number;
  minHeight: number;
  getWorkArea: () => WindowBounds;
  getRestoreBounds: (workArea: WindowBounds) => WindowBounds;
  sectionRef: React.RefObject<HTMLElement | null>;
  onFocus: () => void;
  onUnmaximizeDrag: (nextBounds: WindowBounds) => void;
  onCommitMove: (bounds: WindowBounds) => void;
  onCommitResize: (bounds: WindowBounds) => void;
}

export interface WindowInteractionResult {
  interaction: WindowInteractionMode;
  activeBounds: WindowBounds;
  dragX: MotionValue<number>;
  dragY: MotionValue<number>;
  startDrag: (e: React.PointerEvent) => void;
  startResize: (dir: WindowResizeDirection) => (e: React.PointerEvent) => void;
}

interface ActivePointerMeta {
  kind: 'drag' | 'resize' | 'pending-unmax-drag';
  dir?: WindowResizeDirection;
  startX: number;
  startY: number;
  orig: WindowBounds;
}

/**
 * Shared desktop window drag / resize / unmaximize-on-drag / minimize-focus-blur controller.
 * Used by both `WindowFrame` and `SettingsWindow` so their geometry, GPU drag offsets,
 * iframe pointer shielding, and clamping stay strictly aligned.
 */
export function useWindowInteraction({
  bounds,
  maximized,
  minimized,
  resizable,
  inLiveOverview,
  minWidth,
  minHeight,
  getWorkArea,
  getRestoreBounds,
  sectionRef,
  onFocus,
  onUnmaximizeDrag,
  onCommitMove,
  onCommitResize,
}: UseWindowInteractionOptions): WindowInteractionResult {
  const [interaction, setInteraction] = useState<WindowInteractionMode>('idle');
  const [draftBounds, setDraftBounds] = useState<WindowBounds | null>(null);

  // GPU-composited drag delta: updates at native 60/120Hz with zero React re-renders or layout reflows
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);

  const dragMetaRef = useRef<ActivePointerMeta | null>(null);
  const latestBoundsRef = useRef<WindowBounds>(bounds);
  const rafRef = useRef<number | null>(null);

  const callbacksRef = useRef({
    getWorkArea,
    getRestoreBounds,
    onUnmaximizeDrag,
    onCommitMove,
    onCommitResize,
  });
  callbacksRef.current = {
    getWorkArea,
    getRestoreBounds,
    onUnmaximizeDrag,
    onCommitMove,
    onCommitResize,
  };

  // Reset GPU drag offset in lockstep with committed bounds to guarantee zero post-drop jump/flash
  useLayoutEffect(() => {
    if (interaction === 'idle') {
      dragX.set(0);
      dragY.set(0);
    }
  }, [bounds.x, bounds.y, interaction, dragX, dragY]);

  // Release focus inside a minimized (inert + aria-hidden) window so keyboard focus never hides inside
  useEffect(() => {
    if (!minimized) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && sectionRef.current?.contains(active)) {
      active.blur();
    }
  }, [minimized, sectionRef]);

  useEffect(() => {
    if (interaction === 'idle') return;
    document.documentElement.dataset.swhiWindowDragging = 'true';

    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      const dx = e.clientX - meta.startX;
      const dy = e.clientY - meta.startY;
      const workArea = callbacksRef.current.getWorkArea();
      const effectiveMinW = Math.min(minWidth, workArea.width);
      const effectiveMinH = Math.min(minHeight, workArea.height);

      if (meta.kind === 'pending-unmax-drag') {
        if (Math.hypot(dx, dy) < 6) return;
        const restoredSize = callbacksRef.current.getRestoreBounds(workArea);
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
          { minWidth: effectiveMinW, minHeight: effectiveMinH }
        );
        callbacksRef.current.onUnmaximizeDrag(nextBounds);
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
          { minWidth: effectiveMinW, minHeight: effectiveMinH }
        );
        latestBoundsRef.current = clamped;
        dragX.set(clamped.x - meta.orig.x);
        dragY.set(clamped.y - meta.orig.y);
        return;
      }

      const clampedResize = computeResizedWindowBounds({
        orig: meta.orig,
        dir: meta.dir!,
        dx,
        dy,
        workArea,
        minWidth,
        minHeight,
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
          callbacksRef.current.onCommitMove(finalBounds);
        } else {
          callbacksRef.current.onCommitResize(finalBounds);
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
  }, [interaction, minWidth, minHeight, dragX, dragY]);

  const activeBounds = maximized ? bounds : (draftBounds ?? bounds);

  const startDrag = (e: React.PointerEvent) => {
    if (inLiveOverview || e.button !== 0 || minimized) return;
    e.preventDefault();
    onFocus();
    latestBoundsRef.current = activeBounds;
    dragMetaRef.current = {
      kind: maximized ? 'pending-unmax-drag' : 'drag',
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...activeBounds },
    };
    setInteraction('drag');
  };

  const startResize = (dir: WindowResizeDirection) => (e: React.PointerEvent) => {
    if (inLiveOverview || e.button !== 0 || maximized || minimized || !resizable) return;
    e.stopPropagation();
    e.preventDefault();
    onFocus();
    latestBoundsRef.current = bounds;
    dragMetaRef.current = {
      kind: 'resize',
      dir,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...bounds },
    };
    setInteraction('resize');
  };

  return {
    interaction,
    activeBounds,
    dragX,
    dragY,
    startDrag,
    startResize,
  };
}
