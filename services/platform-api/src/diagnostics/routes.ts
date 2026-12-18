import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { AppManifestSchema } from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import { decryptUpstreamToken } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { ApiErrorEnvelopeSchema, OkResponseSchema } from '../schemas.js';
import {
  DiagnosticsAuthMeResponseSchema,
  DiagnosticsConnectivityResponseSchema,
  DiagnosticsOverviewResponseSchema,
  DiagnosticsProbeRunBodySchema,
  DiagnosticsProbeRunResponseSchema,
  DiagnosticsRedeemTicketBodySchema,
  DiagnosticsSessionAuthenticatedSchema,
  DiagnosticsTracesQuerySchema,
  DiagnosticsTracesResponseSchema,
} from './schemas.js';
import {
  clearDiagnosticsSessionCookie,
  deriveDiagnosticsCsrfToken,
  DIAGNOSTICS_APP_ID,
  ensureProductionProbeBinding,
  redeemDiagnosticsLaunchTicket,
  requireDiagnosticsEnabled,
  requireUnlockedDiagnosticsSession,
  resolveDiagnosticsSession,
  setDiagnosticsSessionCookie,
  verifyDiagnosticsOrigin,
  type DiagnosticsActiveSession,
} from './session.js';

const CURATED_PROBE_CATALOG = [
  {
    id: 'pm-hello',
    label: 'PM 服务心跳探针',
    domain: 'pm' as const,
    method: 'GET' as const,
    extPath: '/api/v1/ext/pm/hello/',
    upstreamPath: '/sw-pm/hello/',
    description: '验证 production-api → sw-pm 的最小鉴权转发链路',
    defaultBody: null,
  },
  {
    id: 'pm-workbench-calendar',
    label: '工作台日历查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/workbench/calendar',
    upstreamPath: '/sw-pm/workbench/calendar',
    description: '验证首页工作台日历只读查询接口（常用于定位 sw-pm 500 故障）',
    defaultBody: {},
  },
  {
    id: 'pm-engineering-page',
    label: '工程分页列表查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/engineering/v1/page',
    upstreamPath: '/sw-pm/engineering/v1/page',
    description: '验证工程主数据分页接口与 Int64 字符串安全序列化',
    defaultBody: { pageNum: 1, pageSize: 5 },
  },
  {
    id: 'pm-project-page',
    label: '项目分页列表查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/project/v1/page',
    upstreamPath: '/sw-pm/project/v1/page',
    description: '验证项目主数据分页只读接口',
    defaultBody: { pageNum: 1, pageSize: 5 },
  },
  {
    id: 'pm-map-projects',
    label: '项目地图分布查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/map/projects',
    upstreamPath: '/sw-pm/map/projects',
    description: '验证地图项目坐标点只读查询接口',
    defaultBody: {},
  },
  {
    id: 'pm-meeting-page',
    label: '会议记录分页查询',
    domain: 'pm' as const,
    method: 'POST' as const,
    extPath: '/api/v1/ext/pm/meeting/page',
    upstreamPath: '/sw-pm/meeting/page',
    description: '验证会议纪要分页查询接口',
    defaultBody: { pageNum: 1, pageSize: 5 },
  },
  {
    id: 'system-user-info',
    label: '企业当前用户信息',
    domain: 'system' as const,
    method: 'GET' as const,
    extPath: '/api/v1/ext/system/user/getInfo',
    upstreamPath: '/system/user/getInfo',
    description: '经由 production-api 代理验证企业身份中心 /system/user/getInfo',
    defaultBody: null,
  },
  {
    id: 'system-menu-routers',
    label: '企业菜单权限路由树',
    domain: 'system' as const,
    method: 'GET' as const,
    extPath: '/api/v1/ext/system/menu/getRouters',
    upstreamPath: '/system/menu/getRouters',
    description: '查看企业菜单权限同步上游源接口连通性（响应经脱敏截断）',
    defaultBody: null,
  },
];

interface ProductionTracesPayload {
  service: string;
  enterprise: {
    configured: boolean;
    pmBaseUrl: string | null;
    systemBaseUrl: string | null;
    resourceBaseUrl: string | null;
    appIdConfigured: boolean;
    clientIdConfigured: boolean;
    requestTimeoutMs: number | null;
    streamTimeoutMs: number | null;
  };
  totalBuffered: number;
  traces: Array<{
    id: string;
    timestamp: string;
    requestId: string;
    actorLogin: string;
    domain: 'pm' | 'system' | 'resource' | 'unknown';
    method: string;
    extPath: string;
    upstreamPath: string | null;
    forwardedHeaderNames: string[];
    appIdConfigured: boolean;
    clientIdConfigured: boolean;
    requestBodyBytes: number;
    upstreamStatus: number | null;
    upstreamCode: number | null;
    statusCode: number;
    errorCode: string | null;
    upstreamMessage: string | null;
    durationMs: number;
    outcome: 'success' | 'client_error' | 'upstream_error' | 'timeout' | 'auth_error';
    source: 'proxy' | 'probe';
  }>;
}

interface ProductionProbePayload {
  requestId: string;
  ok: boolean;
  domain: 'pm' | 'system' | 'resource' | 'unknown';
  method: string;
  extPath: string;
  upstreamPath: string | null;
  forwardedHeaderNames: string[];
  appIdConfigured: boolean;
  clientIdConfigured: boolean;
  upstreamStatus: number | null;
  upstreamCode: number | null;
  statusCode: number;
  errorCode: string | null;
  upstreamMessage: string | null;
  durationMs: number;
  responsePreview: string | null;
}

interface ProductionPublicDocsPayload {
  domain: 'pm' | 'system' | 'resource';
  upstreamPath: string;
  reachable: boolean;
  statusCode: number | null;
  durationMs: number;
  title: string | null;
  pathCount: number | null;
  errorMessage: string | null;
}

async function callProductionDiagnostics<T>(
  config: PlatformApiConfig,
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown }
): Promise<{ ok: true; data: T } | { ok: false; statusCode: number; message: string }> {
  const baseUrl = config.productionDiagnosticsUrl;
  const token = config.productionDiagnosticsToken;
  if (!baseUrl || !token) {
    return {
      ok: false,
      statusCode: 503,
      message: '未配置 production-api 内部诊断地址或提供者凭据',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}${path}`, {
      method: init.method,
      redirect: 'error',
      signal: controller.signal,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });

    const text = await res.text();
    if (!res.ok) {
      let msg = `production-api 诊断接口返回 HTTP ${res.status}`;
      if (res.status === 404) {
        msg = 'production-api 未开启 DIAGNOSTICS_ENABLED=true（返回 404）';
      } else {
        try {
          const parsed = JSON.parse(text) as { error?: { message?: string } };
          if (parsed?.error?.message) {
            msg = parsed.error.message;
          }
        } catch {
          // ignore non-JSON error bodies
        }
      }
      return { ok: false, statusCode: res.status, message: msg };
    }
    return { ok: true, data: JSON.parse(text) as T };
  } catch (err) {
    return {
      ok: false,
      statusCode: 503,
      message: controller.signal.aborted
        ? '调用 production-api 内部诊断接口超时（12s）'
        : `无法连接 production-api 内部诊断接口（${err instanceof Error ? err.name : 'network_error'}）`,
    };
  } finally {
    clearTimeout(timer);
  }
}

function summarizeBaseUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

function buildAuthenticatedResponse(
  session: DiagnosticsActiveSession,
  config: PlatformApiConfig
) {
  return {
    authenticated: true as const,
    csrfToken: deriveDiagnosticsCsrfToken(config.csrfSecret, session.bindingId),
    expiresAt: session.expiresAt.toISOString(),
    user: session.user,
    grantedCapabilities: session.grantedCapabilities,
    grantedPermissions: session.grantedPermissions,
  };
}

export function registerDiagnosticsRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 1. Exchange one-time SWHI Launch Assertion Ticket for HttpOnly diagnostics cookie
  typedApp.post(
    '/api/v1/diagnostics/auth/redeem-ticket',
    {
      schema: {
        tags: ['Diagnostics'],
        summary: 'Redeem a one-time SWHI Launch Assertion Ticket for a diagnostics app session cookie',
        operationId: 'redeemDiagnosticsLaunchTicket',
        security: [],
        body: DiagnosticsRedeemTicketBodySchema,
        response: {
          200: DiagnosticsSessionAuthenticatedSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireDiagnosticsEnabled(request, reply, config)) return reply;
        if (!verifyDiagnosticsOrigin(request, config)) {
          return sendApiError(
            reply,
            403,
            'ORIGIN_FORBIDDEN',
            'Untrusted diagnostics request origin',
            request.id
          );
        }
      },
    },
    async (request, reply) => {
      const redeemed = await redeemDiagnosticsLaunchTicket(
        pool,
        config,
        request.body.ticket,
        request.id
      );
      if (!redeemed) {
        await recordAuditEvent(pool, {
          actorId: null,
          action: 'diagnostics.auth.redeem_ticket',
          targetType: 'app',
          targetId: DIAGNOSTICS_APP_ID,
          outcome: 'denied',
          requestId: request.id,
          metadata: { audienceOrigin: config.diagnosticsOrigin ?? null },
        });
        return sendApiError(
          reply,
          401,
          'INVALID_LAUNCH_TICKET',
          'Launch ticket is invalid, expired, already redeemed, or user lacks dev.diagnostics grant',
          request.id
        );
      }

      setDiagnosticsSessionCookie(reply, config, redeemed.bindingId, redeemed.expiresAt);
      return reply.code(200).send(buildAuthenticatedResponse(redeemed, config));
    }
  );

  // 2. Check current diagnostics app session
  typedApp.get(
    '/api/v1/diagnostics/auth/me',
    {
      schema: {
        tags: ['Diagnostics'],
        summary: 'Get current authenticated diagnostics session status',
        operationId: 'getDiagnosticsSession',
        security: [{ diagnosticsSessionCookie: [] }],
        response: {
          200: DiagnosticsAuthMeResponseSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireDiagnosticsEnabled(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const session = await resolveDiagnosticsSession(pool, config, request);
      if (!session) {
        return reply.code(200).send({ authenticated: false, locked: false });
      }
      if (session.lockedAt) {
        return reply.code(200).send({ authenticated: false, locked: true });
      }
      return reply.code(200).send(buildAuthenticatedResponse(session, config));
    }
  );

  // 3. Logout diagnostics app session (does not revoke main desktop session)
  typedApp.post(
    '/api/v1/diagnostics/auth/logout',
    {
      schema: {
        tags: ['Diagnostics'],
        summary: 'Sign out of the diagnostics app session',
        operationId: 'logoutDiagnosticsSession',
        security: [{ diagnosticsSessionCookie: [], csrfToken: [] }],
        response: {
          200: OkResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = await requireUnlockedDiagnosticsSession(pool, config, request, reply, true);
      if (!session) return reply;

      await pool.query(
        `DELETE FROM business_session_bindings WHERE id = $1 AND app_id = $2`,
        [session.bindingId, DIAGNOSTICS_APP_ID]
      );
      clearDiagnosticsSessionCookie(reply, config);
      return reply.code(200).send({ ok: true });
    }
  );

  // 4. Diagnostics overview: identity, auth realm, enterprise config summary, app grants, curated probe catalog
  typedApp.get(
    '/api/v1/diagnostics/overview',
    {
      schema: {
        tags: ['Diagnostics'],
        summary: 'Get diagnostics overview including auth realm, grants, upstream summary, and safe probe catalog',
        operationId: 'getDiagnosticsOverview',
        security: [{ diagnosticsSessionCookie: [] }],
        response: {
          200: DiagnosticsOverviewResponseSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = await requireUnlockedDiagnosticsSession(pool, config, request, reply, false);
      if (!session) return reply;

      const grantsRes = await pool.query<{
        app_id: string;
        enabled: boolean;
        manifest: unknown;
        allowed_capabilities: string[];
        granted_permissions: string[];
      }>(
        `SELECT a.id AS app_id, a.enabled, a.manifest, g.allowed_capabilities, g.granted_permissions
         FROM app_grants g
         INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1
         ORDER BY a.id ASC`,
        [session.userId]
      );

      const grants = grantsRes.rows.map((row) => {
        const parsed = AppManifestSchema.safeParse(row.manifest);
        let origin: string | null = null;
        if (parsed.success) {
          try {
            origin = new URL(parsed.data.entry).origin;
          } catch {
            origin = null;
          }
        }
        return {
          appId: row.app_id,
          appName: parsed.success ? parsed.data.name : row.app_id,
          enabled: row.enabled,
          trustMode: parsed.success ? parsed.data.trustMode : 'unknown',
          origin,
          allowedCapabilities: Array.isArray(row.allowed_capabilities) ? row.allowed_capabilities : [],
          grantedPermissions: Array.isArray(row.granted_permissions) ? row.granted_permissions : [],
        };
      });

      const rawTokenEnc =
        typeof session.upstreamTokenEnc === 'string' ? session.upstreamTokenEnc.trim() : '';
      const hasUpstreamToken = rawTokenEnc.length > 0;
      const tokenDecryptable =
        hasUpstreamToken && decryptUpstreamToken(config.csrfSecret, rawTokenEnc) !== null;

      let prodReachable = false;
      let prodTotalBuffered = 0;
      let prodEnterprise: ProductionTracesPayload['enterprise'] | null = null;
      let prodError: string | null = null;
      const prodConfigured = Boolean(
        config.productionDiagnosticsUrl && config.productionDiagnosticsToken
      );

      if (prodConfigured) {
        const probeRes = await callProductionDiagnostics<ProductionTracesPayload>(
          config,
          `/api/v1/internal/diagnostics/traces?userId=${encodeURIComponent(session.userId)}&scope=self&limit=1`,
          { method: 'GET' }
        );
        if (probeRes.ok) {
          prodReachable = true;
          prodTotalBuffered = probeRes.data.totalBuffered;
          prodEnterprise = probeRes.data.enterprise;
        } else {
          prodError = probeRes.message;
        }
      } else {
        prodError = '未配置 production-api 内部诊断连接信息';
      }

      return reply.code(200).send({
        checkedAt: new Date().toISOString(),
        user: session.user,
        authMode: config.enterprise ? 'enterprise' : 'local',
        authRealm: session.authRealm,
        enterprise: {
          configured: Boolean(config.enterprise),
          baseUrl: summarizeBaseUrl(config.enterprise?.baseUrl),
          tenantId: config.enterprise?.tenantId ?? null,
          appIdConfigured: Boolean(config.enterprise?.appId),
          hasUpstreamToken,
          tokenDecryptable,
          sessionExpiresAt: session.expiresAt.toISOString(),
        },
        productionDiagnostics: {
          reachable: prodReachable,
          configured: prodConfigured,
          totalBufferedTraces: prodTotalBuffered,
          enterprise: prodEnterprise,
          errorMessage: prodError,
        },
        grants,
        probeCatalog: CURATED_PROBE_CATALOG,
      });
    }
  );

  // 5. 5-stage layered connectivity & auth chain self-check
  typedApp.post(
    '/api/v1/diagnostics/connectivity-check',
    {
      schema: {
        tags: ['Diagnostics'],
        summary: 'Run layered connectivity and authentication chain diagnostics across platform, enterprise identity, and production-api BFF',
        operationId: 'runDiagnosticsConnectivityCheck',
        security: [{ diagnosticsSessionCookie: [], csrfToken: [] }],
        response: {
          200: DiagnosticsConnectivityResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = await requireUnlockedDiagnosticsSession(pool, config, request, reply, true);
      if (!session) return reply;

      const stages: Array<{
        id:
          | 'platform_session'
          | 'upstream_token_bridge'
          | 'enterprise_identity_api'
          | 'upstream_openapi_docs'
          | 'production_bff_hello'
          | 'production_bff_calendar';
        label: string;
        layer:
          | 'platform'
          | 'bridge'
          | 'enterprise_identity'
          | 'upstream_docs'
          | 'production_bff';
        status: 'pass' | 'warn' | 'fail' | 'skip';
        durationMs: number;
        httpStatus: number | null;
        upstreamCode: number | null;
        errorCode: string | null;
        requestId: string | null;
        summary: string;
        hint: string | null;
        forwardedHeaderNames: string[];
      }> = [];

      // Stage 1: Platform Session
      stages.push({
        id: 'platform_session',
        label: 'SWHI 平台会话与授权校验',
        layer: 'platform',
        status: 'pass',
        durationMs: 1,
        httpStatus: 200,
        upstreamCode: null,
        errorCode: null,
        requestId: request.id,
        summary: `当前账号 ${session.user.login} 会话有效（认证域：${config.enterprise ? 'enterprise' : 'local'}）`,
        hint: null,
        forwardedHeaderNames: [],
      });

      // Stage 2: Upstream Token Bridge (strictly in-memory decryption verification; token never leaves server)
      let decryptedToken: string | null = null;
      if (!config.enterprise) {
        stages.push({
          id: 'upstream_token_bridge',
          label: '企业上游令牌桥接（ADR-023）',
          layer: 'bridge',
          status: 'skip',
          durationMs: 0,
          httpStatus: null,
          upstreamCode: null,
          errorCode: 'LOCAL_AUTH_MODE',
          requestId: null,
          summary: '当前平台运行在本地认证模式（AUTH_PROVIDER=local），跳过企业上游令牌检查',
          hint: '如需联调企业上游微服务，请在平台启用 AUTH_PROVIDER=enterprise 并以企业账号登录。',
          forwardedHeaderNames: [],
        });
      } else {
        const rawEnc =
          typeof session.upstreamTokenEnc === 'string' ? session.upstreamTokenEnc.trim() : '';
        decryptedToken = rawEnc ? decryptUpstreamToken(config.csrfSecret, rawEnc) : null;
        if (decryptedToken) {
          stages.push({
            id: 'upstream_token_bridge',
            label: '企业上游令牌桥接（ADR-023）',
            layer: 'bridge',
            status: 'pass',
            durationMs: 1,
            httpStatus: 200,
            upstreamCode: null,
            errorCode: null,
            requestId: null,
            summary: '会话已加密托管企业上游 Bearer 令牌且解密正常（明文绝不下发至浏览器）',
            hint: null,
            forwardedHeaderNames: [],
          });
        } else {
          stages.push({
            id: 'upstream_token_bridge',
            label: '企业上游令牌桥接（ADR-023）',
            layer: 'bridge',
            status: 'fail',
            durationMs: 1,
            httpStatus: 401,
            upstreamCode: null,
            errorCode: 'UPSTREAM_SESSION_EXPIRED',
            requestId: null,
            summary: rawEnc
              ? '企业上游加密令牌解密失败（可能因密钥轮换或损坏）'
              : '当前会话未持有企业上游访问令牌',
            hint: '请退出并重新登录 SWHI 桌面以获取新的企业上游令牌。',
            forwardedHeaderNames: [],
          });
        }
      }

      // Stage 3: Enterprise Identity `/system/user/getInfo`
      if (!config.enterprise) {
        stages.push({
          id: 'enterprise_identity_api',
          label: '企业身份接口（/system/user/getInfo）',
          layer: 'enterprise_identity',
          status: 'skip',
          durationMs: 0,
          httpStatus: null,
          upstreamCode: null,
          errorCode: 'LOCAL_AUTH_MODE',
          requestId: null,
          summary: '本地认证模式下跳过企业身份接口检查',
          hint: null,
          forwardedHeaderNames: [],
        });
      } else if (!decryptedToken) {
        stages.push({
          id: 'enterprise_identity_api',
          label: '企业身份接口（/system/user/getInfo）',
          layer: 'enterprise_identity',
          status: 'skip',
          durationMs: 0,
          httpStatus: null,
          upstreamCode: null,
          errorCode: 'UPSTREAM_SESSION_EXPIRED',
          requestId: null,
          summary: '因上游令牌不可用，跳过 /system/user/getInfo 探测',
          hint: '先重新登录获取有效上游令牌后再执行自检。',
          forwardedHeaderNames: [],
        });
      } else {
        const started = Date.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8_000);
        try {
          const idRes = await fetch(`${config.enterprise.baseUrl}/system/user/getInfo`, {
            method: 'GET',
            redirect: 'error',
            signal: controller.signal,
            headers: {
              authorization: `Bearer ${decryptedToken}`,
              appid: config.enterprise.appId,
              accept: 'application/json',
            },
          });
          const durationMs = Date.now() - started;
          const rawText = await idRes.text();
          let code: number | null = null;
          let msg: string | null = null;
          try {
            const body = JSON.parse(rawText) as { code?: unknown; msg?: unknown };
            code = typeof body.code === 'number' ? body.code : null;
            msg = typeof body.msg === 'string' ? body.msg.slice(0, 200) : null;
          } catch {
            // ignore non-JSON
          }
          const ok = idRes.ok && (code === null || code === 200);
          stages.push({
            id: 'enterprise_identity_api',
            label: '企业身份接口（/system/user/getInfo）',
            layer: 'enterprise_identity',
            status: ok ? 'pass' : 'fail',
            durationMs,
            httpStatus: idRes.status,
            upstreamCode: code,
            errorCode: ok ? null : code === 401 || idRes.status === 401 ? 'UPSTREAM_UNAUTHORIZED' : 'UPSTREAM_IDENTITY_ERROR',
            requestId: null,
            summary: ok
              ? `企业认证中心鉴权通过（HTTP ${idRes.status}${code !== null ? `, code=${code}` : ''}）`
              : `企业认证中心返回异常（HTTP ${idRes.status}${code !== null ? `, code=${code}` : ''}${msg ? `: ${msg}` : ''}）`,
            hint: ok
              ? null
              : code === 401 || idRes.status === 401
                ? '上游令牌已过期或被踢出，请重新登录 SWHI 桌面。'
                : '请检查企业身份中心服务状态与 AppId 配置。',
            forwardedHeaderNames: ['appid', 'authorization'],
          });
        } catch (err) {
          stages.push({
            id: 'enterprise_identity_api',
            label: '企业身份接口（/system/user/getInfo）',
            layer: 'enterprise_identity',
            status: 'fail',
            durationMs: Date.now() - started,
            httpStatus: null,
            upstreamCode: null,
            errorCode: controller.signal.aborted ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE',
            requestId: null,
            summary: controller.signal.aborted
              ? '请求企业身份中心超时（8s）'
              : `无法连接企业身份中心（${err instanceof Error ? err.name : 'network_error'}）`,
            hint: '请检查平台服务端与 ENTERPRISE_BASE_URL 的网络连通性。',
            forwardedHeaderNames: ['appid', 'authorization'],
          });
        } finally {
          clearTimeout(timer);
        }
      }

      // Clear local plaintext reference immediately once Stage 3 finishes
      decryptedToken = null;

      // Stage 4: Upstream OpenAPI docs reachability via production-api
      const docsRes = await callProductionDiagnostics<ProductionPublicDocsPayload>(
        config,
        '/api/v1/internal/diagnostics/public-docs-check',
        { method: 'POST', body: { domain: 'pm' } }
      );
      if (!docsRes.ok) {
        stages.push({
          id: 'upstream_openapi_docs',
          label: '上游服务连通性与 OpenAPI（/sw-pm/v3/api-docs）',
          layer: 'upstream_docs',
          status: 'fail',
          durationMs: 0,
          httpStatus: docsRes.statusCode,
          upstreamCode: null,
          errorCode: 'PRODUCTION_DIAGNOSTICS_UNAVAILABLE',
          requestId: null,
          summary: docsRes.message,
          hint: '请确认 production-api 运行正常且已开启 DIAGNOSTICS_ENABLED=true。',
          forwardedHeaderNames: [],
        });
      } else {
        const d = docsRes.data;
        stages.push({
          id: 'upstream_openapi_docs',
          label: '上游服务连通性与 OpenAPI（/sw-pm/v3/api-docs）',
          layer: 'upstream_docs',
          status: d.reachable ? 'pass' : 'fail',
          durationMs: d.durationMs,
          httpStatus: d.statusCode,
          upstreamCode: null,
          errorCode: d.reachable ? null : 'UPSTREAM_DOCS_UNREACHABLE',
          requestId: null,
          summary: d.reachable
            ? `sw-pm 服务网络可达（${d.title ?? 'OpenAPI'}，共暴露 ${d.pathCount ?? 0} 个接口路径）`
            : `sw-pm OpenAPI 不可达：${d.errorMessage ?? '未知错误'}`,
          hint: d.reachable
            ? null
            : '请检查 production-api 到 ENTERPRISE_PM_BASE_URL 的网络路由或 sw-pm 容器是否存活。',
          forwardedHeaderNames: [],
        });
      }

      // Stage 5a & 5b: Real authenticated BFF proxy probes via production-api
      const bindingResult = await ensureProductionProbeBinding(pool, config, session);
      const runBffProbeStage = async (
        stageId: 'production_bff_hello' | 'production_bff_calendar',
        label: string,
        method: 'GET' | 'POST',
        extPath: string,
        body?: Record<string, unknown>
      ) => {
        if (!bindingResult.ok) {
          stages.push({
            id: stageId,
            label,
            layer: 'production_bff',
            status: 'skip',
            durationMs: 0,
            httpStatus: null,
            upstreamCode: null,
            errorCode: bindingResult.code,
            requestId: null,
            summary: bindingResult.message,
            hint: '如需测试业务接口转发，请为当前账号授予 production.management 应用权限。',
            forwardedHeaderNames: [],
          });
          return;
        }

        const probeRes = await callProductionDiagnostics<ProductionProbePayload>(
          config,
          '/api/v1/internal/diagnostics/probe',
          {
            method: 'POST',
            body: {
              actorUserId: session.userId,
              actorLogin: session.user.login,
              platformBusinessSessionId: bindingResult.businessSessionId,
              method,
              extPath,
              ...(body ? { body } : {}),
            },
          }
        );

        if (!probeRes.ok) {
          stages.push({
            id: stageId,
            label,
            layer: 'production_bff',
            status: 'fail',
            durationMs: 0,
            httpStatus: probeRes.statusCode,
            upstreamCode: null,
            errorCode: 'PRODUCTION_DIAGNOSTICS_UNAVAILABLE',
            requestId: null,
            summary: probeRes.message,
            hint: '请检查 production-api 内部诊断接口与网络连接。',
            forwardedHeaderNames: [],
          });
          return;
        }

        const p = probeRes.data;
        let hint: string | null = null;
        if (!p.ok) {
          if (p.upstreamCode === 500 || p.errorCode === 'UPSTREAM_BUSINESS_ERROR') {
            hint = `网关与令牌转发正常，错误由上游业务服务 ${p.upstreamPath ?? ''} 内部返回（code=${p.upstreamCode ?? p.upstreamStatus ?? '?'}）。请复制 Request ID 交给上游服务团队排查应用日志。`;
          } else if (p.statusCode === 401 || p.errorCode === 'UPSTREAM_SESSION_EXPIRED') {
            hint = '上游鉴权未通过，请重新登录桌面刷新企业令牌或检查 AppId / ClientId 头配置。';
          } else if (p.errorCode === 'UPSTREAM_TIMEOUT') {
            hint = '上游接口响应超时，请排查上游数据库慢查询或服务阻塞。';
          } else {
            hint = '请结合下方“转发追踪”中的请求头名称、上游状态码与错误码定位具体环节。';
          }
        }

        stages.push({
          id: stageId,
          label,
          layer: 'production_bff',
          status: p.ok ? 'pass' : 'fail',
          durationMs: p.durationMs,
          httpStatus: p.upstreamStatus ?? p.statusCode,
          upstreamCode: p.upstreamCode,
          errorCode: p.errorCode,
          requestId: p.requestId,
          summary: p.ok
            ? `BFF 代理成功（${method} ${p.upstreamPath ?? extPath} → HTTP ${p.upstreamStatus ?? 200}${p.upstreamCode !== null ? `, code=${p.upstreamCode}` : ''}）`
            : `BFF 代理返回失败（BFF HTTP ${p.statusCode}, 上游 HTTP ${p.upstreamStatus ?? '-'}${p.upstreamCode !== null ? `, code=${p.upstreamCode}` : ''}${p.upstreamMessage ? `：${p.upstreamMessage}` : ''}）`,
          hint,
          forwardedHeaderNames: p.forwardedHeaderNames,
        });
      };

      await runBffProbeStage(
        'production_bff_hello',
        'BFF 代理心跳探针（GET /sw-pm/hello/）',
        'GET',
        '/api/v1/ext/pm/hello/'
      );
      await runBffProbeStage(
        'production_bff_calendar',
        'BFF 业务接口探针（POST /sw-pm/workbench/calendar）',
        'POST',
        '/api/v1/ext/pm/workbench/calendar',
        {}
      );

      // Derive overall status & root-cause diagnosis
      const byId = new Map(stages.map((s) => [s.id, s]));
      const hasFail = stages.some((s) => s.status === 'fail');
      const hasWarn = stages.some((s) => s.status === 'warn');

      let overallStatus: 'healthy' | 'degraded' | 'broken' = 'healthy';
      let diagnosis = '全链路健康：平台会话、企业令牌桥接、上游 OpenAPI 及 BFF 代理探针均正常。';

      if (byId.get('upstream_token_bridge')?.status === 'fail') {
        overallStatus = 'broken';
        diagnosis = '企业上游令牌缺失或解密失败，请重新登录 SWHI 桌面以刷新会话令牌。';
      } else if (byId.get('enterprise_identity_api')?.status === 'fail') {
        overallStatus = 'broken';
        diagnosis = '企业统一认证接口（/system/user/getInfo）鉴权或连接异常，请先核查企业身份中心与当前账号令牌状态。';
      } else if (byId.get('upstream_openapi_docs')?.status === 'fail') {
        overallStatus = 'broken';
        diagnosis = 'production-api 无法连通 sw-pm 上游 OpenAPI，请排查网络路由、ENTERPRISE_PM_BASE_URL 配置或 sw-pm 容器状态。';
      } else if (
        byId.get('production_bff_hello')?.status === 'fail' ||
        byId.get('production_bff_calendar')?.status === 'fail'
      ) {
        const failedBff =
          byId.get('production_bff_calendar')?.status === 'fail'
            ? byId.get('production_bff_calendar')!
            : byId.get('production_bff_hello')!;
        overallStatus =
          byId.get('upstream_openapi_docs')?.status === 'pass' ? 'degraded' : 'broken';
        if (failedBff.upstreamCode === 500 || failedBff.errorCode === 'UPSTREAM_BUSINESS_ERROR') {
          diagnosis = `SWHI 平台会话、企业身份认证与 sw-pm 网络均正常；故障明确定位为上游业务服务 sw-pm 内部返回业务错误（code=${failedBff.upstreamCode ?? 500}）。请携带 Request ID 交给 sw-pm 研发团队排查上游异常堆栈。`;
        } else {
          diagnosis = `网关基础连通正常，但业务探针失败（${failedBff.errorCode ?? 'ERROR'}）。请查看各层详情与“转发追踪”面板排查具体原因。`;
        }
      } else if (hasFail) {
        overallStatus = 'broken';
        diagnosis = '部分诊断环节失败，请展开各阶段详情排查。';
      } else if (hasWarn) {
        overallStatus = 'degraded';
        diagnosis = '核心链路可用，但存在告警项，建议检查提示信息。';
      } else if (!config.enterprise) {
        overallStatus = 'degraded';
        diagnosis = '平台会话正常，当前处于本地认证模式（未启用企业上游身份桥接）。';
      }

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'diagnostics.connectivity_check',
        targetType: 'app',
        targetId: DIAGNOSTICS_APP_ID,
        outcome: overallStatus === 'broken' ? 'failure' : 'success',
        requestId: request.id,
        metadata: { overallStatus },
      });

      return reply.code(200).send({
        checkedAt: new Date().toISOString(),
        overallStatus,
        diagnosis,
        stages,
      });
    }
  );

  // 6. Query sanitized BFF proxy traces from production-api (strict user isolation unless platform_admin)
  typedApp.get(
    '/api/v1/diagnostics/traces',
    {
      schema: {
        tags: ['Diagnostics'],
        summary: 'List recent sanitized BFF proxy trace entries from production-api',
        operationId: 'listDiagnosticsTraces',
        security: [{ diagnosticsSessionCookie: [] }],
        querystring: DiagnosticsTracesQuerySchema,
        response: {
          200: DiagnosticsTracesResponseSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = await requireUnlockedDiagnosticsSession(pool, config, request, reply, false);
      if (!session) return reply;

      const canViewAll = session.user.isPlatformAdmin;
      const effectiveScope: 'self' | 'all' =
        canViewAll && request.query.scope === 'all' ? 'all' : 'self';

      const qs = new URLSearchParams();
      qs.set('scope', effectiveScope);
      qs.set('userId', session.userId);
      qs.set('limit', String(request.query.limit));
      if (request.query.domain) qs.set('domain', request.query.domain);
      if (request.query.outcome) qs.set('outcome', request.query.outcome);
      if (request.query.search) qs.set('search', request.query.search);

      const res = await callProductionDiagnostics<ProductionTracesPayload>(
        config,
        `/api/v1/internal/diagnostics/traces?${qs.toString()}`,
        { method: 'GET' }
      );
      if (!res.ok) {
        return sendApiError(
          reply,
          503,
          'PRODUCTION_DIAGNOSTICS_UNAVAILABLE',
          res.message,
          request.id
        );
      }

      return reply.code(200).send({
        effectiveScope,
        canViewAll,
        totalBuffered: res.data.totalBuffered,
        upstreamConfigured: res.data.enterprise.configured,
        traces: res.data.traces,
      });
    }
  );

  // 7. Execute a single server-allowlisted read-only diagnostic probe via production-api
  typedApp.post(
    '/api/v1/diagnostics/probes/run',
    {
      schema: {
        tags: ['Diagnostics'],
        summary: 'Execute an allowlisted read-only enterprise BFF diagnostic probe',
        operationId: 'runDiagnosticsProbe',
        security: [{ diagnosticsSessionCookie: [], csrfToken: [] }],
        body: DiagnosticsProbeRunBodySchema,
        response: {
          200: DiagnosticsProbeRunResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = await requireUnlockedDiagnosticsSession(pool, config, request, reply, true);
      if (!session) return reply;

      const bindingResult = await ensureProductionProbeBinding(pool, config, session);
      if (!bindingResult.ok) {
        return sendApiError(
          reply,
          bindingResult.code === 'NO_PRODUCTION_GRANT' ? 403 : 503,
          bindingResult.code,
          bindingResult.message,
          request.id
        );
      }

      const probeRes = await callProductionDiagnostics<ProductionProbePayload>(
        config,
        '/api/v1/internal/diagnostics/probe',
        {
          method: 'POST',
          body: {
            actorUserId: session.userId,
            actorLogin: session.user.login,
            platformBusinessSessionId: bindingResult.businessSessionId,
            method: request.body.method,
            extPath: request.body.extPath,
            ...(request.body.body !== undefined ? { body: request.body.body } : {}),
          },
        }
      );

      if (!probeRes.ok) {
        return sendApiError(
          reply,
          503,
          'PRODUCTION_DIAGNOSTICS_UNAVAILABLE',
          probeRes.message,
          request.id
        );
      }

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'diagnostics.probe.run',
        targetType: 'app',
        targetId: DIAGNOSTICS_APP_ID,
        outcome: probeRes.data.ok ? 'success' : 'failure',
        requestId: request.id,
        metadata: {
          method: request.body.method,
          extPath: request.body.extPath.split('?')[0] ?? request.body.extPath,
          statusCode: probeRes.data.statusCode,
          errorCode: probeRes.data.errorCode,
        },
      });

      return reply.code(200).send(probeRes.data);
    }
  );
}
