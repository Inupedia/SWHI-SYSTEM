import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import {
  AppManifestSchema,
  WidgetDataSchema,
  isAppWidgetId,
  parseWidgetConfigParam,
  type WidgetAction,
  type WidgetData,
  type WidgetDefinition,
  type WidgetInstanceConfig,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ProviderRunner, whileClientConnected } from '../providers/provider-runner.js';
import {
  ApiErrorEnvelopeSchema,
  WidgetCatalogResponseSchema,
  WidgetDataQuerySchema,
  WidgetDataTypedResponseSchema,
  WidgetIdParamsSchema,
} from '../schemas.js';

export interface WidgetProviderContext {
  userId: string;
  userLogin?: string;
  userRoles?: readonly string[];
  widgetId: string;
  sourceAppId: string;
  config?: WidgetInstanceConfig;
  signal: AbortSignal;
}

export type ServerWidgetDataProvider = (ctx: WidgetProviderContext) => Promise<unknown>;

const APP_NOTIFICATION_PROVIDER = 'app.notification-summary';

export const BUILTIN_SYSTEM_WIDGETS: readonly WidgetDefinition[] = [
  {
    id: 'system.clock',
    source: 'system',
    title: '系统时钟',
    description: '按企业工作时区实时显示当前时间、日期与工作时段进度',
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
  {
    id: 'system.workspace-metric',
    source: 'system',
    title: '工作空间概览',
    description: '实时展示当前账号已授权应用与未读通知指标',
    rendererKind: 'metric',
    allowedSizes: ['sm', 'md', 'lg'],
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
    allowedSizes: ['sm', 'md', 'lg'],
    defaultSize: 'md',
    dataVersion: 1,
    dataProviderKey: 'system.recent-notifications',
    refreshIntervalMs: 30_000,
    views: {
      sm: { renderer: 'metric' },
      md: { maxItems: 3 },
      lg: { maxItems: 6, showDetails: true },
    },
  },
  {
    id: 'system.session-timeline',
    source: 'system',
    title: '工作空间状态',
    description: '展示会话同步状态与平台服务连接健康度',
    rendererKind: 'timeline',
    allowedSizes: ['sm', 'md', 'lg'],
    defaultSize: 'md',
    dataVersion: 1,
    dataProviderKey: 'system.session-timeline',
    refreshIntervalMs: 60_000,
  },
];

function collectWidgetActions(data: WidgetData): WidgetAction[] {
  const actions: WidgetAction[] = [];
  switch (data.kind) {
    case 'metric':
      if (data.action) actions.push(data.action);
      break;
    case 'list':
      if (data.primaryAction) actions.push(data.primaryAction);
      for (const item of data.items) {
        if (item.action) actions.push(item.action);
      }
      break;
    case 'timeline':
      for (const ev of data.events) {
        if (ev.action) actions.push(ev.action);
      }
      break;
    case 'progress':
      if (data.action) actions.push(data.action);
      break;
    case 'file-list':
      if (data.primaryAction) actions.push(data.primaryAction);
      for (const file of data.files) {
        if (file.action) actions.push(file.action);
      }
      break;
    case 'chart':
      if (data.action) actions.push(data.action);
      break;
    case 'activity':
      if (data.primaryAction) actions.push(data.primaryAction);
      for (const item of data.items) {
        if (item.action) actions.push(item.action);
      }
      break;
    case 'quick-actions':
      for (const item of data.actions) {
        actions.push(item.action);
      }
      break;
  }
  return actions;
}

export class ServerWidgetProviderRegistry {
  private readonly providers = new Map<string, ServerWidgetDataProvider>();

  constructor(private readonly appNotificationProvider?: ServerWidgetDataProvider) {}

  register(owner: string, providerKey: string, handler: ServerWidgetDataProvider): void {
    const key = `${owner}:${providerKey}`;
    if (providerKey === APP_NOTIFICATION_PROVIDER || this.providers.has(key)) {
      throw new Error(`Widget provider key is reserved or already registered: ${key}`);
    }
    this.providers.set(key, handler);
  }

  get(owner: string, providerKey: string): ServerWidgetDataProvider | undefined {
    if (owner !== 'system' && providerKey === APP_NOTIFICATION_PROVIDER) return this.appNotificationProvider;
    return this.providers.get(`${owner}:${providerKey}`);
  }
}

export function createDefaultWidgetProviderRegistry(pool: Pool): ServerWidgetProviderRegistry {
  const registry = new ServerWidgetProviderRegistry(({ userId, sourceAppId }) =>
    fetchAppNotificationSummary(pool, userId, sourceAppId)
  );

  registry.register('system', 'system.workspace-metric', async ({ userId }) => {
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
      secondaryMetrics: [
        {
          label: '已授权应用',
          value: `${grantedCount} 个`,
          tone: grantedCount > 0 ? 'positive' : 'neutral',
        },
        {
          label: '未读通知',
          value: `${unreadCount} 条`,
          tone: unreadCount > 0 ? 'warning' : 'positive',
        },
      ],
      updatedAt: new Date().toISOString(),
    };
  });

  registry.register('system', 'system.recent-notifications', async ({ userId }) => {
    const [res, countRes] = await Promise.all([
      pool.query<{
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
         LIMIT 6`,
        [userId]
      ),
      pool.query<{ unread: string }>(
        `SELECT COUNT(*) FILTER (WHERE read_at IS NULL)::text AS unread
         FROM notifications
         WHERE user_id = $1`,
        [userId]
      ),
    ]);
    const unreadCount = Number(countRes.rows[0]?.unread ?? 0);
    return {
      kind: 'list',
      heading: '近期通知',
      totalCount: unreadCount > 0 ? unreadCount : res.rows.length,
      summary: unreadCount > 0 ? `${unreadCount} 条未读通知` : '全部通知已读',
      emptyText: '暂无新通知',
      items: res.rows.map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: r.source_label,
        badge: r.read_at ? undefined : '未读',
        tone: r.read_at ? 'neutral' : 'warning',
        action:
          r.action?.kind === 'open-app' && r.action.appId && r.action.route
            ? { appId: r.action.appId, route: r.action.route }
            : undefined,
      })),
      updatedAt: new Date().toISOString(),
    };
  });

  registry.register('system', 'system.session-timeline', async ({ userId }) => {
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
      summary: '平台服务在线',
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

  return registry;
}

// Shared implementation. The authorized catalog supplies the app ID for every invocation.
async function fetchAppNotificationSummary(pool: Pool, userId: string, sourceAppId: string): Promise<WidgetData> {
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
    secondaryMetrics: [
      { label: '累计通知', value: `${total} 条`, tone: 'neutral' },
      { label: '未读消息', value: `${unread} 条`, tone: Number(unread) > 0 ? 'warning' : 'positive' },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function registerWidgetRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  providerRegistry: ServerWidgetProviderRegistry,
  runner: ProviderRunner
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

    const widgets = new Map(BUILTIN_SYSTEM_WIDGETS.map((widget) => [widget.id, widget]));
    for (const row of res.rows) {
      const parsed = AppManifestSchema.safeParse(row.manifest);
      if (!parsed.success || parsed.data.id !== row.id) continue;
      for (const decl of parsed.data.widgets) {
        if (!isAppWidgetId(row.id, decl.id) || widgets.has(decl.id) ||
            !providerRegistry.get(row.id, decl.dataProviderKey)) continue;
        widgets.set(decl.id, {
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
          ...(decl.allowMultiple !== undefined ? { allowMultiple: decl.allowMultiple } : {}),
          ...(decl.views !== undefined ? { views: decl.views } : {}),
          ...(decl.configFields !== undefined ? { configFields: decl.configFields } : {}),
        });
      }
    }

    return [...widgets.values()];
  }

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/me/widgets/catalog',
    {
      schema: {
        tags: ['Widgets'],
        summary: 'List system and authorized app widgets for the current user',
        operationId: 'listMyWidgetsCatalog',
        security: [{ sessionCookie: [] }],
        response: {
          200: WidgetCatalogResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;

      const widgets = await loadAuthorizedWidgetsForUser(session.userId);
      return reply.code(200).send({ widgets });
    }
  );

  typedApp.get(
    '/api/v1/me/widgets/:widgetId/data',
    {
      schema: {
        tags: ['Widgets'],
        summary: 'Fetch controlled live data for an authorized desktop widget',
        operationId: 'getMyWidgetData',
        security: [{ sessionCookie: [] }],
        params: WidgetIdParamsSchema,
        querystring: WidgetDataQuerySchema,
        response: {
          200: WidgetDataTypedResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          502: ApiErrorEnvelopeSchema,
          504: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { widgetId } = request.params;
      const parsedConfig = parseWidgetConfigParam(request.query.config);
      if (!parsedConfig.ok) {
        return sendApiError(reply, 400, 'INVALID_WIDGET_CONFIG', parsedConfig.error, request.id);
      }

      const authorized = await loadAuthorizedWidgetsForUser(session.userId);
      const widget = authorized.find((w) => w.id === widgetId);
      if (!widget) {
        return sendApiError(reply, 404, 'WIDGET_NOT_AUTHORIZED', '小组件未授权或不存在', request.id);
      }

      if (!widget.dataProviderKey) {
        return sendApiError(reply, 400, 'WIDGET_NO_DATA_PROVIDER', '该小组件为纯本地系统组件', request.id);
      }

      const provider = providerRegistry.get(widget.source, widget.dataProviderKey);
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
        const rawData = await whileClientConnected(reply, (signal) => runner.run(
          (providerSignal) => provider({
            userId: session.userId,
            userLogin: session.user.login,
            userRoles: session.user.roles,
            widgetId: widget.id,
            sourceAppId: widget.source,
            config: parsedConfig.config,
            signal: providerSignal,
          }),
          signal
        ));
        if (reply.raw.destroyed) return;
        const validated = WidgetDataSchema.safeParse(rawData);
        if (
          !validated.success ||
          validated.data.kind !== widget.rendererKind ||
          (widget.source !== 'system' &&
            collectWidgetActions(validated.data).some((action) => action.appId !== widget.source))
        ) {
          return sendApiError(reply, 502, 'WIDGET_DATA_INVALID', '小组件数据源返回格式非法', request.id);
        }

        return reply.code(200).send({
          widgetId: widget.id,
          source: widget.source,
          data: validated.data,
        });
      } catch {
        if (reply.raw.destroyed) return;
        return sendApiError(reply, 504, 'WIDGET_PROVIDER_FAILED', '小组件数据拉取失败或超时', request.id);
      }
    }
  );
}
