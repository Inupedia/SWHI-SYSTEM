import type { DockPosition, MinimizeEffect, WindowBounds } from '@swhi/system-contracts';
import type { AnchorRect } from './anchor-registry';

export type MinimizeEffectStyle = MinimizeEffect;

export const FULL_RECT_CLIP_PATH = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';

export interface MinimizeTransformTarget {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  clipPath: string;
  borderRadius: number;
}

export interface GenieKeyframeSequence {
  clipPaths: string[];
  times: number[];
  opacity: number[];
  opacityTimes: number[];
}

export interface FlipTransformDelta {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function fmtPct(n: number): string {
  return `${Number(n.toFixed(2))}%`;
}

export function resolveCurrentWindowRadiusPx(fallback = 16): number {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.documentElement) {
    return fallback;
  }
  const raw = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--swhi-radius-window')
    .trim();
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Smooth cubic S-curve easing (0 -> 1) used to sample continuous curved Genie funnel walls.
 */
function smoothStep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Build a 14-vertex continuous curved funnel polygon (7 sampled points per wall)
 * for a given pinch progress along the Dock-facing edge.
 *
 * Every stage strictly shares 14 vertices so Motion / WAAPI interpolates smoothly
 * across stages (0% -> 20% -> 65% -> 90% -> 100%) with zero trapezoid popping.
 */
function sampleCurvedFunnelPolygon(
  dockPosition: DockPosition,
  nearPinch: number,
  farPinch: number,
  curveBias: number
): string {
  const steps = 6; // 7 points per side => 14 vertices total
  const pts: string[] = [];

  if (dockPosition === 'bottom') {
    // Left wall top -> bottom (y: 0 -> 100)
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const eased = smoothStep(Math.pow(t, curveBias));
      const inset = farPinch + (nearPinch - farPinch) * eased;
      pts.push(`${fmtPct(inset)} ${fmtPct(t * 100)}`);
    }
    // Right wall bottom -> top (y: 100 -> 0)
    for (let i = steps; i >= 0; i -= 1) {
      const t = i / steps;
      const eased = smoothStep(Math.pow(t, curveBias));
      const inset = farPinch + (nearPinch - farPinch) * eased;
      pts.push(`${fmtPct(100 - inset)} ${fmtPct(t * 100)}`);
    }
  } else if (dockPosition === 'left') {
    // Top wall right -> left (x: 100 -> 0, left edge pinches)
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const eased = smoothStep(Math.pow(t, curveBias));
      const inset = farPinch + (nearPinch - farPinch) * eased;
      pts.push(`${fmtPct((1 - t) * 100)} ${fmtPct(inset)}`);
    }
    // Bottom wall left -> right (x: 0 -> 100)
    for (let i = steps; i >= 0; i -= 1) {
      const t = i / steps;
      const eased = smoothStep(Math.pow(t, curveBias));
      const inset = farPinch + (nearPinch - farPinch) * eased;
      pts.push(`${fmtPct((1 - t) * 100)} ${fmtPct(100 - inset)}`);
    }
  } else {
    // Right Dock: Top wall left -> right (x: 0 -> 100, right edge pinches)
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const eased = smoothStep(Math.pow(t, curveBias));
      const inset = farPinch + (nearPinch - farPinch) * eased;
      pts.push(`${fmtPct(t * 100)} ${fmtPct(inset)}`);
    }
    // Bottom wall right -> left (x: 100 -> 0)
    for (let i = steps; i >= 0; i -= 1) {
      const t = i / steps;
      const eased = smoothStep(Math.pow(t, curveBias));
      const inset = farPinch + (nearPinch - farPinch) * eased;
      pts.push(`${fmtPct(t * 100)} ${fmtPct(100 - inset)}`);
    }
  }

  return `polygon(${pts.join(', ')})`;
}

/**
 * Multi-stage curved Genie clip-path keyframes:
 * - 0%: Full unclipped 14-vertex rectangle
 * - 20%: Dock-facing edge begins curving inward
 * - 65%: Deep S-curve funnel silhouette
 * - 90%: Tight funnel neck heading into the Dock icon
 * - 100%: Final narrow tip at fade-out
 */
export function computeGenieKeyframes(dockPosition: DockPosition): GenieKeyframeSequence {
  return {
    clipPaths: [
      sampleCurvedFunnelPolygon(dockPosition, 0, 0, 1.35),
      sampleCurvedFunnelPolygon(dockPosition, 18, 0, 1.85),
      sampleCurvedFunnelPolygon(dockPosition, 34, 4, 1.4),
      sampleCurvedFunnelPolygon(dockPosition, 42, 16, 1.1),
      sampleCurvedFunnelPolygon(dockPosition, 45, 28, 1.0),
    ],
    times: [0, 0.2, 0.65, 0.9, 1],
    // Window stays fully opaque until it is inside the funnel neck; fade only at the Dock icon
    opacity: [1, 1, 1, 0.55, 0],
    opacityTimes: [0, 0.2, 0.65, 0.9, 1],
  };
}

/**
 * Returns the terminal curved Genie clip-path (or `'none'` for Scale mode).
 * Resting normal windows MUST always use `clipPath: 'none'` so outer shadows are never clipped.
 */
export function computeGenieClipPath(dockPosition: DockPosition, style: MinimizeEffectStyle): string {
  if (style === 'scale') return 'none';
  const seq = computeGenieKeyframes(dockPosition);
  return seq.clipPaths[seq.clipPaths.length - 1]!;
}

/**
 * Compute center-anchored GPU transform taking `windowBounds` directly into
 * `targetAnchor` (the live visible Dock icon center).
 *
 * Default `'scale'` preserves natural window aspect ratio cleanly (uniform scale)
 * with late opacity fade; `'genie'` combines travel toward the Dock icon with
 * multi-stage curved funnel contraction.
 */
export function computeMinimizeTargetTransform(input: {
  windowBounds: WindowBounds;
  targetAnchor: AnchorRect;
  dockPosition: DockPosition;
  style?: MinimizeEffectStyle;
}): MinimizeTransformTarget {
  const { windowBounds, targetAnchor, dockPosition, style = 'scale' } = input;
  const winW = Math.max(1, windowBounds.width);
  const winH = Math.max(1, windowBounds.height);
  const winCx = windowBounds.x + winW / 2;
  const winCy = windowBounds.y + winH / 2;

  const dx = Math.round(targetAnchor.cx - winCx);
  const dy = Math.round(targetAnchor.cy - winCy);

  const ratioX = clamp(targetAnchor.width / winW, 0.06, 0.22);
  const ratioY = clamp(targetAnchor.height / winH, 0.06, 0.22);

  // Scale mode preserves window aspect ratio cleanly (uniform scale) so content never looks squashed
  const uniformScale = clamp(Math.min(ratioX, ratioY), 0.06, 0.2);

  const scaleX =
    style === 'scale'
      ? uniformScale
      : dockPosition === 'bottom'
        ? clamp(ratioX * 0.84, 0.05, 0.2)
        : ratioX;
  const scaleY =
    style === 'scale'
      ? uniformScale
      : dockPosition === 'left' || dockPosition === 'right'
        ? clamp(ratioY * 0.84, 0.05, 0.2)
        : ratioY;

  const baseRadius = resolveCurrentWindowRadiusPx(16);
  return {
    x: dx,
    y: dy,
    scaleX,
    scaleY,
    opacity: 0,
    clipPath: computeGenieClipPath(dockPosition, style),
    borderRadius: Math.round(baseRadius * 1.4),
  };
}

export function getRestoredWindowTransform(): MinimizeTransformTarget {
  return {
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    opacity: 1,
    clipPath: 'none',
    borderRadius: resolveCurrentWindowRadiusPx(16),
  };
}

export const RESTORED_WINDOW_TRANSFORM: MinimizeTransformTarget = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1,
  clipPath: 'none',
  borderRadius: 16,
};

/**
 * Compute the inverse center-origin FLIP transform from `prevBounds` to `nextBounds`.
 * Optionally accepts an in-flight `activeFlip` delta so interrupting a running FLIP
 * transition continues smoothly from the current visual frame with zero jump.
 */
export function computeFlipTransform(
  prevBounds: WindowBounds,
  nextBounds: WindowBounds,
  activeFlip?: Partial<FlipTransformDelta>
): FlipTransformDelta {
  const curX = activeFlip?.x ?? 0;
  const curY = activeFlip?.y ?? 0;
  const curScaleX = activeFlip?.scaleX ?? 1;
  const curScaleY = activeFlip?.scaleY ?? 1;

  // Visual center & size at the instant of interruption
  const visualCx = prevBounds.x + prevBounds.width / 2 + curX;
  const visualCy = prevBounds.y + prevBounds.height / 2 + curY;
  const visualW = Math.max(1, prevBounds.width * curScaleX);
  const visualH = Math.max(1, prevBounds.height * curScaleY);

  const nextW = Math.max(1, nextBounds.width);
  const nextH = Math.max(1, nextBounds.height);
  const nextCx = nextBounds.x + nextW / 2;
  const nextCy = nextBounds.y + nextH / 2;

  return {
    x: visualCx - nextCx,
    y: visualCy - nextCy,
    scaleX: clamp(visualW / nextW, 0.2, 4),
    scaleY: clamp(visualH / nextH, 0.2, 4),
  };
}
