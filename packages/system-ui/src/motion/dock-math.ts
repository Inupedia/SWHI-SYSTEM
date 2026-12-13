/**
 * Pure GPU-transform macOS Dock magnification math.
 *
 * Uses deterministic resting centers (immune to feedback-loop jitter) and computes
 * each icon's visual scale and symmetric main-axis displacement so adjacent gaps
 * remain mathematically invariant without mutating CSS width/height per frame.
 */

export interface DockMagnifyParams {
  cursorPos: number;
  centers: readonly number[];
  baseSize: number;
  maxScale: number;
  effectRadius: number;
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

export function computeDockTileTransform(
  params: DockMagnifyParams & { tileIndex: number }
): { scale: number; shift: number; totalDelta: number } {
  const { cursorPos, centers, tileIndex, baseSize, maxScale, effectRadius } = params;
  if (!Number.isFinite(cursorPos) || maxScale <= 1 || tileIndex < 0 || tileIndex >= centers.length) {
    return { scale: 1, shift: 0, totalDelta: 0 };
  }

  let totalDelta = 0;
  let beforeDelta = 0;
  let selfScale = 1;
  let selfDelta = 0;

  for (let i = 0; i < centers.length; i += 1) {
    const s = cosineBellScale(cursorPos, centers[i]!, maxScale, effectRadius);
    const delta = baseSize * (s - 1);
    totalDelta += delta;
    if (i < tileIndex) {
      beforeDelta += delta;
    } else if (i === tileIndex) {
      selfScale = s;
      selfDelta = delta;
    }
  }

  const shift = beforeDelta + selfDelta * 0.5 - totalDelta * 0.5;
  return { scale: selfScale, shift, totalDelta };
}

export function computeDockDividerShift(
  params: DockMagnifyParams & { beforeTileCount: number }
): number {
  const { cursorPos, centers, beforeTileCount, baseSize, maxScale, effectRadius } = params;
  if (!Number.isFinite(cursorPos) || maxScale <= 1) return 0;

  let totalDelta = 0;
  let beforeDelta = 0;
  for (let i = 0; i < centers.length; i += 1) {
    const s = cosineBellScale(cursorPos, centers[i]!, maxScale, effectRadius);
    const delta = baseSize * (s - 1);
    totalDelta += delta;
    if (i < beforeTileCount) beforeDelta += delta;
  }
  return beforeDelta - totalDelta * 0.5;
}

export function computeDockCapsuleScale(
  params: DockMagnifyParams & { restingCapsuleSpan: number }
): number {
  const { cursorPos, centers, baseSize, maxScale, effectRadius, restingCapsuleSpan } = params;
  if (!Number.isFinite(cursorPos) || maxScale <= 1 || restingCapsuleSpan <= 0) {
    return 1;
  }
  let totalDelta = 0;
  for (let i = 0; i < centers.length; i += 1) {
    const s = cosineBellScale(cursorPos, centers[i]!, maxScale, effectRadius);
    totalDelta += baseSize * (s - 1);
  }
  return (restingCapsuleSpan + totalDelta) / restingCapsuleSpan;
}
