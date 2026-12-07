import type { DockPosition, WindowBounds, WorkArea } from '@swhi/system-contracts';

export const MENU_BAR_HEIGHT = 28;
const MIN_VISIBLE_TITLE_WIDTH = 140;
const MIN_VISIBLE_TITLE_HEIGHT = 36;
const MARGIN = 12;

export function computeWorkArea(
  viewport: { width: number; height: number },
  dock: { position: DockPosition; iconSize: number; autoHide: boolean }
): WorkArea {
  const safeW = Math.max(320, Math.floor(viewport.width));
  const safeH = Math.max(240, Math.floor(viewport.height));
  // When Dock is hidden (autoHide=true), yield 100% of the viewport height/width to apps with zero leftover strip
  const dockReserve = dock.autoHide ? 0 : Math.min(110, dock.iconSize + 30);

  if (dock.position === 'left') {
    return {
      x: dockReserve,
      y: MENU_BAR_HEIGHT,
      width: Math.max(280, safeW - dockReserve),
      height: Math.max(200, safeH - MENU_BAR_HEIGHT),
    };
  }
  if (dock.position === 'right') {
    return {
      x: 0,
      y: MENU_BAR_HEIGHT,
      width: Math.max(280, safeW - dockReserve),
      height: Math.max(200, safeH - MENU_BAR_HEIGHT),
    };
  }
  return {
    x: 0,
    y: MENU_BAR_HEIGHT,
    width: safeW,
    height: Math.max(200, safeH - MENU_BAR_HEIGHT - dockReserve),
  };
}

/**
 * Clamps window size and position against current work area:
 *  - If minWidth/minHeight exceed available work area, degrade gracefully to work area size (plan.md §6.2)
 *  - Window top edge never goes above workArea.y (Menu Bar remains unobstructed)
 *  - At least MIN_VISIBLE_TITLE_WIDTH x MIN_VISIBLE_TITLE_HEIGHT stays inside workArea so window is always reachable
 */
export function clampWindowBounds(
  bounds: WindowBounds,
  workArea: WorkArea,
  minSize: { minWidth: number; minHeight: number }
): WindowBounds {
  const effectiveMinW = Math.min(minSize.minWidth, workArea.width);
  const effectiveMinH = Math.min(minSize.minHeight, workArea.height);

  const width = Math.round(Math.min(workArea.width, Math.max(effectiveMinW, bounds.width)));
  const height = Math.round(Math.min(workArea.height, Math.max(effectiveMinH, bounds.height)));

  const minX =
    width >= workArea.width
      ? workArea.x
      : workArea.x - width + Math.min(width, MIN_VISIBLE_TITLE_WIDTH);
  const maxX =
    width >= workArea.width
      ? workArea.x
      : workArea.x + workArea.width - Math.min(width, MIN_VISIBLE_TITLE_WIDTH);
  const minY = workArea.y;
  const maxY =
    height >= workArea.height
      ? workArea.y
      : Math.max(
          workArea.y,
          workArea.y + workArea.height - Math.min(height, MIN_VISIBLE_TITLE_HEIGHT)
        );

  const x = Math.round(Math.min(maxX, Math.max(minX, bounds.x)));
  const y = Math.round(Math.min(maxY, Math.max(minY, bounds.y)));

  return { x, y, width, height };
}

export function getMaximizedBounds(workArea: WorkArea): WindowBounds {
  return {
    x: Math.round(workArea.x),
    y: Math.round(workArea.y),
    width: Math.round(workArea.width),
    height: Math.round(workArea.height),
  };
}

export function computeInitialWindowBounds(
  preferred: { width: number; height: number; minWidth: number; minHeight: number },
  workArea: WorkArea,
  existingWindowCount: number
): WindowBounds {
  const targetW = Math.min(preferred.width, Math.max(280, workArea.width - MARGIN * 2));
  const targetH = Math.min(preferred.height, Math.max(200, workArea.height - MARGIN * 2));

  const cascadeStep = (existingWindowCount % 6) * 26;
  const centeredX = workArea.x + (workArea.width - targetW) / 2 + cascadeStep - 40;
  const centeredY = workArea.y + (workArea.height - targetH) / 2 + cascadeStep - 30;

  return clampWindowBounds(
    { x: centeredX, y: centeredY, width: targetW, height: targetH },
    workArea,
    { minWidth: preferred.minWidth, minHeight: preferred.minHeight }
  );
}
