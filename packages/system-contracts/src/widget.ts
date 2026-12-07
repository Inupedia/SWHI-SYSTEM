import { z } from 'zod';
import { AppIdSchema, SafeRelativeRouteSchema } from './app.js';
import { WidgetSizeSchema } from './preferences.js';

export const WidgetRendererKindSchema = z.enum(['clock', 'calendar', 'metric', 'list', 'timeline']);
export type WidgetRendererKind = z.infer<typeof WidgetRendererKindSchema>;

export const WidgetDefinitionSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
  source: z.union([z.literal('system'), AppIdSchema]),
  title: z.string().trim().min(1).max(60),
  description: z.string().trim().max(160).default(''),
  rendererKind: WidgetRendererKindSchema,
  allowedSizes: z.array(WidgetSizeSchema).min(1),
  defaultSize: WidgetSizeSchema,
  dataVersion: z.literal(1),
  /** Server-registered controlled provider key for backend-fetched widgets (never arbitrary external URL). */
  dataProviderKey: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/).optional(),
  refreshIntervalMs: z.number().int().min(5000).max(3_600_000).optional(),
});
export type WidgetDefinition = z.infer<typeof WidgetDefinitionSchema>;

export const WidgetCatalogResponseSchema = z.object({
  widgets: z.array(WidgetDefinitionSchema),
});
export type WidgetCatalogResponse = z.infer<typeof WidgetCatalogResponseSchema>;

export const WidgetDataResponseSchema = z.object({
  widgetId: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
  source: z.union([z.literal('system'), AppIdSchema]),
  data: z.unknown(),
});
export type WidgetDataResponse = z.infer<typeof WidgetDataResponseSchema>;

export const WidgetMetricDataSchema = z.object({
  kind: z.literal('metric'),
  headline: z.string().max(40),
  value: z.string().max(32),
  unit: z.string().max(16).optional(),
  delta: z.string().max(32).optional(),
  status: z.enum(['neutral', 'positive', 'warning', 'danger']).default('neutral'),
  updatedAt: z.string().datetime(),
});

export const WidgetListItemSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(80),
  subtitle: z.string().max(120).optional(),
  badge: z.string().max(24).optional(),
  action: z
    .object({
      appId: AppIdSchema,
      route: SafeRelativeRouteSchema,
    })
    .optional(),
});

export const WidgetListDataSchema = z.object({
  kind: z.literal('list'),
  heading: z.string().max(48),
  items: z.array(WidgetListItemSchema).max(8),
  emptyText: z.string().max(80).default('暂无条目'),
  updatedAt: z.string().datetime(),
});

export const WidgetTimelineItemSchema = z.object({
  id: z.string().min(1).max(64),
  timeLabel: z.string().min(1).max(32),
  title: z.string().min(1).max(80),
  detail: z.string().max(120).optional(),
  state: z.enum(['done', 'active', 'upcoming']).default('upcoming'),
});

export const WidgetTimelineDataSchema = z.object({
  kind: z.literal('timeline'),
  heading: z.string().max(48),
  events: z.array(WidgetTimelineItemSchema).max(6),
  updatedAt: z.string().datetime(),
});

export const WidgetDataSchema = z.discriminatedUnion('kind', [
  WidgetMetricDataSchema,
  WidgetListDataSchema,
  WidgetTimelineDataSchema,
]);
export type WidgetData = z.infer<typeof WidgetDataSchema>;
