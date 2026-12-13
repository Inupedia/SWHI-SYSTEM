/**
 * Centralized O(n) prefix-sum GPU-transform macOS Dock magnification math (UX 2.1).
 *
 * Replaces O(n²) per-tile scanning with a single linear pass that produces every
 * tile's scale, symmetric main-axis displacement, divider offsets, and capsule
 * expansion scale while keeping adjacent icon gaps mathematically invariant.
 */

export interface DockMagnifyParams {
  cursorPos: number;
  centers: readonly number[];
  baseSize: number;
  maxScale: number;
  effectRadius: number;
}

export interface DockFrameLayoutResult {
  scales: number[];
  shifts: number[];
  dividerShifts: number[];
  capsuleScale: number;
  totalDelta: number;
}

export function cosineBellScale(
  cursorPos: number,
  center: number,
  maxScale: number,
  effectRadius: number
): number {
  if (!Number.isFinite(cursorPos) || maxScale <= 1 || effectRadius <= 0) {
    return 1;
  }
  const dist = Math.abs(cursorPos - center);
  if (dist >= effectRadius) return 1;
  const factor = (1 + Math.cos((dist / effectRadius) * Math.PI)) / 2;
  return 1 + factor * (maxScale - 1);
}

/**
 * Single O(n) prefix-sum pass computing all tile scales, neighbor shifts,
 * divider shifts, and glass capsule scale for one pointer position.
 */
export function computeDockFrameLayout(
  params: DockMagnifyParams & {
    restingCapsuleSpan: number;
    dividerBeforeCounts?: readonly number[];
  }
): DockFrameLayoutResult {
  const {
    cursorPos,
    centers,
    baseSize,
    maxScale,
    effectRadius,
    restingCapsuleSpan,
    dividerBeforeCounts = [],
  } = params;
  const count = centers.length;
  const scales = new Array<number>(count);
  const shifts = new Array<number>(count);
  const dividerShifts = new Array<number>(dividerBeforeCounts.length);

  if (!Number.isFinite(cursorPos) || maxScale <= 1 || count === 0) {
    scales.fill(1);
    shifts.fill(0);
    dividerShifts.fill(0);
    return { scales, shifts, dividerShifts, capsuleScale: 1, totalDelta: 0 };
  }

  // Prefix sums: prefix[i] = sum of deltas for indices [0 .. i-1]
  const prefix = new Float64Array(count + 1);
  const deltas = new Float64Array(count);

  for (let i = 0; i < count; i += 1) {
    const s = cosineBellScale(cursorPos, centers[i]!, maxScale, effectRadius);
    const d = baseSize * (s - 1);
    scales[i] = s;
    deltas[i] = d;
    prefix[i + 1] = prefix[i]! + d;
  }

  const totalDelta = prefix[count]!;
  const halfTotal = totalDelta * 0.5;

  for (let i = 0; i < count; i += 1) {
    shifts[i] = prefix[i]! + deltas[i]! * 0.5 - halfTotal;
  }

  for (let d = 0; d < dividerBeforeCounts.length; d += 1) {
    const idx = Math.max(0, Math.min(count, dividerBeforeCounts[d]!));
    dividerShifts[d] = prefix[idx]! - halfTotal;
  }

  const capsuleScale =
    restingCapsuleSpan > 0 ? (restingCapsuleSpan + totalDelta) / restingCapsuleSpan : 1;

  return { scales, shifts, dividerShifts, capsuleScale, totalDelta };
}

/* Convenience wrappers retained for direct unit tests and external callers */
export function computeDockTileTransform(
  params: DockMagnifyParams & { tileIndex: number }
): { scale: number; shift: number; totalDelta: number } {
  const frame = computeDockFrameLayout({
    ...params,
    restingCapsuleSpan: 0,
  });
  const i = params.tileIndex;
  if (i < 0 || i >= frame.scales.length) {
    return { scale: 1, shift: 0, totalDelta: 0 };
  }
  return {
    scale: frame.scales[i]!,
    shift: frame.shifts[i]!,
    totalDelta: frame.totalDelta,
  };
}

export function computeDockDividerShift(
  params: DockMagnifyParams & { beforeTileCount: number }
): number {
  const frame = computeDockFrameLayout({
    ...params,
    restingCapsuleSpan: 0,
    dividerBeforeCounts: [params.beforeTileCount],
  });
  return frame.dividerShifts[0] ?? 0;
}

export function computeDockCapsuleScale(
  params: DockMagnifyParams & { restingCapsuleSpan: number }
): number {
  return computeDockFrameLayout(params).capsuleScale;
}
