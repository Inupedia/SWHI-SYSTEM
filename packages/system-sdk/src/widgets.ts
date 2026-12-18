import {
  AppIdSchema,
  AppWidgetDeclarationSchema,
  AppWidgetRendererKindSchema,
  WIDGET_GRID_CELL_SIZE,
  WIDGET_GRID_GAP,
  WIDGET_SIZE_SPANS,
  WidgetDataSchema,
  getWidgetPixelSize,
  isAppWidgetId,
  resolveWidgetSize,
  type AppId,
  type AppWidgetDeclaration,
  type AppWidgetRendererKind,
  type WidgetAction,
  type WidgetActivityData,
  type WidgetChartData,
  type WidgetConfigField,
  type WidgetData,
  type WidgetDefinition,
  type WidgetFileListData,
  type WidgetListData,
  type WidgetMetricData,
  type WidgetProgressData,
  type WidgetQuickActionsData,
  type WidgetRendererKind,
  type WidgetSize,
  type WidgetSizeViews,
  type WidgetTimelineData,
  type WidgetViewConfig,
} from '@swhi/system-contracts';

export {
  AppWidgetDeclarationSchema,
  AppWidgetRendererKindSchema,
  WIDGET_GRID_CELL_SIZE,
  WIDGET_GRID_GAP,
  WIDGET_SIZE_SPANS,
  WidgetDataSchema,
  getWidgetPixelSize,
  isAppWidgetId,
  resolveWidgetSize,
  type AppWidgetDeclaration,
  type AppWidgetRendererKind,
  type WidgetAction,
  type WidgetActivityData,
  type WidgetChartData,
  type WidgetConfigField,
  type WidgetData,
  type WidgetDefinition,
  type WidgetFileListData,
  type WidgetListData,
  type WidgetMetricData,
  type WidgetProgressData,
  type WidgetQuickActionsData,
  type WidgetRendererKind,
  type WidgetSize,
  type WidgetSizeViews,
  type WidgetTimelineData,
  type WidgetViewConfig,
};

export interface DefineWidgetInput {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  /** Canonical data renderer kind returned by the backend provider. Inferred from `views` if omitted. */
  readonly rendererKind?: AppWidgetRendererKind;
  /** Ergonomic alias for `rendererKind`. */
  readonly renderer?: AppWidgetRendererKind;
  /** Supported desktop sizes (`sm` 1×1, `md` 2×1, `lg` 2×2). Ergonomic alias for `allowedSizes`. */
  readonly supportedSizes?: readonly WidgetSize[];
  /** Canonical manifest field name; accepted interchangeably with `supportedSizes`. */
  readonly allowedSizes?: readonly WidgetSize[];
  readonly defaultSize?: WidgetSize;
  /** Controlled server provider key. Ergonomic alias for `dataProviderKey`. */
  readonly provider?: string;
  /** Canonical manifest field name; accepted interchangeably with `provider`. */
  readonly dataProviderKey?: string;
  /** Refresh interval in milliseconds. Ergonomic alias for `refreshIntervalMs`. */
  readonly refreshInterval?: number;
  /** Canonical manifest field name; accepted interchangeably with `refreshInterval`. */
  readonly refreshIntervalMs?: number;
  /** Allow placing multiple independently-configured instances of this widget on the desktop. */
  readonly allowMultiple?: boolean;
  /** Per-size information density & presentation options (`sm` / `md` / `lg`). */
  readonly views?: WidgetSizeViews;
  /** Declarative instance configuration schema editable in the desktop widget config dialog. */
  readonly configFields?: readonly WidgetConfigField[];
}

const RENDERER_RICHNESS_ORDER: readonly AppWidgetRendererKind[] = [
  'file-list',
  'progress',
  'chart',
  'calendar',
  'activity',
  'quick-actions',
  'timeline',
  'list',
  'metric',
];

function inferRendererKind(input: DefineWidgetInput): AppWidgetRendererKind {
  const explicit = input.rendererKind ?? input.renderer;
  if (explicit) return explicit;

  const candidates: AppWidgetRendererKind[] = [];
  for (const size of ['lg', 'md', 'sm'] as const) {
    const viewRenderer = input.views?.[size]?.renderer;
    if (viewRenderer && AppWidgetRendererKindSchema.safeParse(viewRenderer).success) {
      candidates.push(viewRenderer as AppWidgetRendererKind);
    }
  }

  for (const preferred of RENDERER_RICHNESS_ORDER) {
    if (candidates.includes(preferred)) {
      return preferred;
    }
  }

  return 'metric';
}

function deduplicateSizes(sizes: readonly WidgetSize[]): WidgetSize[] {
  const seen = new Set<WidgetSize>();
  const out: WidgetSize[] = [];
  for (const size of sizes) {
    if (!seen.has(size)) {
      seen.add(size);
      out.push(size);
    }
  }
  return out;
}

/**
 * Validates and normalizes a declarative desktop widget definition into a frozen
 * `AppWidgetDeclaration` ready for `AppManifest.widgets[]`.
 */
export function defineWidget(input: DefineWidgetInput): Readonly<AppWidgetDeclaration> {
  const rawSizes = input.supportedSizes ?? input.allowedSizes ?? ['sm'];
  const allowedSizes = deduplicateSizes(rawSizes);
  const defaultSize = input.defaultSize ?? allowedSizes[0] ?? 'sm';
  const dataProviderKey = input.provider ?? input.dataProviderKey ?? '';
  const refreshIntervalMs = input.refreshInterval ?? input.refreshIntervalMs ?? 60_000;
  const rendererKind = inferRendererKind(input);

  const parsed = AppWidgetDeclarationSchema.parse({
    id: input.id,
    title: input.title,
    description: input.description ?? '',
    rendererKind,
    allowedSizes,
    defaultSize,
    dataProviderKey,
    refreshIntervalMs,
    ...(input.allowMultiple !== undefined ? { allowMultiple: input.allowMultiple } : {}),
    ...(input.views !== undefined ? { views: input.views } : {}),
    ...(input.configFields !== undefined ? { configFields: [...input.configFields] } : {}),
  });

  return Object.freeze({
    ...parsed,
    allowedSizes: Object.freeze([...parsed.allowedSizes]) as WidgetSize[],
    ...(parsed.views ? { views: Object.freeze({ ...parsed.views }) } : {}),
    ...(parsed.configFields
      ? { configFields: Object.freeze(parsed.configFields.map((f) => Object.freeze({ ...f }))) as WidgetConfigField[] }
      : {}),
  });
}

/**
 * Validates a list of widget declarations belonging to a specific app, enforcing:
 * - Valid `<appId>.<localName>` widget ID namespace
 * - Unique widget IDs within the app
 * - Max 6 widgets per app manifest
 */
export function defineAppWidgets(
  appId: AppId,
  widgets: readonly DefineWidgetInput[]
): ReadonlyArray<Readonly<AppWidgetDeclaration>> {
  const validAppId = AppIdSchema.parse(appId);
  const seen = new Set<string>();
  const declarations: Readonly<AppWidgetDeclaration>[] = [];

  for (const raw of widgets) {
    const decl = defineWidget(raw);
    if (!isAppWidgetId(validAppId, decl.id)) {
      throw new Error(
        `Widget "${decl.id}" must be namespaced under "${validAppId}.<name>" (lowercase alphanumeric, "_" or "-")`
      );
    }
    if (seen.has(decl.id)) {
      throw new Error(`Duplicate widget declaration id "${decl.id}" in app "${validAppId}"`);
    }
    seen.add(decl.id);
    declarations.push(decl);
  }

  if (declarations.length > 6) {
    throw new Error(`App "${validAppId}" declares ${declarations.length} widgets (max 6 allowed)`);
  }

  return Object.freeze(declarations);
}
