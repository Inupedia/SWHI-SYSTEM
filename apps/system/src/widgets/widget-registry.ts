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

export const WIDGET_CATALOG: readonly WidgetDefinition[] = [
  {
    id: 'system.clock',
    source: 'system',
    title: '系统时钟',
    description: '按企业配置时区呈现实时时钟与日期',
    rendererKind: 'clock',
    allowedSizes: ['sm', 'md'],
    defaultSize: 'sm',
    dataVersion: 1,
  },
  {
    id: 'system.calendar',
    source: 'system',
    title: '月历视图',
    description: '当月公历日期与今日高亮',
    rendererKind: 'calendar',
    allowedSizes: ['sm', 'md'],
    defaultSize: 'sm',
    dataVersion: 1,
  },
  {
    id: 'system.workspace-metric',
    source: 'system',
    title: '工作空间概览（标准指标）',
    description: '基于标准 metric renderer 展示已授权应用与活跃窗口计数',
    rendererKind: 'metric',
    allowedSizes: ['sm', 'md'],
    defaultSize: 'sm',
    dataVersion: 1,
  },
  {
    id: 'system.recent-notifications',
    source: 'system',
    title: '最新通知摘要（标准列表）',
    description: '基于标准 list renderer 展示本人真实未读与近期通知',
    rendererKind: 'list',
    allowedSizes: ['md', 'lg'],
    defaultSize: 'md',
    dataVersion: 1,
  },
  {
    id: 'system.session-timeline',
    source: 'system',
    title: '系统状态时间线（标准时间线）',
    description: '基于标准 timeline renderer 展示当前会话与同步状态',
    rendererKind: 'timeline',
    allowedSizes: ['md', 'lg'],
    defaultSize: 'md',
    dataVersion: 1,
  },
];
