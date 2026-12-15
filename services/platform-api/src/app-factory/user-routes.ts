import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { AppManifestSchema } from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession, type ActiveSessionRecord } from '../middleware/session.js';
import {
  ApiErrorEnvelopeSchema,
  FactoryAccessTicketResponseSchema,
  FactoryGeneratedAppIdParamsSchema,
  FactoryPreviewDescriptorSchema,
  PreviewIdParamsSchema,
} from '../schemas.js';
import { assessPreviewDescriptor } from './factory-schemas.js';
import {
  FactoryUpstreamUnavailableError,
  callFactoryInternal,
  resolveFactoryInternalConfig,
} from './internal-client.js';

async function hasEnabledGrant(
  pool: Pool,
  userId: string,
  appId: string
): Promise<boolean> {
  const res = await pool.query(
    `SELECT 1
     FROM app_grants g
     INNER JOIN apps a ON a.id = g.app_id
     WHERE g.user_id = $1 AND g.app_id = $2 AND a.enabled = true
     LIMIT 1`,
    [userId, appId]
  );
  return Boolean(res.rows[0]);
}

function requireFactoryIntegration(
  config: PlatformApiConfig,
  reply: FastifyReply,
  requestId: string
): ReturnType<typeof resolveFactoryInternalConfig> {
  const endpoint = resolveFactoryInternalConfig(config);
  if (!endpoint) {
    sendApiError(
      reply,
      503,
      'FACTORY_DISABLED',
      'App Factory integration is not configured',
      requestId
    );
    return null;
  }
  return endpoint;
}

function requireSession(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig
): ActiveSessionRecord | null {
  // Mutations: exact Origin + session-bound CSRF token are mandatory.
  return requireUnlockedSession(request, reply, config, true);
}

export function registerAppFactoryUserRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/me/app-factory/previews/:previewId',
    {
      schema: {
        tags: ['AppFactory'],
        summary: 'Resolve an App Factory preview descriptor for the current user',
        operationId: 'resolveAppFactoryPreview',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: PreviewIdParamsSchema,
        response: {
          200: FactoryPreviewDescriptorSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          502: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireSession(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { previewId } = request.params;

      // Feature access is gated by an enabled grant for the first-party Factory workspace.
      if (!(await hasEnabledGrant(pool, session.userId, 'factory.workspace'))) {
        return sendApiError(reply, 403, 'APP_FACTORY_FORBIDDEN', 'App Factory access is not granted', request.id);
      }

      const endpoint = requireFactoryIntegration(config, reply, request.id);
      if (!endpoint) return;

      let upstream;
      try {
        upstream = await callFactoryInternal(
          endpoint,
          `/internal/platform/previews/${encodeURIComponent(previewId)}`,
          { userId: session.userId, userLogin: session.user.login }
        );
      } catch (error) {
        if (error instanceof FactoryUpstreamUnavailableError) {
          return sendApiError(reply, 502, 'FACTORY_UNAVAILABLE', 'App Factory is temporarily unavailable', request.id);
        }
        throw error;
      }

      if (upstream.status === 404 || upstream.status === 410) {
        return sendApiError(reply, 404, 'PREVIEW_NOT_FOUND', 'Preview is unknown, expired, or not owned', request.id);
      }
      if (upstream.status !== 200) {
        return sendApiError(reply, 502, 'FACTORY_UNAVAILABLE', 'App Factory is temporarily unavailable', request.id);
      }

      const descriptor = FactoryPreviewDescriptorSchema.safeParse(upstream.body);
      if (!descriptor.success) {
        return sendApiError(reply, 502, 'BAD_FACTORY_RESPONSE', 'App Factory returned an invalid preview descriptor', request.id);
      }
      const assessment = assessPreviewDescriptor(descriptor.data, previewId);
      if (assessment === 'invalid') {
        return sendApiError(reply, 502, 'BAD_FACTORY_RESPONSE', 'App Factory returned an invalid preview descriptor', request.id);
      }
      if (assessment === 'unavailable') {
        return sendApiError(reply, 404, 'PREVIEW_NOT_FOUND', 'Preview is unknown, expired, or not owned', request.id);
      }

      return reply.code(200).send(descriptor.data);
    }
  );

  typedApp.post(
    '/api/v1/me/apps/:appId/access-ticket',
    {
      schema: {
        tags: ['AppFactory'],
        summary: 'Issue a gateway access ticket for a granted generated application',
        operationId: 'createGeneratedAppAccessTicket',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: FactoryGeneratedAppIdParamsSchema,
        response: {
          200: FactoryAccessTicketResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          502: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireSession(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { appId } = request.params;

      // Feature access is gated by an enabled grant for the first-party Factory workspace.
      if (!(await hasEnabledGrant(pool, session.userId, 'factory.workspace'))) {
        return sendApiError(reply, 403, 'APP_FACTORY_FORBIDDEN', 'App Factory access is not granted', request.id);
      }

      const grant = await pool.query<{ manifest: unknown }>(
        `SELECT a.manifest
         FROM app_grants g
         INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1 AND g.app_id = $2 AND a.enabled = true
         LIMIT 1`,
        [session.userId, appId]
      );
      const manifest = grant.rows[0]
        ? AppManifestSchema.safeParse(grant.rows[0].manifest)
        : null;
      if (!manifest?.success || manifest.data.trustMode !== 'trusted_internal') {
        return sendApiError(reply, 404, 'APP_NOT_FOUND', 'App is not installed or not granted', request.id);
      }

      const endpoint = requireFactoryIntegration(config, reply, request.id);
      if (!endpoint) return;

      let upstream;
      try {
        upstream = await callFactoryInternal(endpoint, '/internal/platform/access-ticket', {
          appId,
          userId: session.userId,
          userLogin: session.user.login,
        });
      } catch (error) {
        if (error instanceof FactoryUpstreamUnavailableError) {
          return sendApiError(reply, 502, 'FACTORY_UNAVAILABLE', 'App Factory is temporarily unavailable', request.id);
        }
        throw error;
      }

      if (upstream.status === 404 || upstream.status === 410) {
        return sendApiError(reply, 404, 'APP_NOT_FOUND', 'App is not installed or not granted', request.id);
      }
      if (upstream.status !== 200) {
        return sendApiError(reply, 502, 'FACTORY_UNAVAILABLE', 'App Factory is temporarily unavailable', request.id);
      }

      const access = FactoryAccessTicketResponseSchema.safeParse(upstream.body);
      if (!access.success) {
        return sendApiError(reply, 502, 'BAD_FACTORY_RESPONSE', 'App Factory returned an invalid access ticket', request.id);
      }
      let entryOrigin: string;
      try {
        entryOrigin = new URL(access.data.entry).origin;
      } catch {
        return sendApiError(reply, 502, 'BAD_FACTORY_RESPONSE', 'App Factory returned an invalid access entry', request.id);
      }
      if (!manifest.data.allowedOrigins.includes(entryOrigin)) {
        return sendApiError(reply, 502, 'BAD_FACTORY_RESPONSE', 'Access entry origin is not the assigned app origin', request.id);
      }

      return reply.code(200).send(access.data);
    }
  );
}
