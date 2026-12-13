import type { DockPosition } from '@swhi/system-contracts';

export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

const anchorElements = new Map<string, HTMLElement>();

export function dockAppAnchorId(appId: string): string {
  return `dock:app:${appId}`;
}

export const SHELL_ANCHOR_IDS = {
  dockContainer: 'dock:container',
  dockLaunchpad: 'dock:launchpad',
  dockSpotlight: 'dock:spotlight',
  dockSettings: 'dock:settings',
  dockMissionControl: 'dock:mission-control',
  menubarControlCenter: 'menubar:control-center',
  menubarNotifications: 'menubar:notifications',
  menubarSpotlight: 'menubar:spotlight',
} as const;

/**
 * Register a live DOM element as a named shell spatial anchor.
 * Pass `null` on unmount to remove the registration. Zero React re-renders.
 */
export function registerShellAnchor(id: string, element: HTMLElement | null): void {
  if (!element) {
    anchorElements.delete(id);
    return;
  }
  anchorElements.set(id, element);
}

export function clearShellAnchors(): void {
  anchorElements.clear();
}

export function toAnchorRect(rect: { left: number; top: number; width: number; height: number }): AnchorRect {
  return {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    cx: rect.left + rect.width / 2,
    cy: rect.top + rect.height / 2,
  };
}

/**
 * Measure a registered anchor's current viewport rect.
 * Returns null if unregistered, detached, or collapsed to zero size.
 */
export function measureShellAnchor(id: string): AnchorRect | null {
  const el = anchorElements.get(id);
  if (!el || !el.isConnected) {
    anchorElements.delete(id);
    return null;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 && rect.height <= 0) return null;
  return toAnchorRect(rect);
}

/**
 * Deterministic Dock edge fallback when a Dock tile is temporarily unmounted or
 * the Dock is auto-hidden outside the viewport.
 */
export function getDockFallbackAnchor(
  dockPosition: DockPosition,
  viewport: ViewportSize,
  iconSize = 56
): AnchorRect {
  const half = iconSize / 2;
  if (dockPosition === 'left') {
    return {
      x: 10,
      y: viewport.height / 2 - half,
      width: iconSize,
      height: iconSize,
      cx: 10 + half,
      cy: viewport.height / 2,
    };
  }
  if (dockPosition === 'right') {
    return {
      x: viewport.width - iconSize - 10,
      y: viewport.height / 2 - half,
      width: iconSize,
      height: iconSize,
      cx: viewport.width - 10 - half,
      cy: viewport.height / 2,
    };
  }
  return {
    x: viewport.width / 2 - half,
    y: viewport.height - iconSize - 12,
    width: iconSize,
    height: iconSize,
    cx: viewport.width / 2,
    cy: viewport.height - 12 - half,
  };
}

/**
 * Resolve the best available Dock anchor for a window (`appId` or `'__settings'`).
 * If the specific icon is off-screen (e.g. Dock auto-hidden), projects its axis
 * coordinate onto the visible Dock edge so the window still flies in the exact
 * right direction.
 */
export function resolveDockTargetAnchor(
  anchorId: string,
  dockPosition: DockPosition,
  viewport: ViewportSize,
  iconSize = 56
): AnchorRect {
  const direct = measureShellAnchor(anchorId);
  const fallback = getDockFallbackAnchor(dockPosition, viewport, iconSize);
  if (!direct) {
    const dockContainer = measureShellAnchor(SHELL_ANCHOR_IDS.dockContainer);
    if (!dockContainer) return fallback;
    return clampAnchorIntoDockEdge(dockContainer, dockPosition, viewport, iconSize);
  }
  return clampAnchorIntoDockEdge(direct, dockPosition, viewport, iconSize);
}

function clampAnchorIntoDockEdge(
  rect: AnchorRect,
  dockPosition: DockPosition,
  viewport: ViewportSize,
  iconSize: number
): AnchorRect {
  const margin = Math.max(24, iconSize / 2);
  const clampedCx = Math.min(viewport.width - margin, Math.max(margin, rect.cx));
  const clampedCy = Math.min(viewport.height - margin, Math.max(margin, rect.cy));
  const width = Math.max(24, Math.min(rect.width || iconSize, 96));
  const height = Math.max(24, Math.min(rect.height || iconSize, 96));

  // If the Dock is auto-hidden off-screen, clamp the perpendicular axis to the edge
  if (dockPosition === 'bottom' && rect.cy > viewport.height) {
    const cy = viewport.height - 16;
    return { x: clampedCx - width / 2, y: cy - height / 2, width, height, cx: clampedCx, cy };
  }
  if (dockPosition === 'left' && rect.cx < 0) {
    const cx = 16;
    return { x: cx - width / 2, y: clampedCy - height / 2, width, height, cx, cy: clampedCy };
  }
  if (dockPosition === 'right' && rect.cx > viewport.width) {
    const cx = viewport.width - 16;
    return { x: cx - width / 2, y: clampedCy - height / 2, width, height, cx, cy: clampedCy };
  }
  return {
    x: rect.x,
    y: rect.y,
    width,
    height,
    cx: rect.cx,
    cy: rect.cy,
  };
}
