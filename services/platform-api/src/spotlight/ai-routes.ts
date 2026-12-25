import {
  AiInternalClientError,
  createAiInternalClient,
  type AiInternalClient,
} from '@swhi/service-kit';
import {
  AiAvailabilitySchema,
  AiCallerIdSchema,
  AppManifestSchema,
  hasPermission,
  SpotlightAiIntentRequestSchema,
  SpotlightAiIntentResponseSchema,
  type AiAvailability,
  type AiCallerId,
  type AppManifest,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';

const AiAvailabilityQuerySchema = z.object({
  callerAppId: AiCallerIdSchema.optional(),
});

const UNCONFIGURED_AVAILABILITY: AiAvailability = {
  configured: false,
  appEnabled: false,
  supportsVision: false,
  supportsReasoning: false,
  provider: null,
  providerLabel: null,
  defaultModel: null,
};

function buildAiClientForCaller(
  config: PlatformApiConfig,
  callerAppId: AiCallerId
): AiInternalClient | null {
  if (!config.aiApiInternalUrl || !config.aiInternalToken) {
    return null;
  }
  return createAiInternalClient({
    aiApiInternalUrl: config.aiApiInternalUrl,
    internalToken: config.aiInternalToken,
    callerAppId,
  });
}

interface GrantedTrustedAppInfo {
  manifest: AppManifest;
  grantedPermissions: string[] | null;
}

async function loadGrantedTrustedApps(
  pool: Pool,
  userId: string
): Promise<Map<string, GrantedTrustedAppInfo>> {
  const res = await pool.query<{
    app_id: string;
    manifest: unknown;
    granted_permissions?: string[] | null;
  }>(
    `SELECT g.app_id, a.manifest, g.granted_permissions
     FROM app_grants g
     INNER JOIN apps a ON a.id = g.app_id
     WHERE g.user_id = $1 AND a.enabled = true`,
    [userId]
  );
  const granted = new Map<string, GrantedTrustedAppInfo>();
  for (const row of res.rows) {
    const parsed = AppManifestSchema.safeParse(row.manifest);
    if (parsed.success && (parsed.data.trustMode ?? 'trusted_internal') === 'trusted_internal') {
      granted.set(row.app_id, {
        manifest: parsed.data,
        grantedPermissions: Array.isArray(row.granted_permissions) ? row.granted_permissions : null,
      });
    }
  }
  return granted;
}

export function registerSpotlightAiRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/me/ai/availability',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Query centralized AI Center availability and policy status for Spotlight or a granted app',
        operationId: 'getMeAiAvailability',
        security: [{ sessionCookie: [] }],
        querystring: AiAvailabilityQuerySchema,
        response: {
          200: AiAvailabilitySchema,
          400: ApiErrorEnvelopeSchema,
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
      const callerAppId: AiCallerId = request.query.callerAppId ?? 'system.spotlight';
      if (callerAppId !== 'system.spotlight') {
        const grantedApps = await loadGrantedTrustedApps(pool, session.userId);
        if (!grantedApps.has(callerAppId)) {
          return reply.code(200).send(UNCONFIGURED_AVAILABILITY);
        }
      }
      const aiClient = buildAiClientForCaller(config, callerAppId);
      if (!aiClient) {
        return reply.code(200).send(UNCONFIGURED_AVAILABILITY);
      }
      try {
        const status = await aiClient.getStatus();
        return reply.code(200).send({
          configured: status.configured,
          appEnabled: status.appEnabled,
          supportsVision: status.supportsVision,
          supportsReasoning: status.supportsReasoning,
          provider: status.provider,
          providerLabel: status.providerLabel,
          defaultModel: status.defaultModel,
        });
      } catch {
        return reply.code(200).send(UNCONFIGURED_AVAILABILITY);
      }
    }
  );

  typedApp.post(
    '/api/v1/me/spotlight/ai-intent',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Resolve a natural-language Spotlight query into an authorized app action preview',
        operationId: 'resolveMeSpotlightAiIntent',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: SpotlightAiIntentRequestSchema,
        response: {
          200: SpotlightAiIntentResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const aiClient = buildAiClientForCaller(config, 'system.spotlight');
      if (!aiClient) {
        return sendApiError(
          reply,
          503,
          'AI_NOT_CONFIGURED',
          'AI 中心服务尚未接入平台网关',
          request.id
        );
      }

      const grantedApps = await loadGrantedTrustedApps(pool, session.userId);
      const filteredActions = request.body.availableActions.filter((action) => {
        const grant = grantedApps.get(action.appId);
        if (!grant) return false;
        if (action.source === 'manifest') {
          const declared = (grant.manifest.spotlightCommands ?? []).find(
            (c) => c.id === action.commandId
          );
          if (!declared) return false;
          if (
            declared.requiredPermission &&
            grant.grantedPermissions !== null &&
            !hasPermission(grant.grantedPermissions, declared.requiredPermission)
          ) {
            return false;
          }
        }
        return true;
      });
      if (filteredActions.length === 0) {
        return reply.code(200).send({
          matched: false,
          summary: '当前没有可供智能匹配的应用动作',
          confidence: 'low',
          action: null,
        });
      }

      const activeContext =
        request.body.activeContext && grantedApps.has(request.body.activeContext.appId)
          ? request.body.activeContext
          : null;

      try {
        const resolved = await aiClient.resolveSpotlightIntent({
          query: request.body.query,
          activeContext,
          availableActions: filteredActions,
          actorUserId: session.userId,
          actorLogin: session.user.login,
        });
        return reply.code(200).send(resolved);
      } catch (error) {
        if (error instanceof AiInternalClientError) {
          const status =
            error.code === 'AI_BUDGET_EXHAUSTED'
              ? 429
              : error.statusCode >= 400 && error.statusCode < 600
                ? error.statusCode
                : 503;
          return sendApiError(reply, status, error.code, error.message, request.id);
        }
        return sendApiError(
          reply,
          503,
          'AI_UPSTREAM_UNAVAILABLE',
          'AI 意图解析服务暂时不可用，请稍后重试',
          request.id
        );
      }
    }
  );
}
