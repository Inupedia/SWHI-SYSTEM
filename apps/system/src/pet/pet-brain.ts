import type { MascotActionState, SceneAnchorDefinition } from '@swhi/system-ui';
import type { RegisteredWidgetSurface, StageRect } from './pet-stage-bus';

export type PetHabitatKind = 'desktop' | 'widget' | 'window-edge' | 'dock-edge' | 'anchor';

export interface PetTargetPlan {
  x: number;
  y: number;
  habitat: PetHabitatKind;
  targetId?: string;
  arrivalState: MascotActionState;
  arrivalBubble?: string;
  holdMs: number;
}

export interface PetEnvironmentSample {
  viewportWidth: number;
  viewportHeight: number;
  petSize: number;
  anchors: readonly SceneAnchorDefinition[];
  widgets: readonly RegisteredWidgetSurface[];
  focusedWindowTitlebar: StageRect | null;
  hasObstructingWindow: boolean;
  dockRect: StageRect | null;
}

export function clampPetPosition(
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number,
  petSize: number
): { x: number; y: number } {
  const half = petSize / 2;
  const minX = Math.max(24, half + 8);
  const maxX = Math.max(minX, viewportWidth - half - 8);
  const minY = 36 + half * 0.4;
  const maxY = Math.max(minY, viewportHeight - half - 14);
  return {
    x: Math.min(maxX, Math.max(minX, x)),
    y: Math.min(maxY, Math.max(minY, y)),
  };
}

/**
 * Computes a safe perch coordinate on the top rim of a focused window titlebar,
 * placed on the right-center shoulder so it never covers traffic lights or window title.
 */
export function computeWindowPerchPoint(
  titlebar: StageRect,
  petSize: number
): { x: number; y: number } {
  const safeOffset = Math.min(titlebar.width * 0.78, Math.max(120, titlebar.width - 110));
  return {
    x: titlebar.left + safeOffset,
    y: Math.max(38, titlebar.top - petSize * 0.36),
  };
}

/**
 * Computes a safe perch coordinate along the upper edge of a desktop widget card.
 */
export function computeWidgetPerchPoint(
  widget: RegisteredWidgetSurface,
  petSize: number
): { x: number; y: number } {
  return {
    x: widget.rect.left + widget.rect.width * 0.68,
    y: Math.max(40, widget.rect.top - petSize * 0.34),
  };
}

/**
 * Computes a resting perch on the top shoulder of the Dock capsule.
 */
export function computeDockPerchPoint(
  dockRect: StageRect,
  petSize: number
): { x: number; y: number } {
  return {
    x: dockRect.left + Math.min(dockRect.width - 36, Math.max(36, dockRect.width * 0.86)),
    y: Math.max(48, dockRect.top - petSize * 0.38),
  };
}

/**
 * Evaluates a user drag-and-drop release coordinate and snaps the pet onto the nearest
 * interactive surface (widget top edge, focused window titlebar, wallpaper anchor, or floor).
 */
export function resolvePetDropTarget(
  dropX: number,
  dropY: number,
  env: PetEnvironmentSample
): PetTargetPlan {
  // 1. Check widget cards first
  for (const w of env.widgets) {
    const pad = 28;
    if (
      dropX >= w.rect.left - pad &&
      dropX <= w.rect.left + w.rect.width + pad &&
      dropY >= w.rect.top - 48 &&
      dropY <= w.rect.top + w.rect.height + 16
    ) {
      const clampedX = Math.min(
        w.rect.left + w.rect.width - 26,
        Math.max(w.rect.left + 26, dropX)
      );
      return {
        x: clampedX,
        y: Math.max(40, w.rect.top - env.petSize * 0.34),
        habitat: 'widget',
        targetId: w.instanceId,
        arrivalState: 'perch',
        arrivalBubble: '稳稳坐好',
        holdMs: 7500,
      };
    }
  }

  // 2. Check focused window titlebar (never perch inside the window content body!)
  if (env.focusedWindowTitlebar) {
    const tb = env.focusedWindowTitlebar;
    if (
      dropX >= tb.left - 24 &&
      dropX <= tb.left + tb.width + 24 &&
      dropY >= tb.top - 64 &&
      dropY <= tb.top + tb.height + 28
    ) {
      const clampedX = Math.min(tb.left + tb.width - 42, Math.max(tb.left + 96, dropX));
      return {
        x: clampedX,
        y: Math.max(38, tb.top - env.petSize * 0.36),
        habitat: 'window-edge',
        arrivalState: 'perch',
        arrivalBubble: '帮你看着窗口',
        holdMs: 8500,
      };
    }
  }

  // 3. Check wallpaper hotspot anchors
  for (const anchor of env.anchors) {
    const ax = anchor.xPct * env.viewportWidth;
    const ay = anchor.yPct * env.viewportHeight;
    const dist = Math.hypot(dropX - ax, dropY - ay);
    if (dist < 92) {
      return {
        x: ax,
        y: ay,
        habitat: 'anchor',
        targetId: anchor.id,
        arrivalState: 'interact',
        arrivalBubble: anchor.actionLabel,
        holdMs: 5000,
      };
    }
  }

  // 4. Default desktop resting spot (if obstructed by a maximized window, perch on Dock edge)
  if (env.hasObstructingWindow && env.dockRect) {
    const pt = computeDockPerchPoint(env.dockRect, env.petSize);
    return {
      x: pt.x,
      y: pt.y,
      habitat: 'dock-edge',
      arrivalState: 'perch',
      holdMs: 7000,
    };
  }

  const clamped = clampPetPosition(dropX, dropY, env.viewportWidth, env.viewportHeight, env.petSize);
  return {
    x: clamped.x,
    y: clamped.y,
    habitat: 'desktop',
    arrivalState: 'idle',
    holdMs: 5500,
  };
}

/**
 * Picks the next autonomous goal for the desktop pet.
 * Respects business focus: when windows cover the desktop, stays on window titlebar or Dock rim
 * and never wanders over business app iframe contents.
 */
export function pickNextAutonomousPlan(
  env: PetEnvironmentSample,
  stepCounter: number
): PetTargetPlan {
  // When a window obstructs the desktop, stick strictly to window titlebar rim or Dock rim
  if (env.hasObstructingWindow) {
    if (env.focusedWindowTitlebar && stepCounter % 2 === 0) {
      const pt = computeWindowPerchPoint(env.focusedWindowTitlebar, env.petSize);
      return {
        x: pt.x,
        y: pt.y,
        habitat: 'window-edge',
        arrivalState: stepCounter % 4 === 0 ? 'sleep' : 'perch',
        holdMs: 9000,
      };
    }
    if (env.dockRect) {
      const pt = computeDockPerchPoint(env.dockRect, env.petSize);
      return {
        x: pt.x,
        y: pt.y,
        habitat: 'dock-edge',
        arrivalState: 'perch',
        holdMs: 8500,
      };
    }
  }

  // Alternate smoothly across wallpaper anchors, desktop widgets, and gentle desktop strolls
  const slot = stepCounter % 4;

  if (slot === 0 && env.widgets.length > 0) {
    const widget = env.widgets[stepCounter % env.widgets.length]!;
    const pt = computeWidgetPerchPoint(widget, env.petSize);
    return {
      x: pt.x,
      y: pt.y,
      habitat: 'widget',
      targetId: widget.instanceId,
      arrivalState: 'perch',
      arrivalBubble: widget.widgetId === 'system.clock' ? '看看几点啦' : '坐会儿小组件',
      holdMs: 7500,
    };
  }

  if ((slot === 1 || slot === 3) && env.anchors.length > 0) {
    const anchor = env.anchors[stepCounter % env.anchors.length]!;
    const pt = clampPetPosition(
      anchor.xPct * env.viewportWidth,
      anchor.yPct * env.viewportHeight,
      env.viewportWidth,
      env.viewportHeight,
      env.petSize
    );
    return {
      x: pt.x,
      y: pt.y,
      habitat: 'anchor',
      targetId: anchor.id,
      arrivalState: 'interact',
      arrivalBubble: anchor.actionLabel,
      holdMs: 6500,
    };
  }

  // Gentle desktop patrol along the lower scenic band
  const xFrac = 0.24 + ((stepCounter * 23) % 52) / 100;
  const yFrac = 0.72 + ((stepCounter * 11) % 12) / 100;
  const pt = clampPetPosition(
    xFrac * env.viewportWidth,
    yFrac * env.viewportHeight,
    env.viewportWidth,
    env.viewportHeight,
    env.petSize
  );
  return {
    x: pt.x,
    y: pt.y,
    habitat: 'desktop',
    arrivalState: stepCounter % 8 === 2 ? 'sleep' : 'idle',
    holdMs: 6500,
  };
}
