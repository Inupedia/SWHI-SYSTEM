import { describe, expect, it } from 'vitest';
import { computeWorkArea } from '@swhi/system-core';
import { detectEdgeSnapTarget, resolveEdgeSnapPreviewBounds } from './snap-detection';

const WORK_AREA = computeWorkArea(
  { width: 1440, height: 900 },
  { position: 'bottom', iconSize: 56, autoHide: false },
  { tileGap: true }
);

describe('detectEdgeSnapTarget', () => {
  it('detects left, right, four corners, and top-edge maximize while ignoring interior coordinates', () => {
    expect(
      detectEdgeSnapTarget({
        clientX: 400,
        clientY: 300,
        workArea: WORK_AREA,
        resizable: true,
        maximizable: true,
      })
    ).toBeNull();

    expect(
      detectEdgeSnapTarget({
        clientX: 6,
        clientY: 420,
        workArea: WORK_AREA,
        resizable: true,
        maximizable: true,
      })
    ).toBe('left');

    expect(
      detectEdgeSnapTarget({
        clientX: 1436,
        clientY: 420,
        workArea: WORK_AREA,
        resizable: true,
        maximizable: true,
      })
    ).toBe('right');

    expect(
      detectEdgeSnapTarget({
        clientX: 10,
        clientY: 40,
        workArea: WORK_AREA,
        resizable: true,
        maximizable: true,
      })
    ).toBe('top-left');

    expect(
      detectEdgeSnapTarget({
        clientX: 1432,
        clientY: WORK_AREA.y + WORK_AREA.height - 6,
        workArea: WORK_AREA,
        resizable: true,
        maximizable: true,
      })
    ).toBe('bottom-right');

    expect(
      detectEdgeSnapTarget({
        clientX: 720,
        clientY: WORK_AREA.y + 4,
        workArea: WORK_AREA,
        resizable: true,
        maximizable: true,
      })
    ).toBe('maximize');
  });

  it('respects non-resizable / non-maximizable flags and narrow-viewport slot floors', () => {
    expect(
      detectEdgeSnapTarget({
        clientX: 4,
        clientY: 420,
        workArea: WORK_AREA,
        resizable: false,
        maximizable: true,
      })
    ).toBeNull();

    expect(
      detectEdgeSnapTarget({
        clientX: 720,
        clientY: WORK_AREA.y + 4,
        workArea: WORK_AREA,
        resizable: false,
        maximizable: false,
      })
    ).toBeNull();

    const narrowArea = computeWorkArea(
      { width: 640, height: 440 },
      { position: 'bottom', iconSize: 56, autoHide: false },
      { tileGap: true }
    );
    expect(
      detectEdgeSnapTarget({
        clientX: 4,
        clientY: 200,
        workArea: narrowArea,
        resizable: true,
        maximizable: true,
      })
    ).toBeNull();

    const preview = resolveEdgeSnapPreviewBounds('left', WORK_AREA);
    expect(preview.x).toBe(WORK_AREA.x + 8);
    expect(preview.y).toBe(WORK_AREA.y + 8);
  });
});
