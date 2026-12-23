import type { Pool } from 'pg';
import type { TodoItem, WidgetDefinition, WidgetListData, WidgetTone } from '@swhi/system-contracts';
import type { TodoAggregatorService } from '../todos/todo-routes.js';
import type { ServerWidgetDataProvider } from './widget-routes.js';

export const SYSTEM_TODOS_WIDGET_DEFINITION: WidgetDefinition = {
  id: 'system.todos',
  source: 'system',
  title: '我的待办',
  description: '聚合消息协作与业务待办任务，实时展示截止状态并支持一键跳转',
  rendererKind: 'list',
  allowedSizes: ['sm', 'md', 'lg'],
  defaultSize: 'md',
  dataVersion: 1,
  dataProviderKey: 'system.todos',
  refreshIntervalMs: 30_000,
  views: {
    sm: { renderer: 'metric' },
    md: { maxItems: 4 },
    lg: { maxItems: 7, showDetails: true },
  },
};

const PRIORITY_RANK: Record<TodoItem['priority'], number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
};

function toDayKey(date: Date, timeZone: string): string {
  return date.toLocaleDateString('en-CA', { timeZone });
}

function classifyDueState(
  dueAt: string | null | undefined,
  now: Date,
  timeZone: string
): { overdue: boolean; dueToday: boolean; label: string | null; dueMs: number } {
  if (!dueAt) return { overdue: false, dueToday: false, label: null, dueMs: Number.POSITIVE_INFINITY };
  const due = new Date(dueAt);
  const dueMs = due.getTime();
  if (Number.isNaN(dueMs)) {
    return { overdue: false, dueToday: false, label: null, dueMs: Number.POSITIVE_INFINITY };
  }
  const todayKey = toDayKey(now, timeZone);
  const dueKey = toDayKey(due, timeZone);
  const overdue = dueKey < todayKey;
  const dueToday = dueKey === todayKey;
  const dateLabel = due.toLocaleDateString('zh-CN', {
    timeZone,
    month: 'numeric',
    day: 'numeric',
  });
  return {
    overdue,
    dueToday,
    label: overdue ? `${dateLabel} 逾期` : dueToday ? '今日截止' : `${dateLabel} 截止`,
    dueMs,
  };
}

export function createSystemTodosWidgetProvider(
  pool: Pool,
  todoAggregator?: TodoAggregatorService,
  timeZone = 'Asia/Shanghai'
): ServerWidgetDataProvider {
  return async ({ userId, userLogin, userRoles, signal }): Promise<WidgetListData> => {
    const now = new Date();
    if (!todoAggregator) {
      return {
        kind: 'list',
        heading: '我的待办',
        totalCount: 0,
        summary: '暂无待办事项',
        emptyText: '当前没有待处理的协作或业务待办',
        items: [],
        updatedAt: now.toISOString(),
      };
    }

    const grantRes = await pool.query<{ app_id: string }>(
      `SELECT g.app_id
       FROM app_grants g
       INNER JOIN apps a ON a.id = g.app_id
       WHERE g.user_id = $1 AND a.enabled = true`,
      [userId]
    );
    const grantedAppIds = new Set(grantRes.rows.map((r) => r.app_id));

    const result = await todoAggregator.aggregateForUser({
      userId,
      userLogin,
      userRoles,
      grantedAppIds,
      status: 'open',
      limit: 30,
      signal,
    });

    const enriched = result.items.map((item) => ({
      item,
      due: classifyDueState(item.dueAt, now, timeZone),
    }));

    enriched.sort((a, b) => {
      if (a.due.overdue !== b.due.overdue) return a.due.overdue ? -1 : 1;
      if (a.due.dueMs !== b.due.dueMs) return a.due.dueMs - b.due.dueMs;
      const pDiff = PRIORITY_RANK[a.item.priority] - PRIORITY_RANK[b.item.priority];
      if (pDiff !== 0) return pDiff;
      return Date.parse(b.item.updatedAt) - Date.parse(a.item.updatedAt);
    });

    const totalCount = enriched.length;
    const overdueCount = enriched.filter((e) => e.due.overdue).length;
    const dueTodayCount = enriched.filter((e) => e.due.dueToday).length;

    const summary =
      totalCount === 0
        ? '今日无待办，保持高效'
        : overdueCount > 0
          ? `${overdueCount} 项已逾期 · 共 ${totalCount} 项待办`
          : dueTodayCount > 0
            ? `${dueTodayCount} 项今日截止 · 共 ${totalCount} 项待办`
            : `共 ${totalCount} 项待处理待办`;

    const listItems = enriched.slice(0, 8).map(({ item, due }) => {
      let badge: string | undefined;
      let tone: WidgetTone = 'neutral';
      if (due.overdue) {
        badge = '已逾期';
        tone = 'danger';
      } else if (due.dueToday) {
        badge = '今日';
        tone = 'warning';
      } else if (item.priority === 'urgent') {
        badge = '紧急';
        tone = 'danger';
      } else if (item.priority === 'high') {
        badge = '高优';
        tone = 'warning';
      } else if (item.status === 'in_progress') {
        badge = '进行中';
        tone = 'positive';
      }

      const subtitle = due.label ? `${item.sourceLabel} · ${due.label}` : item.sourceLabel;
      const action = grantedAppIds.has(item.deepLink.appId) ? item.deepLink : undefined;

      return {
        id: item.id,
        title: item.title,
        subtitle,
        ...(badge ? { badge } : {}),
        tone,
        ...(action ? { action } : {}),
      };
    });

    return {
      kind: 'list',
      heading: '我的待办',
      totalCount,
      summary,
      emptyText: '暂无待办事项，可在聊天中使用 /todo 快速创建',
      ...(listItems[0]?.action ? { primaryAction: listItems[0].action } : {}),
      items: listItems,
      updatedAt: result.fetchedAt,
    };
  };
}
