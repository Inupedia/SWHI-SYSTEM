import {
  AiToolExecutionResultSchema,
  AppManifestSchema,
  SafeRelativeRouteSchema,
  hasPermission,
  type AiActiveWorkspaceContext,
  type AiAudienceScope,
  type AiToolActor,
  type AiToolExecutionPhase,
  type AiToolExecutionResult,
  type AppAiToolDeclaration,
  type AppAiToolDescriptor,
  type AppManifest,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { PlatformApiConfig } from '../config/env.js';
import type { TodoAggregatorService } from '../todos/todo-routes.js';

export const SYSTEM_BUILTIN_TOOLS: readonly AppAiToolDeclaration[] = [
  {
    id: 'system.todos.summary',
    title: '查询待办与任务汇总',
    description: '聚合当前用户在各已授权应用中的待办事项、逾期提醒与跳转链接',
    kind: 'query',
    executionTarget: 'backend',
    resultRenderer: 'resource-list',
    inputSchema: {
      properties: {
        status: {
          type: 'string',
          description: '筛选状态：open（仅未完成）或 all（全部）',
          enum: ['open', 'all'],
          default: 'open',
        },
        limit: {
          type: 'integer',
          description: '返回条数上限（1-25）',
          minimum: 1,
          maximum: 25,
          default: 12,
        },
      },
      required: [],
    },
  },
  {
    id: 'system.shell.open_app',
    title: '打开应用或页面',
    description: '在系统桌面中打开或切换到当前用户已获授权的应用窗口及指定相对路由',
    kind: 'ui_action',
    executionTarget: 'backend',
    resultRenderer: 'resource-list',
    inputSchema: {
      properties: {
        appId: {
          type: 'string',
          description: '目标应用 ID（如 files.workspace、production.management、ai.workspace、system.message）',
          minLength: 2,
          maxLength: 64,
        },
        route: {
          type: 'string',
          description: '可选应用内相对路由（以 / 开头，如 /projects 或 /view/recent）',
          maxLength: 256,
        },
      },
      required: ['appId'],
    },
  },
];

export interface GrantedAppEntry {
  manifest: AppManifest;
  grantedPermissions: string[];
}

export async function resolveActorAndGrants(
  pool: Pool,
  actorUserId: string
): Promise<{ actor: AiToolActor; grantedApps: Map<string, GrantedAppEntry> } | null> {
  const userRes = await pool.query<{
    id: string;
    login: string;
    display_name: string;
    status: string;
    roles: string[] | null;
  }>(
    `SELECT u.id, u.login, u.display_name, u.status,
            COALESCE(array_agg(r.role_name) FILTER (WHERE r.role_name IS NOT NULL), ARRAY[]::text[]) AS roles
     FROM users u
     LEFT JOIN user_roles r ON r.user_id = u.id
     WHERE u.id = $1
     GROUP BY u.id`,
    [actorUserId]
  );
  const user = userRes.rows[0];
  if (!user || user.status !== 'active') return null;

  const grantRes = await pool.query<{
    app_id: string;
    manifest: unknown;
    granted_permissions?: string[] | null;
  }>(
    `SELECT g.app_id, a.manifest, g.granted_permissions
     FROM app_grants g
     INNER JOIN apps a ON a.id = g.app_id
     WHERE g.user_id = $1 AND a.enabled = true`,
    [actorUserId]
  );

  const grantedApps = new Map<string, GrantedAppEntry>();
  for (const row of grantRes.rows) {
    const parsed = AppManifestSchema.safeParse(row.manifest);
    if (parsed.success && (parsed.data.trustMode ?? 'trusted_internal') === 'trusted_internal') {
      grantedApps.set(row.app_id, {
        manifest: parsed.data,
        grantedPermissions: Array.isArray(row.granted_permissions) ? row.granted_permissions : [],
      });
    }
  }

  return {
    actor: {
      userId: user.id,
      login: user.login,
      displayName: user.display_name,
      roles: user.roles ?? [],
    },
    grantedApps,
  };
}

export function collectAuthorizedTools(
  grantedApps: Map<string, GrantedAppEntry>
): AppAiToolDescriptor[] {
  const descriptors: AppAiToolDescriptor[] = SYSTEM_BUILTIN_TOOLS.map((tool) => ({
    appId: 'system',
    appName: '系统桌面',
    tool,
  }));

  for (const [appId, entry] of grantedApps.entries()) {
    const declared = entry.manifest.aiTools ?? [];
    for (const tool of declared) {
      if (
        tool.requiredPermission &&
        !hasPermission(entry.grantedPermissions, tool.requiredPermission)
      ) {
        continue;
      }
      descriptors.push({
        appId,
        appName: entry.manifest.name,
        tool,
      });
    }
  }

  return descriptors.slice(0, 500);
}

export async function collectAllDeclaredTools(pool: Pool): Promise<AppAiToolDescriptor[]> {
  const descriptors: AppAiToolDescriptor[] = SYSTEM_BUILTIN_TOOLS.map((tool) => ({
    appId: 'system',
    appName: '系统桌面',
    tool,
  }));
  const appsRes = await pool.query<{ id: string; manifest: unknown }>(
    `SELECT id, manifest FROM apps WHERE enabled = true ORDER BY id ASC`
  );
  for (const row of appsRes.rows) {
    const parsed = AppManifestSchema.safeParse(row.manifest);
    if (!parsed.success) continue;
    for (const tool of parsed.data.aiTools ?? []) {
      descriptors.push({
        appId: row.id,
        appName: parsed.data.name,
        tool,
      });
    }
  }
  return descriptors.slice(0, 500);
}

export function resolveAppAiToolEndpoint(
  config: PlatformApiConfig,
  appId: string
): { url: string; token: string } | null {
  const explicitAiToolsProvider = config.remoteProviders.find(
    (entry) => entry.appId === appId && 'kind' in entry && entry.kind === 'ai-tools'
  );
  if (explicitAiToolsProvider) {
    const parsedUrl = new URL(explicitAiToolsProvider.endpoint);
    const cleanPath = parsedUrl.pathname.replace(/\/+$/, '');
    const url =
      cleanPath && cleanPath !== '/api/v1/internal/providers'
        ? `${parsedUrl.origin}${cleanPath}`
        : `${parsedUrl.origin}/api/v1/internal/ai-tools/execute`;
    return {
      url,
      token: explicitAiToolsProvider.token,
    };
  }
  const anyRemote = config.remoteProviders.find((entry) => entry.appId === appId);
  if (anyRemote) {
    const origin = new URL(anyRemote.endpoint).origin;
    return {
      url: `${origin}/api/v1/internal/ai-tools/execute`,
      token: anyRemote.token,
    };
  }
  if (appId === 'files.workspace' && config.fileApiInternalUrl && config.fileApiProviderToken) {
    return {
      url: `${config.fileApiInternalUrl.replace(/\/+$/, '')}/api/v1/internal/ai-tools/execute`,
      token: config.fileApiProviderToken,
    };
  }
  if (
    appId === 'production.management' &&
    config.productionDiagnosticsUrl &&
    config.productionDiagnosticsToken
  ) {
    return {
      url: `${config.productionDiagnosticsUrl.replace(/\/+$/, '')}/api/v1/internal/ai-tools/execute`,
      token: config.productionDiagnosticsToken,
    };
  }
  return null;
}

export async function executeSystemBuiltinTool(params: {
  toolId: string;
  actor: AiToolActor;
  grantedApps: Map<string, GrantedAppEntry>;
  input: Record<string, unknown>;
  audienceScope?: AiAudienceScope | null;
  todoAggregator?: TodoAggregatorService;
  signal?: AbortSignal;
}): Promise<AiToolExecutionResult> {
  const { toolId, actor, grantedApps, input, audienceScope, todoAggregator, signal } = params;

  if (toolId === 'system.todos.summary') {
    if (audienceScope?.mode === 'shared') {
      return {
        ok: false,
        summary: '个人跨应用待办汇总（含私聊 @我 提及）仅限在智能体 1v1 私聊、Spotlight 或 AI 个人工作台查询；群聊请使用「检索生产任务与校审进度」工具查询项目公共任务',
        clientActions: [],
      };
    }
    const status = input.status === 'all' ? 'all' : 'open';
    const limit = typeof input.limit === 'number' ? Math.min(25, Math.max(1, input.limit)) : 12;
    if (!todoAggregator) {
      return {
        ok: true,
        summary: '当前暂无待办事项数据源',
        output: {
          renderer: 'resource-list',
          title: '我的待办汇总',
          totalCount: 0,
          items: [],
        },
        clientActions: [],
      };
    }
    const aggregated = await todoAggregator.aggregateForUser({
      userId: actor.userId,
      userLogin: actor.login,
      userRoles: actor.roles,
      grantedAppIds: new Set(grantedApps.keys()),
      status,
      limit,
      signal,
    });
    const now = Date.now();
    const overdueCount = aggregated.items.filter(
      (item) => item.dueAt && new Date(item.dueAt).getTime() < now && item.status !== 'completed'
    ).length;
    return {
      ok: true,
      summary: `共检索到 ${aggregated.items.length} 项待办（其中逾期 ${overdueCount} 项）`,
      output: {
        renderer: 'resource-list',
        title: status === 'open' ? '待处理事项' : '全部待办事项',
        summary:
          aggregated.items.length > 0
            ? `共 ${aggregated.items.length} 项，逾期 ${overdueCount} 项`
            : '当前没有待处理事项',
        totalCount: aggregated.items.length,
        items: aggregated.items.slice(0, limit).map((item) => ({
          id: item.id,
          title: item.title,
          subtitle: [item.summary, item.dueAt ? `截止 ${item.dueAt.slice(0, 10)}` : null]
            .filter(Boolean)
            .join(' · '),
          badge: item.priority === 'urgent' || item.priority === 'high' ? '高优' : item.status,
          statusTone:
            item.dueAt && new Date(item.dueAt).getTime() < now
              ? ('danger' as const)
              : item.priority === 'urgent' || item.priority === 'high'
                ? ('warning' as const)
                : ('neutral' as const),
          appId: item.deepLink.appId,
          route: item.deepLink.route,
        })),
      },
      clientActions: [],
      data: { totalCount: aggregated.items.length, overdueCount },
    };
  }

  if (toolId === 'system.shell.open_app') {
    const rawAppId = typeof input.appId === 'string' ? input.appId.trim() : '';
    const grant = grantedApps.get(rawAppId);
    if (!grant) {
      return {
        ok: false,
        summary: `当前账号未获授权或未安装应用「${rawAppId || '未知'}」`,
        clientActions: [],
      };
    }
    const rawRoute =
      typeof input.route === 'string' && input.route.trim()
        ? input.route.trim()
        : grant.manifest.defaultRoute;
    const parsedRoute = SafeRelativeRouteSchema.safeParse(rawRoute);
    const safeRoute = parsedRoute.success ? parsedRoute.data : grant.manifest.defaultRoute;
    return {
      ok: true,
      summary: `已准备打开「${grant.manifest.name}」（${safeRoute}）`,
      output: {
        renderer: 'resource-list',
        title: `打开 ${grant.manifest.name}`,
        totalCount: 1,
        items: [
          {
            id: rawAppId,
            title: grant.manifest.name,
            subtitle: grant.manifest.description || safeRoute,
            badge: '应用',
            statusTone: 'brand',
            appId: rawAppId,
            route: safeRoute,
          },
        ],
      },
      clientActions: [
        {
          type: 'app.open',
          appId: rawAppId,
          route: safeRoute,
          title: `打开 ${grant.manifest.name}`,
        },
      ],
    };
  }

  return {
    ok: false,
    summary: `未知系统工具 ${toolId}`,
    clientActions: [],
  };
}

export async function callUpstreamAppAiTool(params: {
  endpoint: { url: string; token: string };
  toolId: string;
  phase: AiToolExecutionPhase;
  actor: AiToolActor;
  input: Record<string, unknown>;
  activeContext: AiActiveWorkspaceContext | null;
  audienceScope?: AiAudienceScope | null;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<AiToolExecutionResult> {
  const fetchFn = params.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const timeoutSig = AbortSignal.timeout(45_000);
  const effectiveSignal = params.signal ? AbortSignal.any([params.signal, timeoutSig]) : timeoutSig;
  let res: Response;
  let text: string;
  try {
    res = await fetchFn(params.endpoint.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.endpoint.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        toolId: params.toolId,
        phase: params.phase,
        actor: params.actor,
        input: params.input,
        activeContext: params.activeContext,
        ...(params.audienceScope ? { audienceScope: params.audienceScope } : {}),
      }),
      redirect: 'manual',
      signal: effectiveSignal,
    });
    text = await res.text();
  } catch {
    return {
      ok: false,
      ...(params.phase === 'commit' ? { executionStatus: 'unverified' as const } : {}),
      summary:
        params.phase === 'commit'
          ? '调用业务服务执行超时或连接中断，结果进入待核实状态；重试前可查询执行回执'
          : '目标应用工具服务暂不可达，请稍后重试',
      clientActions: [],
    };
  }
  if (!res.ok) {
    let errMsg = `目标应用工具服务返回 HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed?.error?.message) errMsg = parsed.error.message;
    } catch {
      // ignore non-json body
    }
    const isAmbiguousCommitFailure =
      params.phase === 'commit' && (res.status >= 500 || res.status === 408);
    return {
      ok: false,
      ...(isAmbiguousCommitFailure ? { executionStatus: 'unverified' as const } : {}),
      summary: errMsg,
      clientActions: [],
    };
  }
  let rawJson: unknown = null;
  try {
    rawJson = text ? JSON.parse(text) : null;
  } catch {
    return { ok: false, summary: '目标应用工具返回了非 JSON 响应', clientActions: [] };
  }
  const parsed = AiToolExecutionResultSchema.safeParse(rawJson);
  if (!parsed.success) {
    return { ok: false, summary: '目标应用工具返回格式不符合 SDK 契约', clientActions: [] };
  }
  return parsed.data;
}
