import type {
  DockPosition,
  WindowBounds,
  WindowInstance,
  WindowSnapZone,
  WorkArea,
} from '@swhi/system-contracts';

export const MENU_BAR_HEIGHT = 28;
export const DEFAULT_TILE_GAP = 8;
export const TILE_MIN_SLOT_WIDTH = 360;
export const TILE_MIN_SLOT_HEIGHT = 240;
const MIN_VISIBLE_TITLE_WIDTH = 140;
const MIN_VISIBLE_TITLE_HEIGHT = 36;
const MARGIN = 12;

export function resolveWorkAreaTileGap(workArea: WorkArea): number {
  const raw = workArea.tileGap;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_TILE_GAP;
  return Math.max(0, Math.min(24, Math.round(raw)));
}

export function computeWorkArea(
  viewport: { width: number; height: number },
  dock: { position: DockPosition; iconSize: number; autoHide: boolean },
  windowOptions?: { tileGap?: boolean | number }
): WorkArea {
  const safeW = Math.max(320, Math.floor(viewport.width));
  const safeH = Math.max(240, Math.floor(viewport.height));
  // When Dock is hidden (autoHide=true), yield 100% of the viewport height/width to apps with zero leftover strip
  const dockReserve = dock.autoHide ? 0 : Math.min(110, dock.iconSize + 30);

  let tileGapPart: { tileGap?: number } = {};
  if (windowOptions?.tileGap !== undefined) {
    const resolvedGap =
      typeof windowOptions.tileGap === 'number'
        ? Math.max(0, Math.min(24, Math.round(windowOptions.tileGap)))
        : windowOptions.tileGap
          ? DEFAULT_TILE_GAP
          : 0;
    tileGapPart = { tileGap: resolvedGap };
  }

  if (dock.position === 'left') {
    return {
      x: dockReserve,
      y: MENU_BAR_HEIGHT,
      width: Math.max(280, safeW - dockReserve),
      height: Math.max(200, safeH - MENU_BAR_HEIGHT),
      ...tileGapPart,
    };
  }
  if (dock.position === 'right') {
    return {
      x: 0,
      y: MENU_BAR_HEIGHT,
      width: Math.max(280, safeW - dockReserve),
      height: Math.max(200, safeH - MENU_BAR_HEIGHT),
      ...tileGapPart,
    };
  }
  return {
    x: 0,
    y: MENU_BAR_HEIGHT,
    width: safeW,
    height: Math.max(200, safeH - MENU_BAR_HEIGHT - dockReserve),
    ...tileGapPart,
  };
}

/**
 * Clamps window size and position against current work area:
 *  - If minWidth/minHeight exceed available work area, degrade gracefully to work area size (ADR-003)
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

export function computeSnapZoneBounds(zone: WindowSnapZone, workArea: WorkArea): WindowBounds {
  const gap = resolveWorkAreaTileGap(workArea);
  const innerX = Math.round(workArea.x + gap);
  const innerY = Math.round(workArea.y + gap);
  const innerW = Math.max(1, Math.round(workArea.width - gap * 2));
  const innerH = Math.max(1, Math.round(workArea.height - gap * 2));

  const leftW = Math.max(1, Math.floor((innerW - gap) / 2));
  const rightX = innerX + leftW + gap;
  const rightW = Math.max(1, innerW - leftW - gap);

  const topH = Math.max(1, Math.floor((innerH - gap) / 2));
  const bottomY = innerY + topH + gap;
  const bottomH = Math.max(1, innerH - topH - gap);

  switch (zone) {
    case 'left':
      return { x: innerX, y: innerY, width: leftW, height: innerH };
    case 'right':
      return { x: rightX, y: innerY, width: rightW, height: innerH };
    case 'top':
      return { x: innerX, y: innerY, width: innerW, height: topH };
    case 'bottom':
      return { x: innerX, y: bottomY, width: innerW, height: bottomH };
    case 'top-left':
      return { x: innerX, y: innerY, width: leftW, height: topH };
    case 'top-right':
      return { x: rightX, y: innerY, width: rightW, height: topH };
    case 'bottom-left':
      return { x: innerX, y: bottomY, width: leftW, height: bottomH };
    case 'bottom-right':
      return { x: rightX, y: bottomY, width: rightW, height: bottomH };
  }
}

/**
 * Checks whether `workArea` has enough room for `zone` without squeezing below the
 * responsive AppShell structural floor (`360x240`). Tiling deliberately bypasses an
 * individual app's free-resize `minWidth` (e.g. 720-780px) so 50/50 split screen never
 * overlaps on 1280-1440px displays.
 */
export function canSnapToZone(zone: WindowSnapZone, workArea: WorkArea): boolean {
  const slot = computeSnapZoneBounds(zone, workArea);
  return slot.width >= TILE_MIN_SLOT_WIDTH && slot.height >= TILE_MIN_SLOT_HEIGHT;
}

export function computeCenteredWindowBounds(
  size: { width: number; height: number; minWidth: number; minHeight: number },
  workArea: WorkArea
): WindowBounds {
  const targetW = Math.min(size.width, Math.max(280, workArea.width - MARGIN * 2));
  const targetH = Math.min(size.height, Math.max(200, workArea.height - MARGIN * 2));
  return clampWindowBounds(
    {
      x: workArea.x + (workArea.width - targetW) / 2,
      y: workArea.y + (workArea.height - targetH) / 2,
      width: targetW,
      height: targetH,
    },
    workArea,
    { minWidth: size.minWidth, minHeight: size.minHeight }
  );
}

/**
 * Single source of truth for resolving a window's active geometry across restore,
 * singleton re-activation, and viewport/tileGap changes.
 */
export function resolveActiveWindowGeometry(
  win: Pick<WindowInstance, 'bounds' | 'restoreBounds' | 'snapZone' | 'minWidth' | 'minHeight'>,
  targetMode: 'normal' | 'maximized',
  workArea: WorkArea
): {
  bounds: WindowBounds;
  snapZone: WindowSnapZone | undefined;
  restoreBounds: WindowBounds | undefined;
} {
  const minSize = { minWidth: win.minWidth, minHeight: win.minHeight };
  if (targetMode === 'maximized') {
    return {
      bounds: getMaximizedBounds(workArea),
      snapZone: undefined,
      restoreBounds: win.restoreBounds ? clampWindowBounds(win.restoreBounds, workArea, minSize) : undefined,
    };
  }
  if (win.snapZone) {
    if (canSnapToZone(win.snapZone, workArea)) {
      return {
        bounds: computeSnapZoneBounds(win.snapZone, workArea),
        snapZone: win.snapZone,
        restoreBounds: win.restoreBounds
          ? clampWindowBounds(win.restoreBounds, workArea, minSize)
          : undefined,
      };
    }
    const fallback = win.restoreBounds ?? win.bounds;
    return {
      bounds: clampWindowBounds(fallback, workArea, minSize),
      snapZone: undefined,
      restoreBounds: undefined,
    };
  }
  return {
    bounds: clampWindowBounds(win.bounds, workArea, minSize),
    snapZone: undefined,
    restoreBounds: win.restoreBounds
      ? clampWindowBounds(win.restoreBounds, workArea, minSize)
      : undefined,
  };
}
