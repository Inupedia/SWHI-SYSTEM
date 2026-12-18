import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { sendError, timingSafeEqualString } from '../auth/session.js';
import type { ProductionApiConfig } from '../config/env.js';
import {
  executeDiagnosticProbe,
  executePublicDocsProbe,
} from '../ext/diagnostics-probe.js';
import type { EnterpriseProxyTraceBuffer } from '../ext/trace-buffer.js';
import type { UpstreamTokenCache } from '../ext/token-cache.js';

function requireDiagnosticsEnabledAndToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: ProductionApiConfig
): boolean {
  // Fail closed with 404 when DIAGNOSTICS_ENABLED is off
  if (!config.diagnosticsEnabled) {
    sendError(reply, 404, 'NOT_FOUND', 'Route not found', request.id);
    return false;
  }
  const auth = request.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Missing Bearer provider token', request.id);
    return false;
  }
  const token = auth.slice('Bearer '.length);
  if (!timingSafeEqualString(token, config.providerToken)) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Invalid Bearer provider token', request.id);
    return false;
  }
  return true;
}

const TraceQuerySchema = z.object({
  userId: z.string().max(128).optional(),
  scope: z.enum(['self', 'all']).default('self'),
  domain: z.enum(['pm', 'system', 'resource']).optional(),
  outcome: z.enum(['success', 'client_error', 'upstream_error', 'timeout', 'auth_error']).optional(),
  search: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const ProbeBodySchema = z.object({
  actorUserId: z.string().min(1).max(128),
  actorLogin: z.string().min(1).max(128),
  platformBusinessSessionId: z.string().min(1).max(128),
  method: z.enum(['GET', 'POST']),
  extPath: z.string().min(1).max(400),
  body: z.record(z.string(), z.unknown()).optional(),
});

const PublicDocsBodySchema = z.object({
  domain: z.enum(['pm', 'system', 'resource']),
});

function summarizeBaseUrlOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

/**
 * Internal diagnostics routes consumed strictly by @swhi/platform-api over the private Docker network.
 * Blocked from external browsers by Nginx (`location ^~ /api/v1/internal/ { return 404; }`) and
 * gated by `DIAGNOSTICS_ENABLED=true` + Bearer `PROVIDER_TOKEN`.
 */
export function registerDiagnosticsRoutes(
  app: FastifyInstance,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient,
  tokenCache: UpstreamTokenCache,
  traceBuffer: EnterpriseProxyTraceBuffer
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/internal/diagnostics/traces',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        querystring: TraceQuerySchema,
      },
      preValidation: async (request, reply) => {
        if (!requireDiagnosticsEnabledAndToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const q = request.query;
      const traces = traceBuffer.query({
        userId: q.userId,
        scope: q.scope,
        domain: q.domain,
        outcome: q.outcome,
        search: q.search,
        limit: q.limit,
      });

      const ent = config.enterprise;
      return reply.code(200).send({
        service: 'production-api',
        enterprise: {
          configured: Boolean(ent),
          pmBaseUrl: summarizeBaseUrlOrigin(ent?.pmBaseUrl),
          systemBaseUrl: summarizeBaseUrlOrigin(ent?.systemBaseUrl),
          resourceBaseUrl: summarizeBaseUrlOrigin(ent?.resourceBaseUrl),
          appIdConfigured: Boolean(ent?.appId),
          clientIdConfigured: Boolean(ent?.clientId),
          requestTimeoutMs: ent?.requestTimeoutMs ?? null,
          streamTimeoutMs: ent?.streamTimeoutMs ?? null,
        },
        totalBuffered: traceBuffer.size(),
        traces,
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/diagnostics/probe',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: ProbeBodySchema,
      },
      preValidation: async (request, reply) => {
        if (!requireDiagnosticsEnabledAndToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const result = await executeDiagnosticProbe({
        input: request.body,
        enterprise: config.enterprise,
        platformClient,
        tokenCache,
        traceBuffer,
      });
      return reply.code(200).send(result);
    }
  );

  typedApp.post(
    '/api/v1/internal/diagnostics/public-docs-check',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: PublicDocsBodySchema,
      },
      preValidation: async (request, reply) => {
        if (!requireDiagnosticsEnabledAndToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const result = await executePublicDocsProbe(request.body.domain, config.enterprise);
      return reply.code(200).send(result);
    }
  );
}
