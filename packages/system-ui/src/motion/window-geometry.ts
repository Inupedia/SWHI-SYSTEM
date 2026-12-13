import type { DockPosition, WindowBounds } from '@swhi/system-contracts';
import type { AnchorRect } from './anchor-registry';

export type MinimizeEffectStyle = 'genie' | 'scale';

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

export interface FlipTransformDelta {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Directional 4-vertex polygon funnel for iframe-safe GPU Genie contraction.
 * Vertex count strictly matches FULL_RECT_CLIP_PATH (4 vertices) so Motion
 * interpolates every corner smoothly and reversibly with zero DOM cloning.
 */
export function computeGenieClipPath(dockPosition: DockPosition, style: MinimizeEffectStyle): string {
  if (style === 'scale') return FULL_RECT_CLIP_PATH;
  switch (dockPosition) {
    case 'left':
      return 'polygon(0% 34%, 100% 8%, 100% 92%, 0% 66%)';
    case 'right':
      return 'polygon(0% 8%, 100% 34%, 100% 66%, 0% 92%)';
    case 'bottom':
    default:
      return 'polygon(8% 0%, 92% 0%, 66% 100%, 34% 100%)';
  }
}

/**
 * Compute center-anchored GPU transform taking `windowBounds` directly into
 * `targetAnchor` (the live Dock icon rect). Because the window section uses
 * `transformOrigin: '50% 50%'`, translating by `(target.cx - winCx, target.cy - winCy)`
 * and scaling to `(scaleX, scaleY)` lands the minimized silhouette directly on
 * the target Dock icon for bottom, left, and right Dock positions.
 */
export function computeMinimizeTargetTransform(input: {
  windowBounds: WindowBounds;
  targetAnchor: AnchorRect;
  dockPosition: DockPosition;
  style?: MinimizeEffectStyle;
}): MinimizeTransformTarget {
  const { windowBounds, targetAnchor, dockPosition, style = 'genie' } = input;
  const winW = Math.max(1, windowBounds.width);
  const winH = Math.max(1, windowBounds.height);
  const winCx = windowBounds.x + winW / 2;
  const winCy = windowBounds.y + winH / 2;

  const dx = Math.round(targetAnchor.cx - winCx);
  const dy = Math.round(targetAnchor.cy - winCy);

  // Genie elongates slightly along the travel axis while pinching toward the Dock icon
  const baseScaleX = clamp(targetAnchor.width / winW, 0.06, 0.24);
  const baseScaleY = clamp(targetAnchor.height / winH, 0.06, 0.24);

  const scaleX =
    style === 'genie' && dockPosition === 'bottom'
      ? clamp(baseScaleX * 0.78, 0.05, 0.2)
      : baseScaleX;
  const scaleY =
    style === 'genie' && (dockPosition === 'left' || dockPosition === 'right')
      ? clamp(baseScaleY * 0.78, 0.05, 0.2)
      : baseScaleY;

  return {
    x: dx,
    y: dy,
    scaleX,
    scaleY,
    opacity: 0,
    clipPath: computeGenieClipPath(dockPosition, style),
    borderRadius: 28,
  };
}

export const RESTORED_WINDOW_TRANSFORM: MinimizeTransformTarget = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1,
  clipPath: FULL_RECT_CLIP_PATH,
  borderRadius: 16,
};

/**
 * Compute the inverse center-origin FLIP transform from `prevBounds` to `nextBounds`.
 * Apply immediately after committing `nextBounds` (in `useLayoutEffect`), then
 * animate smoothly to `{ x: 0, y: 0, scaleX: 1, scaleY: 1 }` on GPU.
 */
export function computeFlipTransform(
  prevBounds: WindowBounds,
  nextBounds: WindowBounds
): FlipTransformDelta {
  const nextW = Math.max(1, nextBounds.width);
  const nextH = Math.max(1, nextBounds.height);
  const prevCx = prevBounds.x + prevBounds.width / 2;
  const prevCy = prevBounds.y + prevBounds.height / 2;
  const nextCx = nextBounds.x + nextW / 2;
  const nextCy = nextBounds.y + nextH / 2;

  return {
    x: prevCx - nextCx,
    y: prevCy - nextCy,
    scaleX: clamp(prevBounds.width / nextW, 0.2, 4),
    scaleY: clamp(prevBounds.height / nextH, 0.2, 4),
  };
}
