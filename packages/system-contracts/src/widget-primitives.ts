import { z } from 'zod';

/**
 * Unified desktop widget grid & size specification (macOS-aligned 3-size system).
 * - Small  (sm): 1×1 -> 164 × 164
 * - Medium (md): 2×1 -> 344 × 164
 * - Large  (lg): 2×2 -> 344 × 344
 * Formula: dimension = span * cellSize + (span - 1) * gap
 */
export const WIDGET_GRID_CELL_SIZE = 164;
export const WIDGET_GRID_GAP = 16;

export const WidgetSizeSchema = z.enum(['sm', 'md', 'lg']);
export type WidgetSize = z.infer<typeof WidgetSizeSchema>;

export interface WidgetSizeSpan {
  readonly columns: 1 | 2;
  readonly rows: 1 | 2;
}

export const WIDGET_SIZE_SPANS: Readonly<Record<WidgetSize, WidgetSizeSpan>> = {
  sm: { columns: 1, rows: 1 },
  md: { columns: 2, rows: 1 },
  lg: { columns: 2, rows: 2 },
};

export interface WidgetPixelDimensions {
  readonly columns: 1 | 2;
  readonly rows: 1 | 2;
  readonly width: number;
  readonly height: number;
}

export function getWidgetPixelSize(
  size: WidgetSize,
  cellSize = WIDGET_GRID_CELL_SIZE,
  gap = WIDGET_GRID_GAP
): WidgetPixelDimensions {
  const span = WIDGET_SIZE_SPANS[size];
  return {
    columns: span.columns,
    rows: span.rows,
    width: span.columns * cellSize + (span.columns - 1) * gap,
    height: span.rows * cellSize + (span.rows - 1) * gap,
  };
}

/**
 * Resolves a valid size for a widget definition, guaranteeing the returned size
 * always belongs to `allowedSizes` (falling back to `defaultSize` or first allowed).
 */
export function resolveWidgetSize(
  requestedSize: WidgetSize | undefined,
  allowedSizes: readonly WidgetSize[],
  defaultSize: WidgetSize
): WidgetSize {
  if (requestedSize && allowedSizes.includes(requestedSize)) {
    return requestedSize;
  }
  if (allowedSizes.includes(defaultSize)) {
    return defaultSize;
  }
  return allowedSizes[0] ?? defaultSize;
}

export const WidgetGridPositionSchema = z.object({
  x: z.number().int().min(0).max(32),
  y: z.number().int().min(0).max(64),
});
export type WidgetGridPosition = z.infer<typeof WidgetGridPositionSchema>;

export const AppWidgetRendererKindSchema = z.enum([
  'metric',
  'list',
  'timeline',
  'progress',
  'chart',
  'calendar',
  'file-list',
  'activity',
  'quick-actions',
]);
export type AppWidgetRendererKind = z.infer<typeof AppWidgetRendererKindSchema>;

export const WidgetRendererKindSchema = z.enum([
  'clock',
  'calendar',
  'metric',
  'list',
  'timeline',
  'progress',
  'chart',
  'file-list',
  'activity',
  'quick-actions',
]);
export type WidgetRendererKind = z.infer<typeof WidgetRendererKindSchema>;

export const WidgetViewConfigSchema = z.object({
  renderer: WidgetRendererKindSchema.optional(),
  maxItems: z.number().int().min(1).max(12).optional(),
  showOwner: z.boolean().optional(),
  showModifiedTime: z.boolean().optional(),
  showLocation: z.boolean().optional(),
  showMilestones: z.boolean().optional(),
  showBreakdown: z.boolean().optional(),
  showDetails: z.boolean().optional(),
});
export type WidgetViewConfig = z.infer<typeof WidgetViewConfigSchema>;

export const WidgetSizeViewsSchema = z.object({
  sm: WidgetViewConfigSchema.optional(),
  md: WidgetViewConfigSchema.optional(),
  lg: WidgetViewConfigSchema.optional(),
});
export type WidgetSizeViews = z.infer<typeof WidgetSizeViewsSchema>;

export const WidgetConfigValueSchema = z.union([
  z.string().max(128),
  z.number().finite(),
  z.boolean(),
]);
export type WidgetConfigValue = z.infer<typeof WidgetConfigValueSchema>;

export const WidgetInstanceConfigSchema = z
  .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/), WidgetConfigValueSchema)
  .refine((record) => Object.keys(record).length <= 16, 'Widget config supports at most 16 entries');
export type WidgetInstanceConfig = z.infer<typeof WidgetInstanceConfigSchema>;

export const WidgetConfigFieldOptionSchema = z.object({
  value: z.string().min(1).max(64),
  label: z.string().trim().min(1).max(60),
});
export type WidgetConfigFieldOption = z.infer<typeof WidgetConfigFieldOptionSchema>;

export const WidgetConfigFieldSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/),
  label: z.string().trim().min(1).max(40),
  type: z.enum(['text', 'select', 'boolean', 'number']),
  placeholder: z.string().max(80).optional(),
  description: z.string().max(120).optional(),
  required: z.boolean().optional(),
  defaultValue: WidgetConfigValueSchema.optional(),
  options: z.array(WidgetConfigFieldOptionSchema).max(24).optional(),
});
export type WidgetConfigField = z.infer<typeof WidgetConfigFieldSchema>;

/**
 * Produces a deterministic canonical config object (sorted keys, trimmed strings, omitted empty values)
 * for cache keys and query serialization.
 */
export function normalizeWidgetInstanceConfig(
  raw: Record<string, string | number | boolean> | undefined
): Record<string, string | number | boolean> {
  if (!raw) return {};
  const entries = Object.entries(raw)
    .filter(([key, value]) => {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(key)) return false;
      if (typeof value === 'string') return value.trim().length > 0;
      if (typeof value === 'number') return Number.isFinite(value);
      return typeof value === 'boolean';
    })
    .sort(([a], [b]) => a.localeCompare(b));

  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of entries.slice(0, 16)) {
    out[key] = typeof value === 'string' ? value.trim().slice(0, 128) : value;
  }
  return out;
}

export function serializeWidgetConfigParam(
  raw: Record<string, string | number | boolean> | undefined
): string | undefined {
  const normalized = normalizeWidgetInstanceConfig(raw);
  if (Object.keys(normalized).length === 0) return undefined;
  return JSON.stringify(normalized);
}

export function parseWidgetConfigParam(
  raw: string | undefined
): { ok: true; config: WidgetInstanceConfig } | { ok: false; error: string } {
  if (!raw || raw.trim().length === 0) {
    return { ok: true, config: {} };
  }
  if (raw.length > 2048) {
    return { ok: false, error: 'Widget config parameter exceeds maximum length' };
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Widget config parameter must be valid JSON' };
  }
  const parsed = WidgetInstanceConfigSchema.safeParse(decoded);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid widget config parameter' };
  }
  return { ok: true, config: normalizeWidgetInstanceConfig(parsed.data) };
}
