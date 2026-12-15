import type { WidgetLayoutItem } from '@swhi/system-contracts';

export const MAX_UNITS_PER_COL = 6;
export const DEFAULT_COL_WIDTH = 344;
export const DEFAULT_GRID_GAP = 14;
export const DEFAULT_COL_GAP = 16;
export const DEFAULT_ROW_HEIGHT = 160;
export const HYSTERESIS_RATIO = 0.2;

export interface WidgetColumnBucket {
  items: WidgetLayoutItem[];
  units: number;
  lastRowUsed: 0 | 1;
}

export interface BoardGridMetrics {
  originX: number;
  originY: number;
  colWidth: number;
  colGap: number;
  cellGap: number;
  rowHeight: number;
}

export interface LogicalWidgetSlot {
  instanceId: string;
  index: number;
  colIndex: number;
  rowIndex: number;
  colSpan: 1 | 2;
  colStart: 0 | 1;
  left: number;
  top: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export function computeColumnLayout(list: WidgetLayoutItem[]): WidgetColumnBucket[] {
  const cols: WidgetColumnBucket[] = [{ items: [], units: 0, lastRowUsed: 0 }];

  for (const item of list) {
    const units = item.size === 'sm' ? 1 : 2;
    let current = cols[cols.length - 1]!;

    // If a full-width (md/lg) widget arrives while current row has 1 sm widget, pad row to keep grid alignment accurate
    const effectiveAdd = units === 2 && current.lastRowUsed === 1 ? 3 : units;
    if (current.units > 0 && current.units + effectiveAdd > MAX_UNITS_PER_COL) {
      current = { items: [], units: 0, lastRowUsed: 0 };
      cols.push(current);
    }

    if (units === 1) {
      current.items.push(item);
      current.units += 1;
      current.lastRowUsed = current.lastRowUsed === 0 ? 1 : 0;
    } else {
      current.items.push(item);
      current.units += current.lastRowUsed === 1 ? 3 : 2;
      current.lastRowUsed = 0;
    }
  }

  return cols;
}

/**
 * Computes deterministic static logical slot rectangles and centers for a widget list.
 * Because coordinates derive from initial board metrics rather than mid-animation DOM rects,
 * drag hit-testing remains completely immune to FLIP reflow distortion.
 */
export function computeLogicalSlots(
  list: WidgetLayoutItem[],
  metrics: BoardGridMetrics
): LogicalWidgetSlot[] {
  const slots: LogicalWidgetSlot[] = [];
  const halfWidth = (metrics.colWidth - metrics.cellGap) / 2;

  let colIndex = 0;
  let units = 0;
  let lastRowUsed: 0 | 1 = 0;

  for (let index = 0; index < list.length; index += 1) {
    const item = list[index]!;
    const itemUnits = item.size === 'sm' ? 1 : 2;
    const effectiveAdd = itemUnits === 2 && lastRowUsed === 1 ? 3 : itemUnits;

    if (units > 0 && units + effectiveAdd > MAX_UNITS_PER_COL) {
      colIndex += 1;
      units = 0;
      lastRowUsed = 0;
    }

    let rowIndex: number;
    let colStart: 0 | 1;
    let colSpan: 1 | 2;

    if (itemUnits === 1) {
      rowIndex = Math.floor(units / 2);
      colStart = lastRowUsed;
      colSpan = 1;
      units += 1;
      lastRowUsed = lastRowUsed === 0 ? 1 : 0;
    } else {
      const startUnit = lastRowUsed === 1 ? units + 1 : units;
      rowIndex = Math.floor(startUnit / 2);
      colStart = 0;
      colSpan = 2;
      units = startUnit + 2;
      lastRowUsed = 0;
    }

    const colLeft = metrics.originX + colIndex * (metrics.colWidth + metrics.colGap);
    const left = colLeft + (colStart === 1 ? halfWidth + metrics.cellGap : 0);
    const width = colSpan === 2 ? metrics.colWidth : halfWidth;
    const top = metrics.originY + rowIndex * (metrics.rowHeight + metrics.cellGap);
    const height = metrics.rowHeight;

    slots.push({
      instanceId: item.instanceId,
      index,
      colIndex,
      rowIndex,
      colSpan,
      colStart,
      left,
      top,
      width,
      height,
      cx: left + width / 2,
      cy: top + height / 2,
    });
  }

  return slots;
}

/**
 * Evaluates post-swap logical slot centers with a ~20% hysteresis dead-zone.
 * Requiring `candidateDist < currentDist * (1 - hysteresisRatio)` guarantees
 * mixed 1×1 and 2×1 widgets can never oscillate back and forth at boundaries.
 */
export function findHysteresisReorderIndex(params: {
  list: WidgetLayoutItem[];
  draggedInstanceId: string;
  pointX: number;
  pointY: number;
  metrics: BoardGridMetrics;
  hysteresisRatio?: number;
}): number | null {
  const {
    list,
    draggedInstanceId,
    pointX,
    pointY,
    metrics,
    hysteresisRatio = HYSTERESIS_RATIO,
  } = params;

  const currentIdx = list.findIndex((item) => item.instanceId === draggedInstanceId);
  if (currentIdx < 0 || list.length < 2) return null;

  const currentSlots = computeLogicalSlots(list, metrics);
  const currentSlot = currentSlots[currentIdx];
  if (!currentSlot) return null;

  // Keep pointer within a generous envelope around the board so far off-board drags don't jump
  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;
  for (const slot of currentSlots) {
    if (slot.left < minLeft) minLeft = slot.left;
    if (slot.top < minTop) minTop = slot.top;
    if (slot.left + slot.width > maxRight) maxRight = slot.left + slot.width;
    if (slot.top + slot.height > maxBottom) maxBottom = slot.top + slot.height;
  }
  const pad = Math.max(metrics.colWidth * 0.5, 140);
  if (
    pointX < minLeft - pad ||
    pointX > maxRight + pad ||
    pointY < minTop - pad ||
    pointY > maxBottom + pad
  ) {
    return null;
  }

  const currentDist = Math.hypot(pointX - currentSlot.cx, pointY - currentSlot.cy);
  const draggedItem = list[currentIdx]!;

  let bestIdx: number | null = null;
  let bestDist = Infinity;

  for (let targetIdx = 0; targetIdx < list.length; targetIdx += 1) {
    if (targetIdx === currentIdx) continue;
    const candidateList = [...list];
    candidateList.splice(currentIdx, 1);
    candidateList.splice(targetIdx, 0, draggedItem);

    const candidateSlots = computeLogicalSlots(candidateList, metrics);
    const movedSlot = candidateSlots[targetIdx];
    if (!movedSlot) continue;

    const dist = Math.hypot(pointX - movedSlot.cx, pointY - movedSlot.cy);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = targetIdx;
    }
  }

  if (bestIdx === null) return null;
  if (bestDist < currentDist * (1 - hysteresisRatio)) {
    return bestIdx;
  }
  return null;
}

/**
 * Computes the live insertion index when dragging a new widget from the Gallery Drawer
 * onto the desktop board, applying the same ~20% hysteresis dead-zone once active.
 */
export function findDrawerInsertIndex(params: {
  existingItems: WidgetLayoutItem[];
  previewItem: WidgetLayoutItem;
  currentInsertIndex: number | null;
  pointX: number;
  pointY: number;
  metrics: BoardGridMetrics;
  hysteresisRatio?: number;
}): number {
  const {
    existingItems,
    previewItem,
    currentInsertIndex,
    pointX,
    pointY,
    metrics,
    hysteresisRatio = HYSTERESIS_RATIO,
  } = params;

  if (existingItems.length === 0) return 0;

  let bestIdx = existingItems.length;
  let bestDist = Infinity;
  let currentDist = Infinity;

  for (let idx = 0; idx <= existingItems.length; idx += 1) {
    const candidateList = [
      ...existingItems.slice(0, idx),
      previewItem,
      ...existingItems.slice(idx),
    ];
    const slots = computeLogicalSlots(candidateList, metrics);
    const placedSlot = slots[idx];
    if (!placedSlot) continue;

    const dist = Math.hypot(pointX - placedSlot.cx, pointY - placedSlot.cy);
    if (idx === currentInsertIndex) {
      currentDist = dist;
    }
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = idx;
    }
  }

  if (currentInsertIndex === null || currentInsertIndex < 0 || currentInsertIndex > existingItems.length) {
    return bestIdx;
  }
  if (bestIdx !== currentInsertIndex && bestDist < currentDist * (1 - hysteresisRatio)) {
    return bestIdx;
  }
  return currentInsertIndex;
}
