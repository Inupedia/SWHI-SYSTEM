import { z } from 'zod';
import { AppIdSchema, SafeRelativeRouteSchema, WidgetIdSchema } from './app.js';
import {
  WidgetConfigFieldSchema,
  WidgetRendererKindSchema,
  WidgetSizeSchema,
  WidgetSizeViewsSchema,
  type WidgetRendererKind,
} from './widget-primitives.js';

export { WidgetRendererKindSchema, type WidgetRendererKind };

export const WidgetActionSchema = z.object({
  appId: AppIdSchema,
  route: SafeRelativeRouteSchema,
});
export type WidgetAction = z.infer<typeof WidgetActionSchema>;

export const WidgetToneSchema = z.enum(['neutral', 'positive', 'warning', 'danger']);
export type WidgetTone = z.infer<typeof WidgetToneSchema>;

export const WidgetDefinitionSchema = z
  .object({
    id: WidgetIdSchema,
    source: z.union([z.literal('system'), AppIdSchema]),
    title: z.string().trim().min(1).max(60),
    description: z.string().trim().max(160).default(''),
    rendererKind: WidgetRendererKindSchema,
    allowedSizes: z.array(WidgetSizeSchema).min(1).max(3),
    defaultSize: WidgetSizeSchema,
    dataVersion: z.literal(1),
    /** Server-registered controlled provider key for backend-fetched widgets (never arbitrary external URL). */
    dataProviderKey: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/).optional(),
    refreshIntervalMs: z.number().int().min(5000).max(3_600_000).optional(),
    allowMultiple: z.boolean().optional(),
    views: WidgetSizeViewsSchema.optional(),
    configFields: z.array(WidgetConfigFieldSchema).max(8).optional(),
  })
  .superRefine((def, ctx) => {
    if (!def.allowedSizes.includes(def.defaultSize)) {
      ctx.addIssue({
        code: 'custom',
        path: ['defaultSize'],
        message: 'Widget defaultSize must be included in allowedSizes',
      });
    }
  });
export type WidgetDefinition = z.infer<typeof WidgetDefinitionSchema>;

export const WidgetCatalogResponseSchema = z.object({
  widgets: z.array(WidgetDefinitionSchema),
});
export type WidgetCatalogResponse = z.infer<typeof WidgetCatalogResponseSchema>;

export const WidgetDataQuerySchema = z.object({
  config: z.string().max(2048).optional(),
});
export type WidgetDataQuery = z.infer<typeof WidgetDataQuerySchema>;

export const WidgetDataResponseSchema = z.object({
  widgetId: WidgetIdSchema,
  source: z.union([z.literal('system'), AppIdSchema]),
  data: z.unknown(),
});
export type WidgetDataResponse = z.infer<typeof WidgetDataResponseSchema>;

export const WidgetSecondaryMetricSchema = z.object({
  label: z.string().min(1).max(32),
  value: z.string().min(1).max(32),
  tone: WidgetToneSchema.optional(),
});
export type WidgetSecondaryMetric = z.infer<typeof WidgetSecondaryMetricSchema>;

export const WidgetMetricDataSchema = z.object({
  kind: z.literal('metric'),
  headline: z.string().max(40),
  value: z.string().max(32),
  unit: z.string().max(16).optional(),
  delta: z.string().max(48).optional(),
  status: WidgetToneSchema.default('neutral'),
  secondaryMetrics: z.array(WidgetSecondaryMetricSchema).max(4).optional(),
  action: WidgetActionSchema.optional(),
  updatedAt: z.string().datetime(),
});
export type WidgetMetricData = z.infer<typeof WidgetMetricDataSchema>;

export const WidgetListItemSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(80),
  subtitle: z.string().max(120).optional(),
  badge: z.string().max(24).optional(),
  meta: z.string().max(48).optional(),
  tone: WidgetToneSchema.optional(),
  action: WidgetActionSchema.optional(),
});
export type WidgetListItem = z.infer<typeof WidgetListItemSchema>;

export const WidgetListDataSchema = z.object({
  kind: z.literal('list'),
  heading: z.string().max(48),
  totalCount: z.number().int().min(0).optional(),
  summary: z.string().max(80).optional(),
  items: z.array(WidgetListItemSchema).max(12),
  emptyText: z.string().max(80).default('暂无条目'),
  primaryAction: WidgetActionSchema.optional(),
  updatedAt: z.string().datetime(),
});
export type WidgetListData = z.infer<typeof WidgetListDataSchema>;

export const WidgetTimelineItemSchema = z.object({
  id: z.string().min(1).max(64),
  timeLabel: z.string().min(1).max(32),
  title: z.string().min(1).max(80),
  detail: z.string().max(120).optional(),
  state: z.enum(['done', 'active', 'upcoming']).default('upcoming'),
  action: WidgetActionSchema.optional(),
});
export type WidgetTimelineItem = z.infer<typeof WidgetTimelineItemSchema>;

export const WidgetTimelineDataSchema = z.object({
  kind: z.literal('timeline'),
  heading: z.string().max(48),
  summary: z.string().max(80).optional(),
  events: z.array(WidgetTimelineItemSchema).max(10),
  updatedAt: z.string().datetime(),
});
export type WidgetTimelineData = z.infer<typeof WidgetTimelineDataSchema>;

export const WidgetProgressBreakdownItemSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(48),
  percent: z.number().min(0).max(100),
  detail: z.string().max(64).optional(),
  status: WidgetToneSchema.default('neutral'),
});
export type WidgetProgressBreakdownItem = z.infer<typeof WidgetProgressBreakdownItemSchema>;

export const WidgetProgressMilestoneSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(64),
  dateLabel: z.string().min(1).max(32),
  done: z.boolean().default(false),
  overdue: z.boolean().default(false),
});
export type WidgetProgressMilestone = z.infer<typeof WidgetProgressMilestoneSchema>;

export const WidgetProgressDataSchema = z.object({
  kind: z.literal('progress'),
  heading: z.string().max(48),
  subject: z.string().max(80).optional(),
  percent: z.number().min(0).max(100),
  stage: z.string().max(48).optional(),
  summary: z.string().max(120).optional(),
  overdueCount: z.number().int().min(0).default(0),
  status: WidgetToneSchema.default('neutral'),
  action: WidgetActionSchema.optional(),
  breakdown: z.array(WidgetProgressBreakdownItemSchema).max(8).default([]),
  milestones: z.array(WidgetProgressMilestoneSchema).max(6).default([]),
  updatedAt: z.string().datetime(),
});
export type WidgetProgressData = z.infer<typeof WidgetProgressDataSchema>;

export const WidgetFileListItemSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  extension: z.string().max(16).default(''),
  locationLabel: z.string().max(48).optional(),
  ownerLabel: z.string().max(48).optional(),
  sizeLabel: z.string().max(24).optional(),
  modifiedLabel: z.string().max(32).optional(),
  action: WidgetActionSchema.optional(),
});
export type WidgetFileListItem = z.infer<typeof WidgetFileListItemSchema>;

export const WidgetFileListDataSchema = z.object({
  kind: z.literal('file-list'),
  heading: z.string().max(48),
  totalCount: z.number().int().min(0),
  summary: z.string().max(80).optional(),
  emptyText: z.string().max(80).default('暂无最近文件'),
  primaryAction: WidgetActionSchema.optional(),
  files: z.array(WidgetFileListItemSchema).max(10),
  updatedAt: z.string().datetime(),
});
export type WidgetFileListData = z.infer<typeof WidgetFileListDataSchema>;

export const WidgetChartPointSchema = z.object({
  label: z.string().min(1).max(24),
  value: z.number().finite(),
});
export type WidgetChartPoint = z.infer<typeof WidgetChartPointSchema>;

export const WidgetChartDataSchema = z.object({
  kind: z.literal('chart'),
  heading: z.string().max(48),
  value: z.string().max(32),
  unit: z.string().max(16).optional(),
  delta: z.string().max(48).optional(),
  status: WidgetToneSchema.default('neutral'),
  chartType: z.enum(['line', 'bar']).default('line'),
  points: z.array(WidgetChartPointSchema).min(2).max(24),
  action: WidgetActionSchema.optional(),
  updatedAt: z.string().datetime(),
});
export type WidgetChartData = z.infer<typeof WidgetChartDataSchema>;

export const WidgetActivityItemSchema = z.object({
  id: z.string().min(1).max(64),
  actor: z.string().min(1).max(40),
  title: z.string().min(1).max(80),
  detail: z.string().max(120).optional(),
  timeLabel: z.string().min(1).max(32),
  tag: z.string().max(24).optional(),
  tone: WidgetToneSchema.optional(),
  action: WidgetActionSchema.optional(),
});
export type WidgetActivityItem = z.infer<typeof WidgetActivityItemSchema>;

export const WidgetActivityDataSchema = z.object({
  kind: z.literal('activity'),
  heading: z.string().max(48),
  totalCount: z.number().int().min(0).optional(),
  emptyText: z.string().max(80).default('暂无动态'),
  primaryAction: WidgetActionSchema.optional(),
  items: z.array(WidgetActivityItemSchema).max(10),
  updatedAt: z.string().datetime(),
});
export type WidgetActivityData = z.infer<typeof WidgetActivityDataSchema>;

export const WidgetQuickActionItemSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(32),
  description: z.string().max(64).optional(),
  badge: z.string().max(20).optional(),
  action: WidgetActionSchema,
});
export type WidgetQuickActionItem = z.infer<typeof WidgetQuickActionItemSchema>;

export const WidgetQuickActionsDataSchema = z.object({
  kind: z.literal('quick-actions'),
  heading: z.string().max(48),
  summary: z.string().max(80).optional(),
  actions: z.array(WidgetQuickActionItemSchema).min(1).max(6),
  updatedAt: z.string().datetime(),
});
export type WidgetQuickActionsData = z.infer<typeof WidgetQuickActionsDataSchema>;

export const WidgetDataSchema = z.discriminatedUnion('kind', [
  WidgetMetricDataSchema,
  WidgetListDataSchema,
  WidgetTimelineDataSchema,
  WidgetProgressDataSchema,
  WidgetFileListDataSchema,
  WidgetChartDataSchema,
  WidgetActivityDataSchema,
  WidgetQuickActionsDataSchema,
]);
export type WidgetData = z.infer<typeof WidgetDataSchema>;
