import {
  resolveWidgetSize,
  type UserPreferences,
  type WidgetDefinition,
  type WidgetLayoutItem,
  type WidgetSize,
} from '@swhi/system-contracts';
import {
  createWidgetGridConfig,
  findFirstAvailablePosition,
  normalizeWidgetLayout,
  resolveWidgetPlacement,
  toPersistedWidgetItems,
} from '@swhi/system-core';

export interface ActiveWidgetEntry {
  item: WidgetLayoutItem;
  def: WidgetDefinition;
}

/**
 * Returns currently enabled, authorized widgets sorted in deterministic order.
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
  const grid = createWidgetGridConfig();
  const byId = new Map(catalog.map((d) => [d.id, d]));
  const currentPlaced = normalizeWidgetLayout(
    prev.widgets.items.filter((w) => byId.has(w.widgetId)),
    {
      grid,
      resolveSize: (item) => {
        const d = byId.get(item.widgetId);
        return d ? resolveWidgetSize(item.size, d.allowedSizes, d.defaultSize) : item.size;
      },
    }
  );
  const pos = findFirstAvailablePosition(
    def.defaultSize,
    currentPlaced,
    grid.columns,
    grid.preferredMaxRows
  );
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
          position: pos,
          config: {},
        },
      ],
    },
  };
}

/**
 * Keyboard-accessible alternative to pointer drag-and-drop in `WidgetBoard`.
 * Moves an active authorized widget one position earlier (`up`) or later (`down`),
 * swapping 2D coordinates when present while preserving hidden/unauthorized items at the tail.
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
  const current = nextAuthorized[index]!;
  const neighbor = nextAuthorized[targetIndex]!;
  const currentPos = current.position;
  const neighborPos = neighbor.position;
  nextAuthorized[index] = neighborPos ? { ...neighbor, position: currentPos } : neighbor;
  nextAuthorized[targetIndex] = currentPos ? { ...current, position: neighborPos } : current;

  const hidden = prev.widgets.items.filter((w) => !authorizedIds.has(w.widgetId));
  return {
    ...prev,
    widgets: {
      items: [...nextAuthorized, ...hidden].map((w, idx) => ({ ...w, order: idx })),
    },
  };
}

/**
 * Resizes an active widget instance in preferences and resolves any resulting 2D grid collisions.
 */
export function resizeWidgetPreference(
  prev: UserPreferences,
  catalog: readonly WidgetDefinition[],
  instanceId: string,
  nextSize: WidgetSize
): UserPreferences {
  const byId = new Map(catalog.map((def) => [def.id, def]));
  const visible = prev.widgets.items.filter((w) => byId.has(w.widgetId));
  const hidden = prev.widgets.items.filter((w) => !byId.has(w.widgetId));
  const grid = createWidgetGridConfig();

  const placed = normalizeWidgetLayout(visible, {
    grid,
    resolveSize: (item) => {
      const def = byId.get(item.widgetId);
      return def ? resolveWidgetSize(item.size, def.allowedSizes, def.defaultSize) : item.size;
    },
  });

  const target = placed.find((p) => p.item.instanceId === instanceId);
  if (!target) return prev;
  const def = byId.get(target.item.widgetId);
  if (!def) return prev;
  const validSize = resolveWidgetSize(nextSize, def.allowedSizes, def.defaultSize);
  if (validSize === target.size) return prev;

  const nextPlaced = resolveWidgetPlacement({
    placed,
    item: { ...target.item, size: validSize },
    targetPosition: target.position,
    size: validSize,
    grid,
  });
  const persistedVisible = toPersistedWidgetItems(nextPlaced);
  return {
    ...prev,
    widgets: {
      items: [
        ...persistedVisible,
        ...hidden.map((entry, idx) => ({ ...entry, order: persistedVisible.length + idx })),
      ],
    },
  };
}
