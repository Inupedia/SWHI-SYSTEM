// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  UserPreferences,
  WidgetDataResponse,
  WidgetDefinition,
  WidgetLayoutItem,
  WidgetSize,
} from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { WorkspaceProvider } from '../bindings/WorkspaceProvider';
import type { WorkspaceController, WorkspaceRuntimeSnapshot } from '../services/workspace-controller';
import { createMockWorkspaceController } from '../test-utils/mock-workspace';
import { WidgetBoard } from './WidgetBoard';
import { getWidgetPixelSize } from './widget-board-layout';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeWidget(
  instanceId: string,
  widgetId: string,
  size: WidgetSize,
  order: number,
  position?: { x: number; y: number },
  config: Record<string, string | number | boolean> = {}
): WidgetLayoutItem {
  return {
    instanceId,
    widgetId,
    size,
    order,
    ...(position ? { position } : {}),
    config,
  };
}

function makeDefinition(
  id: string,
  title: string,
  options?: Partial<WidgetDefinition>
): WidgetDefinition {
  const defaultSize = options?.defaultSize ?? 'sm';
  return {
    id,
    title,
    description: `${title} 描述`,
    source: 'system',
    allowedSizes: options?.allowedSizes ?? ['sm', 'md', 'lg'],
    defaultSize,
    rendererKind: options?.rendererKind ?? 'calendar',
    dataVersion: 1,
    ...options,
  };
}

function installDomShims(reduced = true) {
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
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1440 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 900 });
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
  getWidgetData?: (
    widgetId: string,
    opts?: AbortSignal | { signal?: AbortSignal; config?: Record<string, string | number | boolean> }
  ) => Promise<WidgetDataResponse>;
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
  const updateSpy = vi.fn();
  const openDeepLinkSpy = vi.fn();
  const getWidgetDataSpy = vi.fn(
    options.getWidgetData ??
      (async (widgetId: string) => ({
        widgetId,
        source: 'system' as const,
        data: {
          kind: 'metric' as const,
          headline: '测试指标',
          value: '42',
          status: 'positive' as const,
          updatedAt: new Date().toISOString(),
        },
      }))
  );

  const controller = {
    ...base.controller,
    api: {
      getWidgetData: getWidgetDataSpy,
    },
    openDeepLink: openDeepLinkSpy,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => currentSnapshot,
    updatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => {
      updateSpy();
      currentSnapshot = {
        ...currentSnapshot,
        preferences: updater(currentSnapshot.preferences),
      };
      for (const listener of listeners) listener();
    },
  } as unknown as WorkspaceController;

  return {
    controller,
    updateSpy,
    openDeepLinkSpy,
    getWidgetDataSpy,
    getItems: () => currentSnapshot.preferences.widgets.items,
    bumpSessionEpoch: () => {
      currentSnapshot = {
        ...currentSnapshot,
        sessionEpoch: currentSnapshot.sessionEpoch + 1,
      };
      for (const listener of listeners) listener();
    },
  };
}

describe('WidgetBoard V2 — 3-size rendering, 2D drag & cancel safety, gallery, multi-instance & cache', () => {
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

  it('renders sm (164×164), md (344×164), and lg (344×344) with distinct calendar information densities', async () => {
    const calendarDef = makeDefinition('system.calendar', '企业日历', {
      rendererKind: 'calendar',
      allowedSizes: ['sm', 'md', 'lg'],
      defaultSize: 'sm',
      allowMultiple: true,
    });

    const { controller } = createStatefulMockController({
      initialItems: [
        makeWidget('cal-sm', 'system.calendar', 'sm', 0, { x: 0, y: 0 }),
        makeWidget('cal-md', 'system.calendar', 'md', 1, { x: 1, y: 0 }),
        makeWidget('cal-lg', 'system.calendar', 'lg', 2, { x: 0, y: 1 }),
      ],
      catalog: [calendarDef],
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

    const smEl = container.querySelector<HTMLElement>('[data-widget-instance="cal-sm"]')!;
    const mdEl = container.querySelector<HTMLElement>('[data-widget-instance="cal-md"]')!;
    const lgEl = container.querySelector<HTMLElement>('[data-widget-instance="cal-lg"]')!;

    expect(smEl.style.width).toBe(`${getWidgetPixelSize('sm').width}px`);
    expect(smEl.style.height).toBe(`${getWidgetPixelSize('sm').height}px`);
    expect(mdEl.style.width).toBe(`${getWidgetPixelSize('md').width}px`);
    expect(mdEl.style.height).toBe(`${getWidgetPixelSize('md').height}px`);
    expect(lgEl.style.width).toBe(`${getWidgetPixelSize('lg').width}px`);
    expect(lgEl.style.height).toBe(`${getWidgetPixelSize('lg').height}px`);

    expect(smEl.querySelector('[data-testid="calendar-view-sm"]')).not.toBeNull();
    expect(mdEl.querySelector('[data-testid="calendar-view-md"]')).not.toBeNull();
    expect(lgEl.querySelector('[data-testid="calendar-view-lg"]')).not.toBeNull();
  });

  it('commits 2D free-space drag on pointerup, and cancels WITHOUT committing on pointercancel, Escape, or window blur', async () => {
    const defA = makeDefinition('system.clock', '时钟', { rendererKind: 'clock', allowedSizes: ['sm'] });
    const defB = makeDefinition('system.calendar', '日历', { rendererKind: 'calendar', allowedSizes: ['sm'] });

    const { controller, getItems, updateSpy } = createStatefulMockController({
      initialItems: [
        makeWidget('w-a', 'system.clock', 'sm', 0, { x: 0, y: 0 }),
        makeWidget('w-b', 'system.calendar', 'sm', 1, { x: 1, y: 0 }),
      ],
      catalog: [defA, defB],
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

    const boardGrid = container.querySelector<HTMLElement>('[data-testid="widget-board-grid"]')!;
    vi.spyOn(boardGrid, 'getBoundingClientRect').mockReturnValue({
      left: 24,
      top: 48,
      right: 1200,
      bottom: 800,
      width: 1176,
      height: 752,
      x: 24,
      y: 48,
      toJSON: () => ({}),
    });

    const cardAWrapper = container.querySelector<HTMLElement>('[data-widget-instance="w-a"]')!;
    vi.spyOn(cardAWrapper, 'getBoundingClientRect').mockReturnValue({
      left: 24,
      top: 48,
      right: 188,
      bottom: 212,
      width: 164,
      height: 164,
      x: 24,
      y: 48,
      toJSON: () => ({}),
    });

    const getCardA = () => container.querySelector<HTMLElement>('[data-instance-id="w-a"]')!;

    // 1) PointerCancel must NOT commit moved position
    await act(async () => {
      getCardA().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 60, clientY: 80 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 420, clientY: 260 }));
      window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
    });
    expect(updateSpy).not.toHaveBeenCalled();
    expect(getItems().find((i) => i.instanceId === 'w-a')?.position).toEqual({ x: 0, y: 0 });

    // 2) Escape during drag must NOT commit
    await act(async () => {
      getCardA().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 60, clientY: 80 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 420, clientY: 260 }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(updateSpy).not.toHaveBeenCalled();
    expect(getItems().find((i) => i.instanceId === 'w-a')?.position).toEqual({ x: 0, y: 0 });

    // 3) Window blur during drag must NOT commit
    await act(async () => {
      getCardA().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 60, clientY: 80 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 420, clientY: 260 }));
      window.dispatchEvent(new Event('blur'));
    });
    expect(updateSpy).not.toHaveBeenCalled();
    expect(getItems().find((i) => i.instanceId === 'w-a')?.position).toEqual({ x: 0, y: 0 });

    // 4) PointerUp commits w-a into blank cell (2, 1) while leaving w-b untouched at (1, 0)
    await act(async () => {
      getCardA().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 60, clientY: 80 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 60 + 360, clientY: 80 + 180 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 60 + 360, clientY: 80 + 180 }));
    });
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(getItems().find((i) => i.instanceId === 'w-a')?.position).toEqual({ x: 2, y: 1 });
    expect(getItems().find((i) => i.instanceId === 'w-b')?.position).toEqual({ x: 1, y: 0 });
  });

  it('reuses cached data snapshot during drag with ZERO refetch, and isolates multi-instance config fetches', async () => {
    const progressDef = makeDefinition('production.management.project-progress', '项目进度', {
      source: 'production.management',
      rendererKind: 'progress',
      allowedSizes: ['sm', 'md', 'lg'],
      defaultSize: 'md',
      dataProviderKey: 'production.management.project-progress',
      allowMultiple: true,
      refreshIntervalMs: 60_000,
    });

    const { controller, getWidgetDataSpy, openDeepLinkSpy } = createStatefulMockController({
      initialItems: [
        makeWidget('pm-1', 'production.management.project-progress', 'md', 0, { x: 0, y: 0 }, { projectId: 'proj-ydjm', label: '引大济岷' }),
        makeWidget('pm-2', 'production.management.project-progress', 'lg', 1, { x: 0, y: 1 }, { projectId: 'proj-ms', label: '米市水库' }),
      ],
      catalog: [progressDef],
      getWidgetData: async (widgetId, opts) => {
        const cfg = opts && !(opts instanceof AbortSignal) ? opts.config : undefined;
        const pid = String(cfg?.projectId ?? 'all');
        return {
          widgetId,
          source: 'production.management',
          data: {
            kind: 'progress',
            heading: '项目进度',
            subject: pid === 'proj-ydjm' ? '引大济岷工程' : '米市水库工程',
            percent: pid === 'proj-ydjm' ? 78 : 45,
            stage: pid === 'proj-ydjm' ? '施工图阶段' : '初步设计',
            overdueCount: pid === 'proj-ydjm' ? 0 : 2,
            status: pid === 'proj-ydjm' ? 'positive' : 'warning',
            action: { appId: 'production.management', route: `/projects/${pid}` },
            breakdown: [
              { id: 'd1', label: '水工专业', percent: 82, detail: '9/11', status: 'positive' },
            ],
            milestones: [
              { id: 'm1', title: '初设评审', dateLabel: '06-30', done: true, overdue: false },
            ],
            updatedAt: new Date().toISOString(),
          },
        };
      },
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
    await act(async () => {
      await Promise.resolve();
    });

    // Each distinct instance config fetched exactly once
    expect(getWidgetDataSpy).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('引大济岷');
    expect(container.textContent).toContain('78%');
    expect(container.textContent).toContain('米市水库');
    expect(container.textContent).toContain('45%');
    expect(container.textContent).toContain('水工专业');
    expect(container.textContent).toContain('初设评审');

    // Drag pm-1 across the board and release -> floating overlay + remount MUST reuse cached snapshot (0 extra fetches!)
    const pm1Card = container.querySelector<HTMLElement>('[data-instance-id="pm-1"]')!;
    await act(async () => {
      pm1Card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 80, clientY: 80 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 460, clientY: 80 }));
    });
    expect(container.querySelector('[data-testid="widget-board-drag-overlay"]')).not.toBeNull();
    expect(getWidgetDataSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 460, clientY: 80 }));
    });
    expect(getWidgetDataSpy).toHaveBeenCalledTimes(2);

    // Click deep-link button inside pm-1 -> navigates to /projects/proj-ydjm
    const enterBtn = container.querySelector<HTMLButtonElement>('button[aria-label="进入 引大济岷"]');
    expect(enterBtn).not.toBeNull();
    await act(async () => {
      enterBtn?.click();
    });
    expect(openDeepLinkSpy).toHaveBeenCalledWith('production.management', '/projects/proj-ydjm');
  });

  it('supports Gallery Drawer size selector (sm/md/lg), category filtering, multi-instance add, and drag-to-place', async () => {
    const defSingle = makeDefinition('system.clock', '系统时钟', {
      source: 'system',
      rendererKind: 'clock',
      allowedSizes: ['sm', 'md'],
      defaultSize: 'sm',
      allowMultiple: false,
    });
    const defMulti = makeDefinition('files.workspace.recent', '最近文件', {
      source: 'files.workspace',
      rendererKind: 'file-list',
      allowedSizes: ['sm', 'md', 'lg'],
      defaultSize: 'md',
      dataProviderKey: 'files.workspace.recent',
      allowMultiple: true,
    });

    const { controller, getItems } = createStatefulMockController({
      initialItems: [],
      catalog: [defSingle, defMulti],
      getWidgetData: async (widgetId) => ({
        widgetId,
        source: 'files.workspace',
        data: {
          kind: 'file-list',
          heading: '最近文件',
          totalCount: 12,
          files: [
            {
              id: 'f1',
              name: '枢纽总平面图.dwg',
              extension: '.dwg',
              locationLabel: '项目空间',
              ownerLabel: 'zhangsan',
              modifiedLabel: '12-18 09:00',
              action: { appId: 'files.workspace', route: '/location/space.project?node=f1' },
            },
          ],
          emptyText: '暂无文件',
          updatedAt: new Date().toISOString(),
        },
      }),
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

    const addTrigger = container.querySelector<HTMLButtonElement>('[data-testid="widget-add-trigger"]')!;
    await act(async () => {
      addTrigger.click();
    });

    const drawerMenu = document.body.querySelector<HTMLElement>('[data-testid="widget-add-menu"]')!;
    expect(drawerMenu).not.toBeNull();

    // Filter to Files category only
    const filesCatBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="widget-drawer-category-files.workspace"]'
    )!;
    expect(filesCatBtn).not.toBeNull();
    await act(async () => {
      filesCatBtn.click();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    expect(document.body.querySelector('[data-testid="widget-drawer-card-system.clock"]')).toBeNull();
    expect(document.body.querySelector('[data-testid="widget-drawer-card-files.workspace.recent"]')).not.toBeNull();

    // Switch preview & add size to `lg` (2×2)
    const lgRadio = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="widget-drawer-size-files.workspace.recent-lg"]'
    )!;
    await act(async () => {
      lgRadio.click();
    });
    const previewBox = document.body.querySelector('[data-testid="widget-drawer-card-files.workspace.recent"] [data-widget-preview-box]');
    expect(previewBox?.getAttribute('data-preview-size')).toBe('lg');

    // Click add -> adds a `lg` instance AND keeps multi-instance widget available in drawer!
    const addRecentBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="widget-add-option-files.workspace.recent"]'
    )!;
    await act(async () => {
      addRecentBtn.click();
    });
    expect(getItems()).toHaveLength(1);
    expect(getItems()[0]?.size).toBe('lg');
    expect(document.body.querySelector('[data-testid="widget-multi-badge-files.workspace.recent"]')?.textContent).toContain('已放 1 个');

    // Switch to `sm` and add a SECOND instance of the same multi-instance widget
    const smRadio = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="widget-drawer-size-files.workspace.recent-sm"]'
    )!;
    await act(async () => {
      smRadio.click();
    });
    await act(async () => {
      addRecentBtn.click();
    });
    expect(getItems()).toHaveLength(2);
    expect(getItems().map((i) => i.size).sort()).toEqual(['lg', 'sm']);
    expect(getItems()[0]?.instanceId).not.toBe(getItems()[1]?.instanceId);

    // Escape closes the gallery drawer cleanly
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(addTrigger.getAttribute('aria-expanded')).toBe('false');
  });
});
