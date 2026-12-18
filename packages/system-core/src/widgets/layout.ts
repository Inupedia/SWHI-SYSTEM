import {
  WIDGET_GRID_CELL_SIZE,
  WIDGET_GRID_GAP,
  WIDGET_SIZE_SPANS,
  getWidgetPixelSize,
  type WidgetGridPosition,
  type WidgetLayoutItem,
  type WidgetSize,
} from '@swhi/system-contracts';

export const DEFAULT_WIDGET_GRID_COLUMNS = 4;
export const DEFAULT_WIDGET_GRID_MAX_ROWS = 4;
export const DEFAULT_WIDGET_DRAG_HYSTERESIS = 0.08;
const MAX_GRID_Y = 64;

export interface WidgetBoardGridConfig {
  readonly cellSize: number;
  readonly gap: number;
  readonly columns: number;
  readonly preferredMaxRows?: number;
}

export interface WidgetGridRect {
  readonly x: number;
  readonly y: number;
  readonly columns: 1 | 2;
  readonly rows: 1 | 2;
}

export interface PlacedWidgetLayout extends WidgetGridRect {
  readonly item: WidgetLayoutItem;
  readonly size: WidgetSize;
  readonly position: WidgetGridPosition;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
}

export interface WidgetBoardPixelBounds {
  readonly width: number;
  readonly height: number;
  readonly columns: number;
  readonly rows: number;
}

export function computeGridColumns(
  availableWidth: number,
  cellSize = WIDGET_GRID_CELL_SIZE,
  gap = WIDGET_GRID_GAP,
  minColumns = 2,
  maxColumns = 12
): number {
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) {
    return Math.max(minColumns, DEFAULT_WIDGET_GRID_COLUMNS);
  }
  const raw = Math.floor((availableWidth + gap) / (cellSize + gap));
  return Math.max(minColumns, Math.min(maxColumns, raw));
}

export function computeGridPreferredRows(
  availableHeight: number,
  cellSize = WIDGET_GRID_CELL_SIZE,
  gap = WIDGET_GRID_GAP,
  minRows = 2,
  maxRows = 10
): number {
  if (!Number.isFinite(availableHeight) || availableHeight <= 0) {
    return Math.max(minRows, DEFAULT_WIDGET_GRID_MAX_ROWS);
  }
  const raw = Math.floor((availableHeight + gap) / (cellSize + gap));
  return Math.max(minRows, Math.min(maxRows, raw));
}

export function createWidgetGridConfig(
  overrides?: Partial<WidgetBoardGridConfig>
): WidgetBoardGridConfig {
  return {
    cellSize: overrides?.cellSize ?? WIDGET_GRID_CELL_SIZE,
    gap: overrides?.gap ?? WIDGET_GRID_GAP,
    columns: Math.max(2, overrides?.columns ?? DEFAULT_WIDGET_GRID_COLUMNS),
    preferredMaxRows: overrides?.preferredMaxRows ?? DEFAULT_WIDGET_GRID_MAX_ROWS,
  };
}

export function widgetGridRectsOverlap(a: WidgetGridRect, b: WidgetGridRect): boolean {
  return (
    a.x < b.x + b.columns &&
    a.x + a.columns > b.x &&
    a.y < b.y + b.rows &&
    a.y + a.rows > b.y
  );
}

export function isWidgetRectInBounds(rect: WidgetGridRect, columns: number): boolean {
  return rect.x >= 0 && rect.y >= 0 && rect.x + rect.columns <= columns && rect.y + rect.rows <= MAX_GRID_Y;
}

export function hasWidgetCollision(
  candidate: WidgetGridRect,
  occupied: readonly WidgetGridRect[]
): boolean {
  for (const rect of occupied) {
    if (widgetGridRectsOverlap(candidate, rect)) {
      return true;
    }
  }
  return false;
}

export function clampGridPositionForSize(
  position: WidgetGridPosition,
  size: WidgetSize,
  columns: number,
  maxY = MAX_GRID_Y
): WidgetGridPosition {
  const span = WIDGET_SIZE_SPANS[size];
  const maxX = Math.max(0, columns - span.columns);
  const clampedYMax = Math.max(0, maxY - span.rows);
  return {
    x: Math.max(0, Math.min(maxX, Math.round(position.x))),
    y: Math.max(0, Math.min(clampedYMax, Math.round(position.y))),
  };
}

export function gridPositionToPixelRect(
  position: WidgetGridPosition,
  size: WidgetSize,
  config: Pick<WidgetBoardGridConfig, 'cellSize' | 'gap'> = {
    cellSize: WIDGET_GRID_CELL_SIZE,
    gap: WIDGET_GRID_GAP,
  }
): {
  x: number;
  y: number;
  columns: 1 | 2;
  rows: 1 | 2;
  left: number;
  top: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
} {
  const dims = getWidgetPixelSize(size, config.cellSize, config.gap);
  const step = config.cellSize + config.gap;
  const left = position.x * step;
  const top = position.y * step;
  return {
    x: position.x,
    y: position.y,
    columns: dims.columns,
    rows: dims.rows,
    left,
    top,
    width: dims.width,
    height: dims.height,
    cx: left + dims.width / 2,
    cy: top + dims.height / 2,
  };
}

function buildPlacedWidget(
  item: WidgetLayoutItem,
  size: WidgetSize,
  position: WidgetGridPosition,
  config: WidgetBoardGridConfig
): PlacedWidgetLayout {
  const px = gridPositionToPixelRect(position, size, config);
  return {
    item: {
      ...item,
      size,
      position,
    },
    size,
    position,
    x: px.x,
    y: px.y,
    columns: px.columns,
    rows: px.rows,
    left: px.left,
    top: px.top,
    width: px.width,
    height: px.height,
    cx: px.cx,
    cy: px.cy,
  };
}

/**
 * Finds the first available slot for auto-adding or migrating legacy widgets.
 * Packs naturally in 2-column vertical desktop bands within `preferredMaxRows`
 * (matching macOS left-aligned widget columns) before spilling into lower rows.
 */
export function findFirstAvailablePosition(
  size: WidgetSize,
  occupied: readonly WidgetGridRect[],
  columns: number,
  preferredMaxRows = DEFAULT_WIDGET_GRID_MAX_ROWS
): WidgetGridPosition {
  const span = WIDGET_SIZE_SPANS[size];
  const maxX = Math.max(0, columns - span.columns);
  const bandHeight = Math.max(span.rows, preferredMaxRows);

  // Pass 1: 2-column desktop bands within visible viewport height
  for (let bandStart = 0; bandStart <= maxX; bandStart += 2) {
    const bandEnd = Math.min(maxX, bandStart + 1);
    for (let y = 0; y <= bandHeight - span.rows; y += 1) {
      for (let x = bandStart; x <= bandEnd; x += 1) {
        const candidate: WidgetGridRect = { x, y, columns: span.columns, rows: span.rows };
        if (isWidgetRectInBounds(candidate, columns) && !hasWidgetCollision(candidate, occupied)) {
          return { x, y };
        }
      }
    }
  }

  // Pass 2: Any free cell within visible viewport height (handles odd-column spans)
  for (let y = 0; y <= bandHeight - span.rows; y += 1) {
    for (let x = 0; x <= maxX; x += 1) {
      const candidate: WidgetGridRect = { x, y, columns: span.columns, rows: span.rows };
      if (isWidgetRectInBounds(candidate, columns) && !hasWidgetCollision(candidate, occupied)) {
        return { x, y };
      }
    }
  }

  // Pass 3: Expand vertically below preferredMaxRows
  for (let y = bandHeight - span.rows + 1; y <= MAX_GRID_Y - span.rows; y += 1) {
    for (let x = 0; x <= maxX; x += 1) {
      const candidate: WidgetGridRect = { x, y, columns: span.columns, rows: span.rows };
      if (isWidgetRectInBounds(candidate, columns) && !hasWidgetCollision(candidate, occupied)) {
        return { x, y };
      }
    }
  }

  return { x: 0, y: 0 };
}

/**
 * Finds the collision-free grid coordinate closest to `target` without moving any occupied rects.
 */
export function findNearestAvailablePosition(
  size: WidgetSize,
  target: WidgetGridPosition,
  occupied: readonly WidgetGridRect[],
  columns: number,
  preferredMaxRows = DEFAULT_WIDGET_GRID_MAX_ROWS
): WidgetGridPosition {
  const span = WIDGET_SIZE_SPANS[size];
  const clamped = clampGridPositionForSize(target, size, columns);
  const direct: WidgetGridRect = {
    x: clamped.x,
    y: clamped.y,
    columns: span.columns,
    rows: span.rows,
  };
  if (isWidgetRectInBounds(direct, columns) && !hasWidgetCollision(direct, occupied)) {
    return clamped;
  }

  const maxX = Math.max(0, columns - span.columns);
  const highestOccupiedBottom = occupied.reduce(
    (max, rect) => Math.max(max, rect.y + rect.rows),
    0
  );
  const searchMaxY = Math.min(
    MAX_GRID_Y - span.rows,
    Math.max(preferredMaxRows, highestOccupiedBottom + 2, clamped.y + 4)
  );

  let best: WidgetGridPosition | null = null;
  let bestScore = Infinity;

  for (let y = 0; y <= searchMaxY; y += 1) {
    for (let x = 0; x <= maxX; x += 1) {
      const candidate: WidgetGridRect = { x, y, columns: span.columns, rows: span.rows };
      if (!isWidgetRectInBounds(candidate, columns) || hasWidgetCollision(candidate, occupied)) {
        continue;
      }
      const dx = x - clamped.x;
      const dy = y - clamped.y;
      const distSq = dx * dx + dy * dy;
      // Gently prefer keeping displaced widgets inside the visible viewport height
      const overflowPenalty = y + span.rows > preferredMaxRows ? 0.4 : 0;
      const score = distSq + overflowPenalty + y * 0.001 + x * 0.0001;
      if (score < bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }

  return best ?? findFirstAvailablePosition(size, occupied, columns, preferredMaxRows);
}

export interface NormalizeWidgetLayoutOptions {
  readonly grid: WidgetBoardGridConfig;
  readonly resolveSize?: (item: WidgetLayoutItem) => WidgetSize;
}

/**
 * Normalizes a persisted widget list into a collision-free 2D grid layout:
 * - Preserves explicit valid `position: { x, y }` coordinates (allowing intentional blank space)
 * - Seamlessly migrates legacy `order`-only items lacking `position`
 * - Gracefully reflows out-of-bounds items when the viewport narrows
 * - Validates/clamps item sizes through `resolveSize`
 */
export function normalizeWidgetLayout(
  items: readonly WidgetLayoutItem[],
  options: NormalizeWidgetLayoutOptions
): PlacedWidgetLayout[] {
  const { grid, resolveSize } = options;
  const preferredMaxRows = grid.preferredMaxRows ?? DEFAULT_WIDGET_GRID_MAX_ROWS;

  const sortedByOrder = [...items].sort((a, b) => a.order - b.order);
  const positioned = sortedByOrder.filter((item) => item.position !== undefined);
  const legacy = sortedByOrder.filter((item) => item.position === undefined);

  const placed: PlacedWidgetLayout[] = [];

  for (const item of positioned) {
    const size = resolveSize ? resolveSize(item) : item.size;
    const span = WIDGET_SIZE_SPANS[size];
    const requested = item.position!;
    const rect: WidgetGridRect = {
      x: requested.x,
      y: requested.y,
      columns: span.columns,
      rows: span.rows,
    };

    const finalPos =
      isWidgetRectInBounds(rect, grid.columns) && !hasWidgetCollision(rect, placed)
        ? requested
        : findNearestAvailablePosition(size, requested, placed, grid.columns, preferredMaxRows);

    placed.push(buildPlacedWidget(item, size, finalPos, grid));
  }

  for (const item of legacy) {
    const size = resolveSize ? resolveSize(item) : item.size;
    const pos = findFirstAvailablePosition(size, placed, grid.columns, preferredMaxRows);
    placed.push(buildPlacedWidget(item, size, pos, grid));
  }

  return sortPlacedWidgetsByReadingOrder(placed);
}

/**
 * Deterministic visual reading order (top-to-bottom, left-to-right) used to derive `order`
 * for keyboard navigation, settings list, and legacy readers.
 */
export function sortPlacedWidgetsByReadingOrder(
  placed: readonly PlacedWidgetLayout[]
): PlacedWidgetLayout[] {
  return [...placed].sort((a, b) => {
    if (a.y !== b.y) return a.y - b.y;
    if (a.x !== b.x) return a.x - b.x;
    return a.item.order - b.item.order;
  });
}

/**
 * Converts a placed 2D layout back to canonical `WidgetLayoutItem[]` with persisted `position`
 * and normalized sequential `order`.
 */
export function toPersistedWidgetItems(placed: readonly PlacedWidgetLayout[]): WidgetLayoutItem[] {
  return sortPlacedWidgetsByReadingOrder(placed).map((slot, index) => ({
    ...slot.item,
    size: slot.size,
    position: { x: slot.x, y: slot.y },
    order: index,
  }));
}

/**
 * Places or moves a widget to `targetPosition` on the 2D grid with minimal displacement:
 * - If `targetPosition` is empty, ZERO other widgets move (blank space is respected).
 * - If `targetPosition` overlaps existing widgets, ONLY those colliding widgets are shifted
 *   to their nearest non-overlapping positions while untouched widgets stay pinned in place.
 */
export function resolveWidgetPlacement(params: {
  placed: readonly PlacedWidgetLayout[];
  item: WidgetLayoutItem;
  targetPosition: WidgetGridPosition;
  size?: WidgetSize;
  grid: WidgetBoardGridConfig;
}): PlacedWidgetLayout[] {
  const { placed, item, targetPosition, grid } = params;
  const targetSize = params.size ?? item.size;
  const preferredMaxRows = grid.preferredMaxRows ?? DEFAULT_WIDGET_GRID_MAX_ROWS;
  const clampedPos = clampGridPositionForSize(targetPosition, targetSize, grid.columns);
  const movedSlot = buildPlacedWidget(item, targetSize, clampedPos, grid);

  const others = placed.filter((entry) => entry.item.instanceId !== item.instanceId);
  const stationary: PlacedWidgetLayout[] = [];
  const displaced: PlacedWidgetLayout[] = [];

  for (const entry of others) {
    if (widgetGridRectsOverlap(movedSlot, entry)) {
      displaced.push(entry);
    } else {
      stationary.push(entry);
    }
  }

  // Keep moved item + all non-colliding widgets pinned at their exact coordinates
  const settled: PlacedWidgetLayout[] = [movedSlot, ...stationary];

  // Re-home ONLY the widgets that actually collided, closest to where they originally sat
  const displacedSorted = sortPlacedWidgetsByReadingOrder(displaced);
  for (const entry of displacedSorted) {
    const nextPos = findNearestAvailablePosition(
      entry.size,
      entry.position,
      settled,
      grid.columns,
      preferredMaxRows
    );
    settled.push(buildPlacedWidget(entry.item, entry.size, nextPos, grid));
  }

  return sortPlacedWidgetsByReadingOrder(settled);
}

/**
 * Converts a dragged card's top-left pixel coordinate (relative to board origin)
 * into a clamped 2D grid coordinate with subtle hysteresis to eliminate boundary flicker.
 */
export function pointToWidgetGridPosition(params: {
  relativeLeft: number;
  relativeTop: number;
  size: WidgetSize;
  grid: WidgetBoardGridConfig;
  previousTarget?: WidgetGridPosition | null;
  hysteresis?: number;
}): WidgetGridPosition {
  const {
    relativeLeft,
    relativeTop,
    size,
    grid,
    previousTarget = null,
    hysteresis = DEFAULT_WIDGET_DRAG_HYSTERESIS,
  } = params;

  const step = grid.cellSize + grid.gap;
  const rawX = relativeLeft / step;
  const rawY = relativeTop / step;

  let nextX: number;
  let nextY: number;

  if (previousTarget) {
    nextX =
      Math.abs(rawX - previousTarget.x) < 0.5 + hysteresis
        ? previousTarget.x
        : Math.round(rawX);
    nextY =
      Math.abs(rawY - previousTarget.y) < 0.5 + hysteresis
        ? previousTarget.y
        : Math.round(rawY);
  } else {
    nextX = Math.round(rawX);
    nextY = Math.round(rawY);
  }

  return clampGridPositionForSize({ x: nextX, y: nextY }, size, grid.columns);
}

/**
 * Computes the 1×1 grid cell for the in-grid `+` Add Widget button so it never overlaps any card.
 */
export function findWidgetAddTilePosition(
  placed: readonly WidgetGridRect[],
  grid: WidgetBoardGridConfig
): WidgetGridPosition {
  return findFirstAvailablePosition(
    'sm',
    placed,
    grid.columns,
    grid.preferredMaxRows ?? DEFAULT_WIDGET_GRID_MAX_ROWS
  );
}

/**
 * Computes the bounding pixel dimensions of the board canvas enclosing all widgets + optional extra rects.
 */
export function computeWidgetBoardBounds(
  rects: readonly WidgetGridRect[],
  grid: WidgetBoardGridConfig
): WidgetBoardPixelBounds {
  let maxCol = grid.columns;
  let maxRow = 1;
  for (const rect of rects) {
    if (rect.x + rect.columns > maxCol) maxCol = rect.x + rect.columns;
    if (rect.y + rect.rows > maxRow) maxRow = rect.y + rect.rows;
  }
  const width = maxCol * grid.cellSize + Math.max(0, maxCol - 1) * grid.gap;
  const height = maxRow * grid.cellSize + Math.max(0, maxRow - 1) * grid.gap;
  return { width, height, columns: maxCol, rows: maxRow };
}
