// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserPreferences, WidgetDefinition, WidgetLayoutItem } from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { WorkspaceProvider } from '../bindings/WorkspaceProvider';
import type { WorkspaceController, WorkspaceRuntimeSnapshot } from '../services/workspace-controller';
import { createMockWorkspaceController } from '../test-utils/mock-workspace';
import { WidgetBoard } from './WidgetBoard';
import {
  DEFAULT_COL_GAP,
  DEFAULT_COL_WIDTH,
  DEFAULT_GRID_GAP,
  DEFAULT_ROW_HEIGHT,
  computeLogicalSlots,
  findDrawerInsertIndex,
  findHysteresisReorderIndex,
  type BoardGridMetrics,
} from './widget-board-layout';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS: BoardGridMetrics = {
  originX: 24,
  originY: 48,
  colWidth: DEFAULT_COL_WIDTH,
  colGap: DEFAULT_COL_GAP,
  cellGap: DEFAULT_GRID_GAP,
  rowHeight: DEFAULT_ROW_HEIGHT,
};

function makeWidget(instanceId: string, widgetId: string, size: 'sm' | 'md', order: number): WidgetLayoutItem {
  return { instanceId, widgetId, size, order, config: {} };
}

function makeDefinition(id: string, title: string, defaultSize: 'sm' | 'md'): WidgetDefinition {
  return {
    id,
    title,
    description: `${title} 描述`,
    source: 'system',
    allowedSizes: [defaultSize],
    defaultSize,
    rendererKind: defaultSize === 'sm' ? 'clock' : 'calendar',
    dataVersion: 1,
  };
}

function installDomShims(reduced = false) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue({
      matches: reduced,
      media: '(prefers-reduced-motion: reduce)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
  if (typeof globalThis.ResizeObserver === 'undefined') {
    class MockResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  }
  if (typeof globalThis.DOMMatrix === 'undefined') {
    class MockDOMMatrix {
      m41 = 0;
      m42 = 0;
    }
    globalThis.DOMMatrix = MockDOMMatrix as unknown as typeof DOMMatrix;
  }
  if (typeof globalThis.PointerEvent === 'undefined') {
    class MockPointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      readonly isPrimary: boolean;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? 'mouse';
        this.isPrimary = init.isPrimary ?? true;
      }
    }
    globalThis.PointerEvent = MockPointerEvent as unknown as typeof PointerEvent;
  }
}

function createStatefulMockController(options: {
  initialItems: WidgetLayoutItem[];
  catalog: WidgetDefinition[];
  reduceMotion?: boolean;
}) {
  const base = createMockWorkspaceController({
    preferences: {
      accessibility: {
        reduceMotion: options.reduceMotion ?? true,
        reduceTransparency: false,
        highContrast: false,
      },
      widgets: {
        items: options.initialItems,
      },
    },
    snapshotOverrides: {
      widgetCatalog: options.catalog,
    },
  });

  let currentSnapshot: WorkspaceRuntimeSnapshot = base.snapshot;
  const listeners = new Set<() => void>();

  const controller = {
    ...base.controller,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => currentSnapshot,
    updatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => {
      currentSnapshot = {
        ...currentSnapshot,
        preferences: updater(currentSnapshot.preferences),
      };
      for (const listener of listeners) listener();
    },
  } as unknown as WorkspaceController;

  return {
    controller,
    getItems: () => currentSnapshot.preferences.widgets.items,
  };
}

describe('widget-board-layout static logical slots & anti-jitter hysteresis', () => {
  it('computes accurate mixed 1×1 and 2×1 slot positions across multiple columns', () => {
    const items = [
      makeWidget('w1', 'a', 'sm', 0),
      makeWidget('w2', 'b', 'md', 1), // pads row 0, lands on row 1 full width
      makeWidget('w3', 'c', 'sm', 2), // row 2 col 0
      makeWidget('w4', 'd', 'sm', 3), // row 2 col 1
      makeWidget('w5', 'e', 'sm', 4), // spills to column 1 row 0 col 0
    ];

    const slots = computeLogicalSlots(items, METRICS);
    expect(slots).toHaveLength(5);
    expect(slots[0]).toMatchObject({ colIndex: 0, rowIndex: 0, colStart: 0, colSpan: 1 });
    expect(slots[1]).toMatchObject({ colIndex: 0, rowIndex: 1, colStart: 0, colSpan: 2 });
    expect(slots[2]).toMatchObject({ colIndex: 0, rowIndex: 2, colStart: 0, colSpan: 1 });
    expect(slots[3]).toMatchObject({ colIndex: 0, rowIndex: 2, colStart: 1, colSpan: 1 });
    expect(slots[4]).toMatchObject({ colIndex: 1, rowIndex: 0, colStart: 0, colSpan: 1 });
    expect(slots[4]!.left).toBe(METRICS.originX + METRICS.colWidth + METRICS.colGap);
  });

  it('prevents back-and-forth oscillation across mixed 1×1 and 2×1 widgets using 20% hysteresis dead-zone', () => {
    const initial = [
      makeWidget('sm-1', 'clock', 'sm', 0),
      makeWidget('md-1', 'calendar', 'md', 1),
    ];

    const slotsBefore = computeLogicalSlots(initial, METRICS);
    const smCenterY = slotsBefore[0]!.cy;
    const swappedList = [initial[1]!, initial[0]!];
    const slotsAfter = computeLogicalSlots(swappedList, METRICS);
    const swappedSmCenterY = slotsAfter[1]!.cy;

    // Right at the geometric midpoint: inside the 20% dead-zone -> must NOT swap yet
    const midpointY = (smCenterY + swappedSmCenterY) / 2;
    expect(
      findHysteresisReorderIndex({
        list: initial,
        draggedInstanceId: 'sm-1',
        pointX: slotsBefore[0]!.cx,
        pointY: midpointY,
        metrics: METRICS,
      })
    ).toBeNull();

    // Past the 20% threshold toward row 1 -> swaps cleanly to index 1
    const pastThresholdY = swappedSmCenterY - (swappedSmCenterY - smCenterY) * 0.35;
    const targetIdx = findHysteresisReorderIndex({
      list: initial,
      draggedInstanceId: 'sm-1',
      pointX: slotsBefore[0]!.cx,
      pointY: pastThresholdY,
      metrics: METRICS,
    });
    expect(targetIdx).toBe(1);

    // Immediately after swapping, at the EXACT same pointer coordinate -> MUST NOT oscillate back to 0!
    expect(
      findHysteresisReorderIndex({
        list: swappedList,
        draggedInstanceId: 'sm-1',
        pointX: slotsBefore[0]!.cx,
        pointY: pastThresholdY,
        metrics: METRICS,
      })
    ).toBeNull();
  });

  it('computes live drawer insertion index at start, middle, or append with hysteresis stability', () => {
    const existing = [
      makeWidget('w1', 'clock', 'sm', 0),
      makeWidget('w2', 'calendar', 'md', 1),
    ];
    const preview = makeWidget('__preview__', 'notes', 'sm', 2);
    const existingSlots = computeLogicalSlots(existing, METRICS);

    // Hovering near top-left of first widget previews insertion at index 0 (not forced append!)
    const insertStart = findDrawerInsertIndex({
      existingItems: existing,
      previewItem: preview,
      currentInsertIndex: null,
      pointX: existingSlots[0]!.cx,
      pointY: existingSlots[0]!.cy - 10,
      metrics: METRICS,
    });
    expect(insertStart).toBe(0);

    // Hovering below the last widget previews append at index 2
    const insertEnd = findDrawerInsertIndex({
      existingItems: existing,
      previewItem: preview,
      currentInsertIndex: null,
      pointX: existingSlots[1]!.cx,
      pointY: existingSlots[1]!.top + existingSlots[1]!.height + 80,
      metrics: METRICS,
    });
    expect(insertEnd).toBe(2);

    // Once active at index 0, slight movement within hysteresis band stays at 0 without flickering
    expect(
      findDrawerInsertIndex({
        existingItems: existing,
        previewItem: preview,
        currentInsertIndex: 0,
        pointX: existingSlots[0]!.cx + 12,
        pointY: existingSlots[0]!.cy + 12,
        metrics: METRICS,
      })
    ).toBe(0);
  });
});

describe('WidgetBoard & WidgetGalleryDrawer Phase 2 continuous add & Escape dismissal', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    installDomShims(true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('keeps the gallery drawer open when clicking add so multiple widgets can be added continuously, and closes on Escape', async () => {
    const defA = makeDefinition('custom.alpha', 'Alpha 卡片', 'sm');
    const defB = makeDefinition('custom.beta', 'Beta 宽卡', 'md');
    const defC = makeDefinition('custom.gamma', 'Gamma 卡片', 'sm');
    const { controller, getItems } = createStatefulMockController({
      initialItems: [makeWidget('w-a', defA.id, 'sm', 0)],
      catalog: [defA, defB, defC],
      reduceMotion: true,
    });

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <WorkspaceProvider controller={controller}>
            <WidgetBoard />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    // Open gallery drawer via the adaptive '+' tile
    const addTrigger = container.querySelector<HTMLButtonElement>('[data-testid="widget-add-trigger"]');
    expect(addTrigger).not.toBeNull();
    await act(async () => {
      addTrigger?.click();
    });

    const drawerMenu = document.body.querySelector('[data-testid="widget-add-menu"]');
    expect(drawerMenu).not.toBeNull();

    // Add first widget -> drawer MUST remain open for continuous adding
    const addBeta = document.body.querySelector<HTMLButtonElement>('[data-testid="widget-add-option-custom.beta"]');
    expect(addBeta).not.toBeNull();
    await act(async () => {
      addBeta?.click();
    });
    expect(getItems().map((item) => item.widgetId)).toEqual(['custom.alpha', 'custom.beta']);
    expect(document.body.querySelector('[data-testid="widget-add-menu"]')).not.toBeNull();

    // Add second widget directly without reopening the drawer
    const addGamma = document.body.querySelector<HTMLButtonElement>('[data-testid="widget-add-option-custom.gamma"]');
    expect(addGamma).not.toBeNull();
    await act(async () => {
      addGamma?.click();
    });
    expect(getItems().map((item) => item.widgetId)).toEqual([
      'custom.alpha',
      'custom.beta',
      'custom.gamma',
    ]);
    expect(document.body.querySelector('[data-testid="widget-drawer-empty"]')).not.toBeNull();

    // Pressing Escape dismisses the drawer cleanly
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(addTrigger?.getAttribute('aria-expanded')).toBe('false');
  });

  it('previews live desktop insertion slot when dragging from drawer and inserts at hovered index (and cancels cleanly inside drawer)', async () => {
    const defA = makeDefinition('custom.alpha', 'Alpha 卡片', 'sm');
    const defB = makeDefinition('custom.beta', 'Beta 卡片', 'sm');
    const defC = makeDefinition('custom.gamma', 'Gamma 卡片', 'sm');
    const { controller, getItems } = createStatefulMockController({
      initialItems: [
        makeWidget('w-a', defA.id, 'sm', 0),
        makeWidget('w-b', defB.id, 'sm', 1),
      ],
      catalog: [defA, defB, defC],
      reduceMotion: true,
    });

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false} reducedMotion>
          <WorkspaceProvider controller={controller}>
            <WidgetBoard />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    // Open gallery drawer
    const addTrigger = container.querySelector<HTMLButtonElement>('[data-testid="widget-add-trigger"]');
    await act(async () => {
      addTrigger?.click();
    });

    const drawerMenu = document.body.querySelector<HTMLElement>('[data-testid="widget-add-menu"]');
    expect(drawerMenu).not.toBeNull();
    vi.spyOn(drawerMenu!, 'getBoundingClientRect').mockReturnValue({
      left: 884,
      top: 28,
      right: 1280,
      bottom: 800,
      width: 396,
      height: 772,
      x: 884,
      y: 28,
      toJSON: () => ({}),
    });

    const gammaCard = document.body.querySelector<HTMLElement>('[data-testid="widget-drawer-card-custom.gamma"]');
    expect(gammaCard).not.toBeNull();

    // 1) Drag inside drawer and release inside drawer -> canceled, NOT added
    await act(async () => {
      gammaCard!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1000, clientY: 200 })
      );
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 980, clientY: 210 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 980, clientY: 210 }));
    });
    expect(getItems().map((item) => item.widgetId)).toEqual(['custom.alpha', 'custom.beta']);

    // 2) Drag onto desktop over top-left slot (index 0) -> shows live preview slot and inserts at index 0!
    await act(async () => {
      gammaCard!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 1000, clientY: 200 })
      );
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 960, clientY: 200 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 60, clientY: 70 }));
    });

    const previewSlot = container.querySelector('[data-testid="widget-drop-slot-custom.gamma"]');
    expect(previewSlot).not.toBeNull();
    expect(previewSlot?.getAttribute('data-drawer-preview')).toBe('true');

    await act(async () => {
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 60, clientY: 70 }));
    });

    // Inserted at hovered index 0, NOT forced append-only!
    expect(getItems().map((item) => item.widgetId)).toEqual([
      'custom.gamma',
      'custom.alpha',
      'custom.beta',
    ]);
  });
});
