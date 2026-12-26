import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMotionValue, type MotionValue } from '@swhi/system-ui/motion';
import type { WindowBounds, WorkArea } from '@swhi/system-contracts';
import { clampWindowBounds } from '@swhi/system-core';
import type { WindowResizeDirection } from '@swhi/system-ui';
import { detectEdgeSnapTarget, type EdgeSnapTarget } from './snap-detection';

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
  snapped?: boolean;
  minimized: boolean;
  resizable: boolean;
  maximizable?: boolean;
  enableEdgeSnap?: boolean;
  inLiveOverview: boolean;
  minWidth: number;
  minHeight: number;
  getWorkArea: () => WorkArea;
  getRestoreBounds: (workArea: WorkArea) => WindowBounds;
  frameRef?: React.RefObject<HTMLElement | null>;
  sectionRef: React.RefObject<HTMLElement | null>;
  onFocus: () => void;
  onUnmaximizeDrag: (nextBounds: WindowBounds) => void;
  onCommitMove: (bounds: WindowBounds) => void;
  onCommitResize: (bounds: WindowBounds) => void;
  onSnapPreviewChange?: (target: EdgeSnapTarget | null) => void;
  onCommitSnap?: (target: EdgeSnapTarget, releaseVisualBounds: WindowBounds) => void;
}

export interface WindowInteractionResult {
  interaction: WindowInteractionMode;
  activeBounds: WindowBounds;
  dragX: MotionValue<number>;
  dragY: MotionValue<number>;
  startDrag: (e: React.PointerEvent) => void;
  startResize: (dir: WindowResizeDirection) => (e: React.PointerEvent) => void;
}

const NORMAL_DRAG_THRESHOLD_PX = 3;
const UNMAX_DRAG_THRESHOLD_PX = 6;

interface ActivePointerMeta {
  kind: 'pending-drag' | 'drag' | 'resize' | 'pending-unmax-drag';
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
  snapped = false,
  minimized,
  resizable,
  maximizable = true,
  enableEdgeSnap = false,
  inLiveOverview,
  minWidth,
  minHeight,
  getWorkArea,
  getRestoreBounds,
  frameRef,
  sectionRef,
  onFocus,
  onUnmaximizeDrag,
  onCommitMove,
  onCommitResize,
  onSnapPreviewChange,
  onCommitSnap,
}: UseWindowInteractionOptions): WindowInteractionResult {
  const [interaction, setInteraction] = useState<WindowInteractionMode>('idle');
  const [draftBounds, setDraftBounds] = useState<WindowBounds | null>(null);

  // GPU-composited drag delta: updates at native 60/120Hz with zero React re-renders or layout reflows
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);

  const dragMetaRef = useRef<ActivePointerMeta | null>(null);
  const latestBoundsRef = useRef<WindowBounds>(bounds);
  const activeSnapTargetRef = useRef<EdgeSnapTarget | null>(null);
  const snapSuppressedUntilLeaveRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const cleanupSessionRef = useRef<(() => void) | null>(null);

  const callbacksRef = useRef({
    getWorkArea,
    getRestoreBounds,
    onUnmaximizeDrag,
    onCommitMove,
    onCommitResize,
    onSnapPreviewChange,
    onCommitSnap,
    minWidth,
    minHeight,
    resizable,
    maximizable,
    enableEdgeSnap,
  });
  callbacksRef.current = {
    getWorkArea,
    getRestoreBounds,
    onUnmaximizeDrag,
    onCommitMove,
    onCommitResize,
    onSnapPreviewChange,
    onCommitSnap,
    minWidth,
    minHeight,
    resizable,
    maximizable,
    enableEdgeSnap,
  };

  // Synchronously flush GPU drag transform in lockstep with React's committed left/top so
  // Motion's async frame.render never leaves 1 frame of double-offset overshoot on drop.
  useLayoutEffect(() => {
    if (interaction === 'idle') {
      dragX.jump(0);
      dragY.jump(0);
      const frameEl = frameRef?.current;
      if (frameEl) {
        frameEl.style.transform = 'none';
      }
    }
  }, [bounds.x, bounds.y, interaction, dragX, dragY, frameRef]);

  // Release focus inside a minimized (inert + aria-hidden) window so keyboard focus never hides inside
  useEffect(() => {
    if (!minimized) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && sectionRef.current?.contains(active)) {
      active.blur();
    }
  }, [minimized, sectionRef]);

  useEffect(() => {
    return () => {
      cleanupSessionRef.current?.();
      cleanupSessionRef.current = null;
    };
  }, []);

  const attachPointerSession = () => {
    cleanupSessionRef.current?.();
    document.documentElement.dataset.swhiWindowDragging = 'true';

    const handlePointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      const dx = e.clientX - meta.startX;
      const dy = e.clientY - meta.startY;
      const {
        getWorkArea: readWorkArea,
        getRestoreBounds: readRestoreBounds,
        minWidth: curMinW,
        minHeight: curMinH,
      } = callbacksRef.current;
      const workArea = readWorkArea();
      const effectiveMinW = Math.min(curMinW, workArea.width);
      const effectiveMinH = Math.min(curMinH, workArea.height);

      if (meta.kind === 'pending-unmax-drag') {
        if (Math.hypot(dx, dy) < UNMAX_DRAG_THRESHOLD_PX) return;
        const restoredSize = readRestoreBounds(workArea);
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
        dragX.jump(0);
        dragY.jump(0);
        setInteraction('drag');
        return;
      }

      if (meta.kind === 'pending-drag') {
        if (Math.hypot(dx, dy) < NORMAL_DRAG_THRESHOLD_PX) return;
        meta.kind = 'drag';
        setInteraction('drag');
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

        if (callbacksRef.current.enableEdgeSnap && callbacksRef.current.onCommitSnap) {
          const candidate = detectEdgeSnapTarget({
            clientX: e.clientX,
            clientY: e.clientY,
            workArea,
            resizable: callbacksRef.current.resizable,
            maximizable: callbacksRef.current.maximizable,
          });
          if (candidate === null) {
            snapSuppressedUntilLeaveRef.current = false;
          }
          const effectiveTarget = snapSuppressedUntilLeaveRef.current ? null : candidate;
          if (effectiveTarget !== activeSnapTargetRef.current) {
            activeSnapTargetRef.current = effectiveTarget;
            callbacksRef.current.onSnapPreviewChange?.(effectiveTarget);
          }
        } else if (activeSnapTargetRef.current !== null) {
          activeSnapTargetRef.current = null;
          callbacksRef.current.onSnapPreviewChange?.(null);
        }
        return;
      }

      const clampedResize = computeResizedWindowBounds({
        orig: meta.orig,
        dir: meta.dir!,
        dx,
        dy,
        workArea,
        minWidth: curMinW,
        minHeight: curMinH,
      });
      latestBoundsRef.current = clampedResize;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          setDraftBounds({ ...latestBoundsRef.current });
        });
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeSnapTargetRef.current !== null) {
        e.preventDefault();
        e.stopPropagation();
        snapSuppressedUntilLeaveRef.current = true;
        activeSnapTargetRef.current = null;
        callbacksRef.current.onSnapPreviewChange?.(null);
      }
    };

    const cleanup = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (activeSnapTargetRef.current !== null) {
        activeSnapTargetRef.current = null;
        callbacksRef.current.onSnapPreviewChange?.(null);
      }
      snapSuppressedUntilLeaveRef.current = false;
      delete document.documentElement.dataset.swhiWindowDragging;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (cleanupSessionRef.current === cleanup) cleanupSessionRef.current = null;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      const committedSnap = e.type === 'pointerup' ? activeSnapTargetRef.current : null;
      cleanup();
      if (meta && meta.kind === 'drag') {
        const finalBounds = latestBoundsRef.current;
        if (committedSnap && callbacksRef.current.onCommitSnap) {
          callbacksRef.current.onCommitSnap(committedSnap, finalBounds);
        } else if (finalBounds.x !== meta.orig.x || finalBounds.y !== meta.orig.y) {
          callbacksRef.current.onCommitMove(finalBounds);
        }
      } else if (meta && meta.kind === 'resize') {
        callbacksRef.current.onCommitResize(latestBoundsRef.current);
      }
      dragMetaRef.current = null;
      setDraftBounds(null);
      setInteraction('idle');
    };

    cleanupSessionRef.current = cleanup;
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown, true);
  };

  const activeBounds = maximized ? bounds : (draftBounds ?? bounds);

  const startDrag = (e: React.PointerEvent) => {
    if (inLiveOverview || e.button !== 0 || minimized) return;
    e.preventDefault();
    onFocus();
    if (dragX.get() !== 0 || dragY.get() !== 0) {
      dragX.jump(0);
      dragY.jump(0);
    }
    activeSnapTargetRef.current = null;
    snapSuppressedUntilLeaveRef.current = false;
    latestBoundsRef.current = activeBounds;
    dragMetaRef.current = {
      kind: maximized || snapped ? 'pending-unmax-drag' : 'pending-drag',
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...activeBounds },
    };
    attachPointerSession();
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
    attachPointerSession();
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
