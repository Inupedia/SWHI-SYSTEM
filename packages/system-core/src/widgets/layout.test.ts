import { describe, expect, it } from 'vitest';
import {
  WIDGET_GRID_CELL_SIZE,
  WIDGET_GRID_GAP,
  getWidgetPixelSize,
  type WidgetLayoutItem,
} from '@swhi/system-contracts';
import {
  computeGridColumns,
  createWidgetGridConfig,
  findFirstAvailablePosition,
  findWidgetAddTilePosition,
  gridPositionToPixelRect,
  normalizeWidgetLayout,
  pointToWidgetGridPosition,
  resolveWidgetPlacement,
  toPersistedWidgetItems,
  widgetGridRectsOverlap,
} from './layout.js';

function makeItem(
  instanceId: string,
  widgetId: string,
  size: 'sm' | 'md' | 'lg',
  order: number,
  position?: { x: number; y: number }
): WidgetLayoutItem {
  return {
    instanceId,
    widgetId,
    size,
    order,
    ...(position ? { position } : {}),
    config: {},
  };
}

describe('@swhi/system-core/widgets 2D layout engine', () => {
  it('computes unified 164px cell + 16px gap pixel dimensions for sm (1×1), md (2×1), lg (2×2)', () => {
    expect(WIDGET_GRID_CELL_SIZE).toBe(164);
    expect(WIDGET_GRID_GAP).toBe(16);

    expect(getWidgetPixelSize('sm')).toEqual({ columns: 1, rows: 1, width: 164, height: 164 });
    expect(getWidgetPixelSize('md')).toEqual({ columns: 2, rows: 1, width: 344, height: 164 });
    expect(getWidgetPixelSize('lg')).toEqual({ columns: 2, rows: 2, width: 344, height: 344 });

    // Two sm widths + gap === one md width; two md heights + gap === one lg height
    expect(getWidgetPixelSize('sm').width * 2 + WIDGET_GRID_GAP).toBe(getWidgetPixelSize('md').width);
    expect(getWidgetPixelSize('md').height * 2 + WIDGET_GRID_GAP).toBe(getWidgetPixelSize('lg').height);

    const lgAt12 = gridPositionToPixelRect({ x: 1, y: 2 }, 'lg');
    expect(lgAt12).toMatchObject({
      left: 180,
      top: 360,
      width: 344,
      height: 344,
      cx: 180 + 172,
      cy: 360 + 172,
    });
  });

  it('migrates legacy order-only widget lists cleanly without overlaps across sm, md, and lg', () => {
    const grid = createWidgetGridConfig({ columns: 6, preferredMaxRows: 3 });
    const legacy: WidgetLayoutItem[] = [
      makeItem('w-1', 'system.clock', 'sm', 0),
      makeItem('w-2', 'system.calendar', 'lg', 1),
      makeItem('w-3', 'files.recent', 'md', 2),
      makeItem('w-4', 'pm.progress', 'sm', 3),
    ];

    const placed = normalizeWidgetLayout(legacy, { grid });
    expect(placed).toHaveLength(4);

    // Verify pairwise zero overlap & in-bounds
    for (let i = 0; i < placed.length; i += 1) {
      const a = placed[i]!;
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x + a.columns).toBeLessThanOrEqual(grid.columns);
      for (let j = i + 1; j < placed.length; j += 1) {
        expect(widgetGridRectsOverlap(a, placed[j]!)).toBe(false);
      }
    }

    const cal = placed.find((p) => p.item.instanceId === 'w-2')!;
    expect(cal.columns).toBe(2);
    expect(cal.rows).toBe(2);
    expect(cal.width).toBe(344);
    expect(cal.height).toBe(344);
  });

  it('preserves explicit 2D positions including intentional blank desktop space', () => {
    const grid = createWidgetGridConfig({ columns: 6, preferredMaxRows: 4 });
    const items = [
      makeItem('w-a', 'system.clock', 'sm', 0, { x: 0, y: 0 }),
      makeItem('w-b', 'system.calendar', 'lg', 1, { x: 4, y: 1 }),
    ];

    const placed = normalizeWidgetLayout(items, { grid });
    expect(placed.find((p) => p.item.instanceId === 'w-a')?.position).toEqual({ x: 0, y: 0 });
    expect(placed.find((p) => p.item.instanceId === 'w-b')?.position).toEqual({ x: 4, y: 1 });
  });

  it('moves ZERO unrelated widgets when dragging into an empty region, and shifts ONLY colliding widgets on overlap', () => {
    const grid = createWidgetGridConfig({ columns: 6, preferredMaxRows: 4 });
    const initial = normalizeWidgetLayout(
      [
        makeItem('w-1', 'system.clock', 'sm', 0, { x: 0, y: 0 }),
        makeItem('w-2', 'system.calendar', 'md', 1, { x: 0, y: 1 }),
        makeItem('w-3', 'files.recent', 'sm', 2, { x: 4, y: 0 }),
      ],
      { grid }
    );

    // Drag w-3 into open blank space (3, 2) -> w-1 and w-2 must NOT budge
    const intoBlank = resolveWidgetPlacement({
      placed: initial,
      item: initial.find((p) => p.item.instanceId === 'w-3')!.item,
      targetPosition: { x: 3, y: 2 },
      grid,
    });
    expect(intoBlank.find((p) => p.item.instanceId === 'w-1')?.position).toEqual({ x: 0, y: 0 });
    expect(intoBlank.find((p) => p.item.instanceId === 'w-2')?.position).toEqual({ x: 0, y: 1 });
    expect(intoBlank.find((p) => p.item.instanceId === 'w-3')?.position).toEqual({ x: 3, y: 2 });

    // Drag w-3 onto w-1 at (0, 0) -> w-2 stays pinned at (0, 1); only w-1 moves to nearest open cell (1, 0)
    const ontoW1 = resolveWidgetPlacement({
      placed: initial,
      item: initial.find((p) => p.item.instanceId === 'w-3')!.item,
      targetPosition: { x: 0, y: 0 },
      grid,
    });
    expect(ontoW1.find((p) => p.item.instanceId === 'w-3')?.position).toEqual({ x: 0, y: 0 });
    expect(ontoW1.find((p) => p.item.instanceId === 'w-2')?.position).toEqual({ x: 0, y: 1 });
    expect(ontoW1.find((p) => p.item.instanceId === 'w-1')?.position).toEqual({ x: 1, y: 0 });
  });

  it('resolves in-place resize (sm -> lg) by clamping at right edge and only pushing colliding neighbors', () => {
    const grid = createWidgetGridConfig({ columns: 4, preferredMaxRows: 4 });
    const initial = normalizeWidgetLayout(
      [
        makeItem('w-left', 'a', 'sm', 0, { x: 0, y: 0 }),
        makeItem('w-mid', 'b', 'sm', 1, { x: 2, y: 0 }),
        makeItem('w-right', 'c', 'sm', 2, { x: 3, y: 0 }),
      ],
      { grid }
    );

    const resized = resolveWidgetPlacement({
      placed: initial,
      item: initial.find((p) => p.item.instanceId === 'w-right')!.item,
      targetPosition: { x: 3, y: 0 },
      size: 'lg',
      grid,
    });

    const rightSlot = resized.find((p) => p.item.instanceId === 'w-right')!;
    expect(rightSlot.size).toBe('lg');
    expect(rightSlot.position).toEqual({ x: 2, y: 0 }); // clamped into 4-col grid
    // w-left does not collide -> untouched
    expect(resized.find((p) => p.item.instanceId === 'w-left')?.position).toEqual({ x: 0, y: 0 });
    // w-mid collided -> moved without overlapping
    const midSlot = resized.find((p) => p.item.instanceId === 'w-mid')!;
    expect(widgetGridRectsOverlap(rightSlot, midSlot)).toBe(false);
    expect(widgetGridRectsOverlap(resized.find((p) => p.item.instanceId === 'w-left')!, midSlot)).toBe(false);
  });

  it('applies pointer hysteresis cleanly to prevent boundary oscillation', () => {
    const grid = createWidgetGridConfig({ columns: 4 });
    const step = grid.cellSize + grid.gap; // 180

    // Right at 0.54 cell boundary from x=0 -> stays at x=0 due to hysteresis
    expect(
      pointToWidgetGridPosition({
        relativeLeft: step * 0.54,
        relativeTop: 0,
        size: 'sm',
        grid,
        previousTarget: { x: 0, y: 0 },
      })
    ).toEqual({ x: 0, y: 0 });

    // Past 0.58 threshold -> advances to x=1
    expect(
      pointToWidgetGridPosition({
        relativeLeft: step * 0.62,
        relativeTop: 0,
        size: 'sm',
        grid,
        previousTarget: { x: 0, y: 0 },
      })
    ).toEqual({ x: 1, y: 0 });

    // Immediately re-evaluating at the exact same point from previousTarget (1, 0) stays at (1, 0)
    expect(
      pointToWidgetGridPosition({
        relativeLeft: step * 0.62,
        relativeTop: 0,
        size: 'sm',
        grid,
        previousTarget: { x: 1, y: 0 },
      })
    ).toEqual({ x: 1, y: 0 });
  });

  it('computes viewport grid columns, add-tile cell, and persisted sequential order', () => {
    expect(computeGridColumns(344)).toBe(2);
    expect(computeGridColumns(704)).toBe(4);
    expect(computeGridColumns(1244)).toBe(7);

    const grid = createWidgetGridConfig({ columns: 4, preferredMaxRows: 3 });
    const placed = normalizeWidgetLayout(
      [
        makeItem('w-b', 'b', 'sm', 0, { x: 1, y: 0 }),
        makeItem('w-a', 'a', 'sm', 1, { x: 0, y: 0 }),
      ],
      { grid }
    );
    const persisted = toPersistedWidgetItems(placed);
    expect(persisted.map((i) => [i.instanceId, i.order, i.position])).toEqual([
      ['w-a', 0, { x: 0, y: 0 }],
      ['w-b', 1, { x: 1, y: 0 }],
    ]);

    const addPos = findWidgetAddTilePosition(placed, grid);
    expect(addPos).toEqual({ x: 0, y: 1 });
    expect(findFirstAvailablePosition('lg', placed, 4, 3)).toEqual({ x: 0, y: 1 });
  });
});
