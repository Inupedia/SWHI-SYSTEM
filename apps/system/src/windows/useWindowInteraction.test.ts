import { describe, expect, it } from 'vitest';
import { computeResizedWindowBounds } from './useWindowInteraction';

const WORK_AREA = { x: 0, y: 28, width: 1280, height: 720 };

describe('computeResizedWindowBounds', () => {
  const orig = { x: 100, y: 80, width: 600, height: 420 };

  it('resizes southeast and enforces minimum dimensions', () => {
    const shrunk = computeResizedWindowBounds({
      orig,
      dir: 'se',
      dx: -500,
      dy: -400,
      workArea: WORK_AREA,
      minWidth: 400,
      minHeight: 300,
    });
    expect(shrunk).toEqual({ x: 100, y: 80, width: 400, height: 300 });
  });

  it('anchors the opposite edge when resizing northwest and clamps inside workArea', () => {
    const expanded = computeResizedWindowBounds({
      orig,
      dir: 'nw',
      dx: -300,
      dy: -200,
      workArea: WORK_AREA,
      minWidth: 400,
      minHeight: 300,
    });
    expect(expanded.x).toBe(WORK_AREA.x);
    expect(expanded.y).toBe(WORK_AREA.y);
    expect(expanded.x + expanded.width).toBe(orig.x + orig.width);
    expect(expanded.y + expanded.height).toBe(orig.y + orig.height);
  });
});
