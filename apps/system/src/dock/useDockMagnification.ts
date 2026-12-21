import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MOTION_SPRINGS,
  SHELL_ANCHOR_IDS,
  computeDockFrameLayout,
  motionValue,
  registerShellAnchor,
  springValue,
  useMotionValue,
  useSpring,
  type MotionValue,
} from '@swhi/system-ui/motion';

export const DOCK_GAP = 10;
export const DOCK_PAD = 12;
const DIVIDER_SPAN = 13; // 1px divider + 6px breathing space each side
const EFFECT_RADIUS = 140;

interface DockSlotPool {
  scales: MotionValue<number>[];
  shifts: MotionValue<number>[];
  dividers: [MotionValue<number>, MotionValue<number>];
}

// Springs belong to positions. Focusing a window can move an existing keyed tile to another slot.
function ensureSlotPool(pool: DockSlotPool, count: number): void {
  while (pool.scales.length < count) {
    pool.scales.push(springValue<number>(1, MOTION_SPRINGS.dockMagnify));
    pool.shifts.push(springValue<number>(0, MOTION_SPRINGS.dockMagnify));
  }
}

export function useDockMagnification(
  entryCount: number,
  position: 'bottom' | 'left' | 'right',
  baseSize: number,
  magnificationEnabled: boolean
) {
  const [viewportSpan, setViewportSpan] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth
  );
  const dockRef = useRef<HTMLElement>(null);
  // Cached resting container bounding rect (updated on mouseEnter / resize / layout change, NEVER per mousemove)
  const cachedDockRectRef = useRef<{ start: number; innerSpan: number } | null>(null);

  const isVertical = position === 'left' || position === 'right';
  const maxScale = magnificationEnabled ? 1.46 : 1.0;

  // Deterministic resting centers in tile order (Launchpad, Spotlight, ...apps, Settings)
  const layoutGeometry = useMemo(() => {
    let cursor = 0;
    const centers: number[] = [];

    // 0: Built-in Launchpad
    centers.push(cursor + baseSize / 2);
    cursor += baseSize + DOCK_GAP;

    // 1: Built-in Spotlight
    centers.push(cursor + baseSize / 2);
    cursor += baseSize;

    // Divider before authorized apps (if any)
    if (entryCount > 0) {
      cursor += DOCK_GAP + DIVIDER_SPAN + DOCK_GAP;
      for (let i = 0; i < entryCount; i += 1) {
        centers.push(cursor + baseSize / 2);
        cursor += baseSize + (i < entryCount - 1 ? DOCK_GAP : 0);
      }
    }

    // Divider before System Settings
    cursor += DOCK_GAP + DIVIDER_SPAN + DOCK_GAP;
    centers.push(cursor + baseSize / 2);
    cursor += baseSize;

    return {
      centers,
      tileCount: centers.length,
      totalSpan: cursor,
      capsuleSpan: cursor + DOCK_PAD * 2,
      settingsIndex: 2 + entryCount,
      dividerBeforeCounts: [2, 2 + entryCount] as const,
    };
  }, [baseSize, entryCount]);

  // Persistent O(n) MotionValue pool (zero React re-renders during pointer sweep)
  const slotPoolRef = useRef<DockSlotPool | null>(null);
  if (!slotPoolRef.current) {
    slotPoolRef.current = {
      scales: [],
      shifts: [],
      dividers: [motionValue(0), motionValue(0)],
    };
  }
  ensureSlotPool(slotPoolRef.current, layoutGeometry.tileCount);
  const slotPool = slotPoolRef.current;

  const capsuleScaleTarget = useMotionValue(1);
  const smoothCapsuleScale = useSpring(capsuleScaleTarget, MOTION_SPRINGS.dockMagnify);

  const resetMagnification = useCallback(() => {
    const pool = slotPoolRef.current;
    if (!pool) return;
    for (let i = 0; i < pool.scales.length; i += 1) {
      pool.scales[i]!.set(1);
      pool.shifts[i]!.set(0);
    }
    pool.dividers[0].set(0);
    pool.dividers[1].set(0);
    capsuleScaleTarget.set(1);
  }, [capsuleScaleTarget]);

  const measureRestingDockRect = useCallback(() => {
    const el = dockRef.current;
    if (!el) {
      cachedDockRectRef.current = null;
      return;
    }
    const rect = el.getBoundingClientRect();
    const start = isVertical ? rect.top : rect.left;
    const span = isVertical ? rect.height : rect.width;
    cachedDockRectRef.current = {
      start,
      innerSpan: Math.max(1, span - DOCK_PAD * 2),
    };
  }, [isVertical]);

  const applyPointerCoordinate = useCallback(
    (clientCoord: number) => {
      if (!magnificationEnabled) return;
      if (!cachedDockRectRef.current) {
        measureRestingDockRect();
      }
      const cached = cachedDockRectRef.current;
      if (!cached) return;

      const rawOffset = clientCoord - cached.start - DOCK_PAD;
      const normalized = Math.max(0, Math.min(1, rawOffset / cached.innerSpan));
      const cursorPos = normalized * layoutGeometry.totalSpan;

      // Single O(n) prefix-sum pass for every tile, divider, and glass capsule
      const frame = computeDockFrameLayout({
        cursorPos,
        centers: layoutGeometry.centers,
        baseSize,
        maxScale,
        effectRadius: EFFECT_RADIUS,
        restingCapsuleSpan: layoutGeometry.capsuleSpan,
        dividerBeforeCounts: layoutGeometry.dividerBeforeCounts,
      });

      const pool = slotPoolRef.current!;
      for (let i = 0; i < frame.scales.length; i += 1) {
        pool.scales[i]!.set(frame.scales[i]!);
        pool.shifts[i]!.set(frame.shifts[i]!);
      }
      pool.dividers[0].set(frame.dividerShifts[0] ?? 0);
      pool.dividers[1].set(frame.dividerShifts[1] ?? 0);
      capsuleScaleTarget.set(frame.capsuleScale);
    },
    [
      magnificationEnabled,
      measureRestingDockRect,
      layoutGeometry,
      baseSize,
      maxScale,
      capsuleScaleTarget,
    ]
  );

  const setDockNavRef = useCallback((el: HTMLElement | null) => {
    dockRef.current = el;
    registerShellAnchor(SHELL_ANCHOR_IDS.dockContainer, el);
  }, []);

  useEffect(() => {
    if (!magnificationEnabled) {
      resetMagnification();
    }
  }, [magnificationEnabled, resetMagnification]);

  // Re-cache Dock resting rect whenever viewport size, icon count, side, icon size or fit scale changes
  useEffect(() => {
    const measure = () => {
      setViewportSpan(isVertical ? window.innerHeight : window.innerWidth);
      cachedDockRectRef.current = null;
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isVertical, layoutGeometry.tileCount, position, baseSize]);

  // Any Dock box change (fit scale, pinned reorder, theme metrics) invalidates the cached rect
  useEffect(() => {
    const el = dockRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      cachedDockRectRef.current = null;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Safe responsive scaling down to 0.52 so even 30+ icons never overflow the viewport
  const fitScale = Math.min(
    1,
    Math.max(0.52, (viewportSpan - 32) / Math.max(1, layoutGeometry.capsuleSpan))
  );

  return {
    isVertical, layoutGeometry, slotPool, smoothCapsuleScale, resetMagnification,
    measureRestingDockRect, applyPointerCoordinate, setDockNavRef, cachedDockRectRef, fitScale,
  };
}
