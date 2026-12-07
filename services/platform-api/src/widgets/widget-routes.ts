import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  AppManifestSchema,
  WidgetCatalogResponseSchema,
  WidgetDataResponseSchema,
  WidgetDataSchema,
  type WidgetData,
  type WidgetDefinition,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';

export interface WidgetProviderContext {
  userId: string;
  widgetId: string;
  sourceAppId: string;
  pool: Pool;
}

export type ServerWidgetDataProvider = (ctx: WidgetProviderContext) => Promise<WidgetData>;

export const BUILTIN_SYSTEM_WIDGETS: readonly WidgetDefinition[] = [
  {
    id: 'system.clock',
    source: 'system',
    title: '系统时钟',
    description: '按企业工作时区实时显示当前时间与日期',
    rendererKind: 'clock',
    allowedSizes: ['sm'],
    defaultSize: 'sm',
    dataVersion: 1,
  },
  {
    id: 'system.calendar',
    source: 'system',
    title: '企业月历',
    description: '查看当月日历与今日高亮标记',
    rendererKind: 'calendar',
    allowedSizes: ['sm'],
    defaultSize: 'sm',
    dataVersion: 1,
  },
  {
    id: 'system.workspace-metric',
    source: 'system',
    title: '工作空间概览',
    description: '实时展示当前账号已授权应用与未读通知指标',
    rendererKind: 'metric',
    allowedSizes: ['sm', 'md'],
    defaultSize: 'sm',
    dataVersion: 1,
    dataProviderKey: 'system.workspace-metric',
    refreshIntervalMs: 30_000,
  },
  {
    id: 'system.recent-notifications',
    source: 'system',
    title: '近期通知',
    description: '汇总最新持久化系统与应用通知并支持一键跳转',
    rendererKind: 'list',
    allowedSizes: ['md'],
    defaultSize: 'md',
    dataVersion: 1,
    dataProviderKey: 'system.recent-notifications',
    refreshIntervalMs: 30_000,
  },
  {
    id: 'system.session-timeline',
    source: 'system',
    title: '工作空间状态',
    description: '展示会话同步状态与平台服务连接健康度',
    rendererKind: 'timeline',
    allowedSizes: ['md'],
    defaultSize: 'md',
    dataVersion: 1,
    dataProviderKey: 'system.session-timeline',
    refreshIntervalMs: 60_000,
  },
];

export class ServerWidgetProviderRegistry {
  private readonly providers = new Map<string, ServerWidgetDataProvider>();

  register(providerKey: string, handler: ServerWidgetDataProvider): void {
    this.providers.set(providerKey, handler);
  }

  get(providerKey: string): ServerWidgetDataProvider | undefined {
    return this.providers.get(providerKey);
  }
}

export function createDefaultWidgetProviderRegistry(): ServerWidgetProviderRegistry {
  const registry = new ServerWidgetProviderRegistry();

  registry.register('system.workspace-metric', async ({ userId, pool }) => {
    const [appsRes, unreadRes] = await Promise.all([
      pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM app_grants g
         INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1 AND a.enabled = true`,
        [userId]
      ),
      pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM notifications WHERE user_id = $1 AND read_at IS NULL`,
        [userId]
      ),
    ]);
    const grantedCount = Number(appsRes.rows[0]?.cnt ?? 0);
    const unreadCount = Number(unreadRes.rows[0]?.cnt ?? 0);
    return {
      kind: 'metric',
      headline: '已授权业务应用',
      value: String(grantedCount),
      unit: '个应用',
      delta: `未读通知 ${unreadCount} 条`,
      status: grantedCount > 0 ? 'positive' : 'neutral',
      updatedAt: new Date().toISOString(),
    };
  });

  registry.register('system.recent-notifications', async ({ userId, pool }) => {
    const res = await pool.query<{
      id: string;
      title: string;
      source_label: string;
      read_at: Date | null;
      action: { kind?: string; appId?: string; route?: string } | null;
    }>(
      `SELECT id, title, source_label, read_at, action
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 4`,
      [userId]
    );
    return {
      kind: 'list',
      heading: '近期通知',
      emptyText: '暂无新通知',
      items: res.rows.map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: r.source_label,
        badge: r.read_at ? undefined : '未读',
        action:
          r.action?.kind === 'open-app' && r.action.appId && r.action.route
            ? { appId: r.action.appId, route: r.action.route }
            : undefined,
      })),
      updatedAt: new Date().toISOString(),
    };
  });

  registry.register('system.session-timeline', async ({ userId, pool }) => {
    const [grantRes, notifRes] = await Promise.all([
      pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM app_grants g INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1 AND a.enabled = true`,
        [userId]
      ),
      pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM notifications WHERE user_id = $1`,
        [userId]
      ),
    ]);
    return {
      kind: 'timeline',
      heading: '工作空间状态',
      events: [
        {
          id: 'tl-api',
          timeLabel: '正常',
          title: '平台服务连接',
          detail: '后端受控数据源已就绪',
          state: 'done',
        },
        {
          id: 'tl-catalog',
          timeLabel: `${grantRes.rows[0]?.cnt ?? '0'} 项`,
          title: '授权应用目录',
          detail: '按最小权限实时同步',
          state: 'active',
        },
        {
          id: 'tl-notif',
          timeLabel: `${notifRes.rows[0]?.cnt ?? '0'} 条`,
          title: '持久化消息记录',
          detail: '与业务待办独立隔离',
          state: 'done',
        },
      ],
      updatedAt: new Date().toISOString(),
    };
  });

  // Generic controlled per-app metric provider: any authorized business app whose manifest
  // declares dataProviderKey = 'app.notification-summary' can surface live backend metrics
  // on the desktop widget board without opening its iframe window (P1-02).
  registry.register('app.notification-summary', async ({ userId, sourceAppId, pool }) => {
    const res = await pool.query<{ cnt: string; unread: string }>(
      `SELECT COUNT(*)::text AS cnt,
              COUNT(*) FILTER (WHERE read_at IS NULL)::text AS unread
       FROM notifications
       WHERE user_id = $1 AND source_app_id = $2`,
      [userId, sourceAppId]
    );
    const total = res.rows[0]?.cnt ?? '0';
    const unread = res.rows[0]?.unread ?? '0';
    return {
      kind: 'metric',
      headline: '应用消息概览',
      value: total,
      unit: '条应用通知',
      delta: `未读 ${unread} 条 · 后端受控拉取`,
      status: Number(unread) > 0 ? 'warning' : 'positive',
      updatedAt: new Date().toISOString(),
    };
  });

  return registry;
}

const PROVIDER_TIMEOUT_MS = 5_000;

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Widget data provider timed out')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function registerWidgetRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  providerRegistry: ServerWidgetProviderRegistry
): void {
  async function loadAuthorizedWidgetsForUser(userId: string): Promise<WidgetDefinition[]> {
    const res = await pool.query<{ id: string; manifest: unknown }>(
      `SELECT a.id, a.manifest
       FROM app_grants g
       INNER JOIN apps a ON a.id = g.app_id
       WHERE g.user_id = $1 AND a.enabled = true
       ORDER BY a.id ASC`,
      [userId]
    );

    const dynamicWidgets: WidgetDefinition[] = [];
    for (const row of res.rows) {
      const parsed = AppManifestSchema.safeParse(row.manifest);
      if (!parsed.success) continue;
      for (const decl of parsed.data.widgets) {
        dynamicWidgets.push({
          id: decl.id,
          source: parsed.data.id,
          title: decl.title,
          description: decl.description,
          rendererKind: decl.rendererKind,
          allowedSizes: decl.allowedSizes,
          defaultSize: decl.defaultSize,
          dataVersion: 1,
          dataProviderKey: decl.dataProviderKey,
          refreshIntervalMs: decl.refreshIntervalMs,
        });
      }
    }

    return [...BUILTIN_SYSTEM_WIDGETS, ...dynamicWidgets];
  }

  app.get('/api/v1/me/widgets/catalog', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, false);
    if (!session) return;

    const widgets = await loadAuthorizedWidgetsForUser(session.userId);
    return reply.code(200).send(WidgetCatalogResponseSchema.parse({ widgets }));
  });

  app.get('/api/v1/me/widgets/:widgetId/data', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, false);
    if (!session) return;

    const widgetId = (request.params as { widgetId?: string }).widgetId ?? '';
    const authorized = await loadAuthorizedWidgetsForUser(session.userId);
    const widget = authorized.find((w) => w.id === widgetId);
    if (!widget) {
      return sendApiError(reply, 404, 'WIDGET_NOT_AUTHORIZED', '小组件未授权或不存在', request.id);
    }

    if (!widget.dataProviderKey) {
      return sendApiError(reply, 400, 'WIDGET_NO_DATA_PROVIDER', '该小组件为纯本地系统组件', request.id);
    }

    const provider = providerRegistry.get(widget.dataProviderKey);
    if (!provider) {
      return sendApiError(
        reply,
        502,
        'WIDGET_PROVIDER_UNAVAILABLE',
        `受控数据源 "${widget.dataProviderKey}" 未注册`,
        request.id
      );
    }

    try {
      const rawData = await runWithTimeout(
        provider({
          userId: session.userId,
          widgetId: widget.id,
          sourceAppId: widget.source,
          pool,
        }),
        PROVIDER_TIMEOUT_MS
      );
      const validated = WidgetDataSchema.safeParse(rawData);
      if (!validated.success) {
        return sendApiError(reply, 502, 'WIDGET_DATA_INVALID', '小组件数据源返回格式非法', request.id);
      }

      return reply.code(200).send(
        WidgetDataResponseSchema.parse({
          widgetId: widget.id,
          source: widget.source,
          data: validated.data,
        })
      );
    } catch {
      return sendApiError(reply, 504, 'WIDGET_PROVIDER_FAILED', '小组件数据拉取失败或超时', request.id);
    }
  });
}
