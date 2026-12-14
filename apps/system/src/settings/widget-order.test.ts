import { UserPreferencesSchema, type WidgetDefinition } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import {
  getOrderedActiveWidgets,
  moveWidgetPreference,
  toggleWidgetPreference,
} from './widget-order';

const CATALOG: WidgetDefinition[] = [
  {
    id: 'system.clock',
    title: '时钟',
    description: '本地时钟',
    source: 'system',
    rendererKind: 'clock',
    defaultSize: 'sm',
    allowedSizes: ['sm'],
    dataVersion: 1,
  },
  {
    id: 'system.calendar',
    title: '日历',
    description: '日期概览',
    source: 'system',
    rendererKind: 'calendar',
    defaultSize: 'sm',
    allowedSizes: ['sm'],
    dataVersion: 1,
  },
  {
    id: 'app.tasks',
    title: '待办任务',
    description: '任务摘要',
    source: 'app.tasks',
    rendererKind: 'list',
    defaultSize: 'md',
    allowedSizes: ['md'],
    dataVersion: 1,
    refreshIntervalMs: 60_000,
  },
];

describe('widget keyboard ordering helpers', () => {
  it('moves active widgets up and down while normalizing order and preserving hidden items', () => {
    const prefs = UserPreferencesSchema.parse({
      widgets: {
        items: [
          { instanceId: 'w-2', widgetId: 'system.calendar', size: 'sm', order: 2, config: {} },
          { instanceId: 'w-hidden', widgetId: 'revoked.widget', size: 'sm', order: 1, config: {} },
          { instanceId: 'w-1', widgetId: 'system.clock', size: 'sm', order: 0, config: {} },
          { instanceId: 'w-3', widgetId: 'app.tasks', size: 'md', order: 3, config: {} },
        ],
      },
    });

    expect(getOrderedActiveWidgets(prefs.widgets.items, CATALOG).map((e) => e.def.id)).toEqual([
      'system.clock',
      'system.calendar',
      'app.tasks',
    ]);

    // Move second item up -> becomes first
    const movedUp = moveWidgetPreference(prefs, CATALOG, 'w-2', 'up');
    expect(getOrderedActiveWidgets(movedUp.widgets.items, CATALOG).map((e) => e.def.id)).toEqual([
      'system.calendar',
      'system.clock',
      'app.tasks',
    ]);
    expect(movedUp.widgets.items.map((w) => [w.instanceId, w.order])).toEqual([
      ['w-2', 0],
      ['w-1', 1],
      ['w-3', 2],
      ['w-hidden', 3],
    ]);

    // Move first item down -> back to second
    const movedDown = moveWidgetPreference(movedUp, CATALOG, 'w-2', 'down');
    expect(getOrderedActiveWidgets(movedDown.widgets.items, CATALOG).map((e) => e.def.id)).toEqual([
      'system.clock',
      'system.calendar',
      'app.tasks',
    ]);

    // Boundary no-ops
    expect(moveWidgetPreference(movedDown, CATALOG, 'w-1', 'up')).toBe(movedDown);
    expect(moveWidgetPreference(movedDown, CATALOG, 'w-3', 'down')).toBe(movedDown);
  });

  it('toggles widgets on and off cleanly', () => {
    const base = UserPreferencesSchema.parse({ widgets: { items: [] } });
    const added = toggleWidgetPreference(base, 'system.clock', CATALOG);
    expect(added.widgets.items).toHaveLength(1);
    expect(added.widgets.items[0]?.widgetId).toBe('system.clock');

    const removed = toggleWidgetPreference(added, 'system.clock', CATALOG);
    expect(removed.widgets.items).toHaveLength(0);
  });
});
