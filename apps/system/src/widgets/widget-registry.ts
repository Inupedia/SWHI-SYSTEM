import { WidgetDataSchema, type WidgetData, type WidgetDefinition } from '@swhi/system-contracts';

export function validateWidgetData(
  raw: unknown
): { ok: true; data: WidgetData } | { ok: false; error: string } {
  const parsed = WidgetDataSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Widget 数据格式不符合受控契约',
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * Fallback local-only built-in widgets before server catalog arrives (never includes third-party/business widgets).
 */
export const LOCAL_FALLBACK_WIDGETS: readonly WidgetDefinition[] = [
  {
    id: 'system.clock',
    source: 'system',
    title: '系统时钟',
    description: '按企业配置时区呈现实时时钟与日期',
    rendererKind: 'clock',
    allowedSizes: ['sm', 'md', 'lg'],
    defaultSize: 'sm',
    dataVersion: 1,
  },
  {
    id: 'system.calendar',
    source: 'system',
    title: '企业日历',
    description: '支持今日卡片、本周安排与完整月历三种尺寸视图',
    rendererKind: 'calendar',
    allowedSizes: ['sm', 'md', 'lg'],
    defaultSize: 'sm',
    dataVersion: 1,
  },
];

/**
 * Resolves the authoritative widget catalog from server-authorized definitions (system + granted app widgets).
 */
export function resolveEffectiveWidgetCatalog(
  serverCatalog: readonly WidgetDefinition[]
): readonly WidgetDefinition[] {
  return serverCatalog.length > 0 ? serverCatalog : LOCAL_FALLBACK_WIDGETS;
}
