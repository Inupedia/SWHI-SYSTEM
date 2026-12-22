import type { BusinessResourceRef } from '@swhi/system-contracts';

export interface AnchorBox {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export function toAnchorBox(rect: DOMRect | AnchorBox): AnchorBox {
  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

export type ActiveMessagePopover =
  | null
  | { kind: 'mention'; anchor: AnchorBox }
  | { kind: 'emoji'; anchor: AnchorBox }
  | { kind: 'tokenMenu'; anchor: AnchorBox; el: HTMLElement; resource: BusinessResourceRef }
  | { kind: 'messageMenu'; anchor: AnchorBox; msgId: string }
  | { kind: 'readReceipts'; anchor: AnchorBox; msgId: string }
  | {
      kind: 'contactCard';
      anchor: AnchorBox;
      user: { id: string; label: string; subtitle?: string };
    };

export interface FloatingCoords {
  left: number;
  top: number;
  placedAbove: boolean;
}

/**
 * Computes viewport-clamped fixed coordinates with automatic vertical flipping so
 * contact cards, menus, and pickers never clip at window edges.
 */
export function computeFloatingCoords(
  anchor: AnchorBox,
  panelWidth: number,
  panelHeight: number,
  options: {
    preferAbove?: boolean;
    align?: 'left' | 'right';
    gap?: number;
    margin?: number;
    viewportWidth?: number;
    viewportHeight?: number;
  } = {}
): FloatingCoords {
  const gap = options.gap ?? 8;
  const margin = options.margin ?? 10;
  const vw =
    options.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const vh =
    options.viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 800);

  const spaceBelow = vh - anchor.bottom - margin;
  const spaceAbove = anchor.top - margin;

  let placedAbove = Boolean(options.preferAbove);
  if (placedAbove) {
    if (spaceAbove < panelHeight + gap && spaceBelow > spaceAbove) {
      placedAbove = false;
    }
  } else if (spaceBelow < panelHeight + gap && spaceAbove > spaceBelow) {
    placedAbove = true;
  }

  let top = placedAbove ? anchor.top - panelHeight - gap : anchor.bottom + gap;
  top = Math.max(margin, Math.min(top, Math.max(margin, vh - panelHeight - margin)));

  let left = options.align === 'right' ? anchor.right - panelWidth : anchor.left;
  left = Math.max(margin, Math.min(left, Math.max(margin, vw - panelWidth - margin)));

  return { left, top, placedAbove };
}
