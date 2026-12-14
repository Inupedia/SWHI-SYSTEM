import type { UserPreferences, WidgetDefinition, WidgetLayoutItem } from '@swhi/system-contracts';

export interface ActiveWidgetEntry {
  item: WidgetLayoutItem;
  def: WidgetDefinition;
}

/**
 * Returns currently enabled, authorized widgets sorted in the exact display order
 * used by `WidgetBoard`.
 */
export function getOrderedActiveWidgets(
  items: readonly WidgetLayoutItem[],
  catalog: readonly WidgetDefinition[]
): ActiveWidgetEntry[] {
  const byId = new Map<string, WidgetDefinition>();
  for (const def of catalog) {
    byId.set(def.id, def);
  }
  return [...items]
    .filter((item) => byId.has(item.widgetId))
    .sort((a, b) => a.order - b.order)
    .map((item) => ({ item, def: byId.get(item.widgetId)! }));
}

export function toggleWidgetPreference(
  prev: UserPreferences,
  widgetId: string,
  catalog: readonly WidgetDefinition[]
): UserPreferences {
  const exists = prev.widgets.items.some((w) => w.widgetId === widgetId);
  if (exists) {
    return {
      ...prev,
      widgets: {
        items: prev.widgets.items
          .filter((w) => w.widgetId !== widgetId)
          .map((w, idx) => ({ ...w, order: idx })),
      },
    };
  }
  const def = catalog.find((d) => d.id === widgetId);
  if (!def) return prev;
  return {
    ...prev,
    widgets: {
      items: [
        ...prev.widgets.items,
        {
          instanceId: `w-${widgetId.replace(/[^a-z0-9]/gi, '-')}-${Date.now().toString(36)}`,
          widgetId: def.id,
          size: def.defaultSize,
          order: prev.widgets.items.length,
          config: {},
        },
      ],
    },
  };
}

/**
 * Keyboard-accessible alternative to pointer drag-and-drop in `WidgetBoard`.
 * Moves an active authorized widget one position earlier (`up`) or later (`down`)
 * while preserving any hidden/unauthorized widget entries untouched at the tail.
 */
export function moveWidgetPreference(
  prev: UserPreferences,
  catalog: readonly WidgetDefinition[],
  instanceId: string,
  direction: 'up' | 'down'
): UserPreferences {
  const authorizedIds = new Set(catalog.map((def) => def.id));
  const authorized = [...prev.widgets.items]
    .filter((w) => authorizedIds.has(w.widgetId))
    .sort((a, b) => a.order - b.order);

  const index = authorized.findIndex((w) => w.instanceId === instanceId);
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index === -1 || targetIndex < 0 || targetIndex >= authorized.length) {
    return prev;
  }

  const nextAuthorized = [...authorized];
  const [moved] = nextAuthorized.splice(index, 1);
  nextAuthorized.splice(targetIndex, 0, moved!);

  const hidden = prev.widgets.items.filter((w) => !authorizedIds.has(w.widgetId));
  return {
    ...prev,
    widgets: {
      items: [...nextAuthorized, ...hidden].map((w, idx) => ({ ...w, order: idx })),
    },
  };
}
