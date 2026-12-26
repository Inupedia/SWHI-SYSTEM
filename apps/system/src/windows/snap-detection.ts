import type { WindowBounds, WindowSnapZone, WorkArea } from '@swhi/system-contracts';
import { canSnapToZone, computeSnapZoneBounds, getMaximizedBounds } from '@swhi/system-core';

export type EdgeSnapTarget = WindowSnapZone | 'maximize';

export const EDGE_SNAP_THRESHOLD_PX = 16;
export const TOP_MAXIMIZE_THRESHOLD_PX = 12;
export const CORNER_SNAP_SPAN_PX = 72;

export interface DetectEdgeSnapOptions {
  clientX: number;
  clientY: number;
  workArea: WorkArea;
  resizable: boolean;
  maximizable: boolean;
}

/**
 * Pure pointer-based edge/corner snap target detection within `workArea`.
 * Evaluates cursor position (not window outer rect) so ordinary window repositioning
 * near screen edges never false-triggers split-screen snapping.
 */
export function detectEdgeSnapTarget({
  clientX,
  clientY,
  workArea,
  resizable,
  maximizable,
}: DetectEdgeSnapOptions): EdgeSnapTarget | null {
  const rightLimit = workArea.x + workArea.width;
  const bottomLimit = workArea.y + workArea.height;

  const inLeftEdge = clientX <= workArea.x + EDGE_SNAP_THRESHOLD_PX;
  const inRightEdge = clientX >= rightLimit - EDGE_SNAP_THRESHOLD_PX;
  const inTopEdge = clientY <= workArea.y + TOP_MAXIMIZE_THRESHOLD_PX;
  const inBottomEdge = clientY >= bottomLimit - EDGE_SNAP_THRESHOLD_PX;

  if (!inLeftEdge && !inRightEdge && !inTopEdge && !inBottomEdge) {
    return null;
  }

  const inLeftSpan = clientX <= workArea.x + CORNER_SNAP_SPAN_PX;
  const inRightSpan = clientX >= rightLimit - CORNER_SNAP_SPAN_PX;
  const inTopSpan = clientY <= workArea.y + CORNER_SNAP_SPAN_PX;
  const inBottomSpan = clientY >= bottomLimit - CORNER_SNAP_SPAN_PX;

  if ((inLeftEdge && inTopSpan) || (inTopEdge && inLeftSpan)) {
    if (resizable && canSnapToZone('top-left', workArea)) return 'top-left';
    if (inLeftEdge && resizable && canSnapToZone('left', workArea)) return 'left';
    if (inTopEdge && maximizable) return 'maximize';
    return null;
  }

  if ((inRightEdge && inTopSpan) || (inTopEdge && inRightSpan)) {
    if (resizable && canSnapToZone('top-right', workArea)) return 'top-right';
    if (inRightEdge && resizable && canSnapToZone('right', workArea)) return 'right';
    if (inTopEdge && maximizable) return 'maximize';
    return null;
  }

  if ((inLeftEdge && inBottomSpan) || (inBottomEdge && inLeftSpan)) {
    if (resizable && canSnapToZone('bottom-left', workArea)) return 'bottom-left';
    if (inLeftEdge && resizable && canSnapToZone('left', workArea)) return 'left';
    return null;
  }

  if ((inRightEdge && inBottomSpan) || (inBottomEdge && inRightSpan)) {
    if (resizable && canSnapToZone('bottom-right', workArea)) return 'bottom-right';
    if (inRightEdge && resizable && canSnapToZone('right', workArea)) return 'right';
    return null;
  }

  if (inLeftEdge) {
    return resizable && canSnapToZone('left', workArea) ? 'left' : null;
  }
  if (inRightEdge) {
    return resizable && canSnapToZone('right', workArea) ? 'right' : null;
  }
  if (inTopEdge) {
    return maximizable ? 'maximize' : null;
  }
  return null;
}

const MAXIMIZED_VISUAL_INSET_PX = 6;

export function resolveEdgeSnapPreviewBounds(
  target: EdgeSnapTarget,
  workArea: WorkArea
): WindowBounds {
  if (target === 'maximize') {
    const full = getMaximizedBounds(workArea);
    return {
      x: full.x + MAXIMIZED_VISUAL_INSET_PX,
      y: full.y + MAXIMIZED_VISUAL_INSET_PX,
      width: Math.max(120, full.width - MAXIMIZED_VISUAL_INSET_PX * 2),
      height: Math.max(120, full.height - MAXIMIZED_VISUAL_INSET_PX * 2),
    };
  }
  return computeSnapZoneBounds(target, workArea);
}
