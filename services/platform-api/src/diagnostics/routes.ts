import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { AppManifestSchema } from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import { decryptUpstreamToken } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { ApiErrorEnvelopeSchema, OkResponseSchema } from '../schemas.js';
import { runConnectivityCheck } from './connectivity-check.js';
import {
  CURATED_PROBE_CATALOG,
  callProductionDiagnostics,
  summarizeBaseUrl,
  type ProductionProbePayload,
  type ProductionTracesPayload,
} from './production-client.js';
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
        summary:
          'Get diagnostics overview including auth realm, grants, upstream summary, and safe probe catalog',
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

  // 5. Layered connectivity & auth chain self-check
  typedApp.post(
    '/api/v1/diagnostics/connectivity-check',
    {
      schema: {
        tags: ['Diagnostics'],
        summary:
          'Run layered connectivity and authentication chain diagnostics across platform, enterprise identity, and production-api BFF',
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
      const result = await runConnectivityCheck(pool, config, session, request.id);
      return reply.code(200).send(result);
    }
  );

  // 6. Query sanitized BFF proxy traces from production-api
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
