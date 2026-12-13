import type { WindowBounds } from '@swhi/system-contracts';
import type { ViewportSize } from './anchor-registry';

export interface MissionControlWindowInput {
  id: string;
  bounds: WindowBounds;
}

export interface MissionControlWindowTransform {
  id: string;
  /** Center-origin GPU translate X from window's persisted normal/maximized bounds */
  x: number;
  /** Center-origin GPU translate Y from window's persisted normal/maximized bounds */
  y: number;
  /** Uniform aspect-preserving scale factor */
  scale: number;
  /** Resulting on-screen thumbnail bounding rect in viewport coordinates */
  targetRect: WindowBounds;
}

/**
 * Pure aspect-preserving spatial arrangement engine for live-window Mission Control.
 *
 * Computes independent GPU overview transforms (`x, y, scale`) for every visible mounted
 * window WITHOUT mutating Core's persisted window `bounds`. Picks the grid `(cols, rows)`
 * that maximizes thumbnail visibility while keeping generous spacing and centered rows.
 */
export function computeMissionControlLayout(input: {
  windows: readonly MissionControlWindowInput[];
  viewport: ViewportSize;
  topInset?: number;
  bottomInset?: number;
  sideInset?: number;
  gap?: number;
  maxScale?: number;
}): Record<string, MissionControlWindowTransform> {
  const {
    windows,
    viewport,
    topInset = 88,
    bottomInset = 124,
    sideInset = 44,
    gap = 28,
    maxScale = 0.72,
  } = input;

  const result: Record<string, MissionControlWindowTransform> = {};
  const count = windows.length;
  if (count === 0) return result;

  const stageW = Math.max(320, viewport.width - sideInset * 2);
  const stageH = Math.max(220, viewport.height - topInset - bottomInset);

  // Pick column count that maximizes minimum fitted window area across all candidates
  let bestCols = 1;
  let bestScore = -1;
  const maxCols = Math.min(count, 4);

  for (let cols = 1; cols <= maxCols; cols += 1) {
    const rows = Math.ceil(count / cols);
    const cellW = Math.max(120, (stageW - gap * (cols - 1)) / cols);
    const cellH = Math.max(96, (stageH - gap * (rows - 1)) / rows);

    let minScale = Infinity;
    for (const win of windows) {
      const s = Math.min(
        maxScale,
        cellW / Math.max(1, win.bounds.width),
        cellH / Math.max(1, win.bounds.height)
      );
      if (s < minScale) minScale = s;
    }
    // Slight preference for balanced aspect ratios when scores tie
    const balanceBonus = 1 - Math.abs(cols - rows) * 0.02;
    const score = minScale * balanceBonus;
    if (score > bestScore) {
      bestScore = score;
      bestCols = cols;
    }
  }

  const rows = Math.ceil(count / bestCols);
  const cellW = Math.max(120, (stageW - gap * (bestCols - 1)) / bestCols);
  const cellH = Math.max(96, (stageH - gap * (rows - 1)) / rows);
  const usedGridH = rows * cellH + Math.max(0, rows - 1) * gap;
  const startY = topInset + Math.max(0, (stageH - usedGridH) / 2);

  for (let i = 0; i < count; i += 1) {
    const win = windows[i]!;
    const row = Math.floor(i / bestCols);
    const colInRow = i % bestCols;
    const itemsInThisRow = row === rows - 1 ? count - row * bestCols : bestCols;
    const rowW = itemsInThisRow * cellW + Math.max(0, itemsInThisRow - 1) * gap;
    const rowStartX = sideInset + Math.max(0, (stageW - rowW) / 2);

    const cellX = rowStartX + colInRow * (cellW + gap);
    const cellY = startY + row * (cellH + gap);

    const w = Math.max(1, win.bounds.width);
    const h = Math.max(1, win.bounds.height);
    const scale = Math.max(
      0.16,
      Math.min(maxScale, cellW / w, cellH / h)
    );

    const targetW = w * scale;
    const targetH = h * scale;
    const targetX = cellX + (cellW - targetW) / 2;
    const targetY = cellY + (cellH - targetH) / 2;

    const origCx = win.bounds.x + w / 2;
    const origCy = win.bounds.y + h / 2;
    const targetCx = targetX + targetW / 2;
    const targetCy = targetY + targetH / 2;

    result[win.id] = {
      id: win.id,
      x: Math.round(targetCx - origCx),
      y: Math.round(targetCy - origCy),
      scale: Number(scale.toFixed(4)),
      targetRect: {
        x: Math.round(targetX),
        y: Math.round(targetY),
        width: Math.round(targetW),
        height: Math.round(targetH),
      },
    };
  }

  return result;
}
