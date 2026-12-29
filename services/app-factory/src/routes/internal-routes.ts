import type { AiInternalClient } from '@swhi/service-kit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { createFactoryAiClient, settleFactoryJobAiLease } from '../ai/policy-helper.js';
import type { AppFactoryConfig } from '../config/env.js';
import { sendError } from '../auth/session.js';
import { sha256Hex, timingSafeEqualString } from '../auth/crypto.js';
import { appendJobEvent } from '../jobs/events.js';
import { CompletionRejectedError, handleRunnerCompletion } from '../jobs/completion.js';
import { redeemGatewayTicket } from '../gateway/tickets.js';
import {
  buildPreviewDescriptor,
  createAppAccessTicket,
  registerPrototypePreview,
} from '../preview/service.js';
import {
  AccessTicketRequestSchema,
  AccessTicketResponseSchema,
  ApiErrorEnvelopeSchema,
  GatewayRedeemRequestSchema,
  GatewayRedeemResponseSchema,
  InternalPreviewDescriptorRequestSchema,
  OkResponseSchema,
  PreviewDescriptorSchema,
  PreviewIdParamsSchema,
  PreviewResponseSchema,
  RunnerCompleteRequestSchema,
  RunnerCompleteResponseSchema,
  RunnerEventNotificationSchema,
  RunnerPrototypePreviewRequestSchema,
} from '../schemas.js';

function requireGatewayToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AppFactoryConfig
): boolean {
  const expected = config.gatewayInternalToken ?? config.internalToken;
  const provided = request.headers['x-factory-internal-token'];
  if (typeof provided !== 'string' || !timingSafeEqualString(provided, expected)) {
    sendError(reply, 401, 'UNAUTHORIZED_GATEWAY', 'Invalid gateway credential', request.id);
    return false;
  }
  return true;
}

function requireInternalToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AppFactoryConfig,
  header = 'x-factory-internal-token'
): boolean {
  const provided = request.headers[header];
  if (typeof provided !== 'string' || !timingSafeEqualString(provided, config.internalToken)) {
    sendError(reply, 401, 'UNAUTHORIZED_INTERNAL', 'Invalid internal credential', request.id);
    return false;
  }
  return true;
}

function requireRunnerToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AppFactoryConfig
): boolean {
  const provided = request.headers['x-factory-runner-token'];
  if (typeof provided !== 'string' || !timingSafeEqualString(provided, config.runnerToken)) {
    sendError(reply, 401, 'UNAUTHORIZED_RUNNER', 'Invalid runner credential', request.id);
    return false;
  }
  return true;
}

export function registerInternalRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: AppFactoryConfig,
  aiClient?: AiInternalClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const requireRunnerPreValidation = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!requireRunnerToken(request, reply, config)) return reply;
  };

  const requireInternalPreValidation = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!requireInternalToken(request, reply, config)) return reply;
  };

  const requireGatewayPreValidation = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!requireGatewayToken(request, reply, config)) return reply;
  };

  typedApp.post(
    '/internal/runner/events',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Ingest job progress events and usage telemetry from the isolated Runner',
        operationId: 'ingestInternalRunnerEvents',
        body: RunnerEventNotificationSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireRunnerPreValidation,
    },
    async (request, reply) => {
      const payload = request.body;
      const jobToken = request.headers['x-factory-job-token'];
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query<{
          id: string;
          runner_token_hash: string | null;
          stage: string;
          status: string;
        }>(
          'SELECT id, runner_token_hash, stage, status FROM factory_jobs WHERE id = $1 FOR UPDATE',
          [payload.jobId]
        );
        const row = result.rows[0];
        if (
          !row?.runner_token_hash ||
          typeof jobToken !== 'string' ||
          sha256Hex(jobToken) !== row.runner_token_hash
        ) {
          await client.query('ROLLBACK');
          return sendError(reply, 401, 'UNAUTHORIZED_JOB', 'Invalid job token', request.id);
        }
        if (!['running', 'cancelling'].includes(row.status)) {
          await client.query('ROLLBACK');
          return sendError(reply, 409, 'JOB_NOT_RUNNING', 'Job is not executing', request.id);
        }

        let stage = row.stage;
        for (const event of payload.events) {
          await appendJobEvent(client, row.id, event);
          if (event.type === 'stage.started' && event.stage) stage = event.stage;
        }
        await client.query(
          `UPDATE factory_jobs SET stage = $2, lease_expires_at = now() + interval '90 seconds',
             usage = usage || $4::jsonb,
             updated_at = CASE WHEN $3 THEN now() ELSE updated_at END WHERE id = $1`,
          [row.id, stage, payload.events.length > 0, JSON.stringify(payload.usage ?? {})]
        );
        await client.query('COMMIT');
        return reply.code(200).send({ ok: true });
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
  );

  typedApp.post(
    '/internal/runner/renew-lease',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Renew short-lived AI proxy access credential for a running App Factory job',
        operationId: 'renewInternalRunnerAiLease',
        body: z.object({ jobId: z.string().uuid() }).strict(),
        response: {
          200: z.object({
            apiKey: z.string(),
            accessTokenExpiresAt: z.string().optional(),
          }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireRunnerPreValidation,
    },
    async (request, reply) => {
      const jobToken = request.headers['x-factory-job-token'];
      const { rows } = await pool.query<{
        id: string;
        runner_token_hash: string | null;
        status: string;
        ai_lease_id: string | null;
      }>(
        `SELECT id, runner_token_hash, status, budget->>'aiLeaseId' AS ai_lease_id
         FROM factory_jobs WHERE id = $1`,
        [request.body.jobId]
      );
      const row = rows[0];
      if (
        !row?.runner_token_hash ||
        typeof jobToken !== 'string' ||
        sha256Hex(jobToken) !== row.runner_token_hash
      ) {
        return sendError(reply, 401, 'UNAUTHORIZED_JOB', 'Invalid job token', request.id);
      }
      if (row.status !== 'running' || !row.ai_lease_id) {
        return sendError(reply, 409, 'JOB_NOT_RUNNING', 'Job lease is not active', request.id);
      }
      const ai = aiClient ?? createFactoryAiClient(config);
      if (typeof ai.renewLease !== 'function') {
        return sendError(reply, 503, 'AI_RENEW_UNSUPPORTED', 'Lease renewal unavailable', request.id);
      }
      try {
        const renewed = await ai.renewLease(row.ai_lease_id, {
          shortCredentialTtlSeconds: 900,
        });
        return reply.code(200).send({
          apiKey: renewed.leaseToken,
          ...(renewed.accessTokenExpiresAt
            ? { accessTokenExpiresAt: renewed.accessTokenExpiresAt }
            : {}),
        });
      } catch (err) {
        const coded = err as { statusCode?: number; code?: string; message?: string };
        return sendError(
          reply,
          coded.statusCode && coded.statusCode >= 400 ? coded.statusCode : 503,
          coded.code ?? 'LEASE_RENEW_FAILED',
          coded.message ?? '租约续签失败',
          request.id
        );
      }
    }
  );

  typedApp.post(
    '/internal/runner/prototype-preview',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Register an early Design-stage prototype bundle for isolated preview',
        operationId: 'registerInternalPrototypePreview',
        body: RunnerPrototypePreviewRequestSchema,
        response: {
          200: PreviewResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireRunnerPreValidation,
    },
    async (request, reply) => {
      const payload = request.body;
      const jobToken = request.headers['x-factory-job-token'];
      if (typeof jobToken !== 'string' || jobToken.length < 16) {
        return sendError(reply, 401, 'UNAUTHORIZED_JOB', 'Invalid job token', request.id);
      }
      try {
        const result = await registerPrototypePreview(pool, config, {
          jobId: payload.jobId,
          jobToken,
          relativePath: payload.relativePath,
          sha256: payload.sha256,
          title: payload.title,
        });
        return reply.code(200).send(result);
      } catch (error) {
        const coded = error as { statusCode?: number; code?: string; message?: string };
        if (coded.statusCode && coded.code) {
          return sendError(
            reply,
            coded.statusCode,
            coded.code,
            coded.message ?? 'Prototype preview rejected',
            request.id
          );
        }
        throw error;
      }
    }
  );

  typedApp.post(
    '/internal/runner/complete',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Verify and settle a Runner job completion report and its evidence artifacts',
        operationId: 'completeInternalRunnerJob',
        body: RunnerCompleteRequestSchema,
        response: {
          200: RunnerCompleteResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireRunnerPreValidation,
    },
    async (request, reply) => {
      const payload = request.body;
      try {
        const result = await handleRunnerCompletion(
          { pool, config },
          { jobId: payload.jobId, token: payload.token, completion: payload.completion }
        );
        const finalStatus = result.status ?? payload.completion.status;
        const leaseStatus =
          finalStatus === 'succeeded'
            ? 'completed'
            : finalStatus === 'cancelled'
              ? 'cancelled'
              : 'failed';
        await settleFactoryJobAiLease(pool, aiClient, payload.jobId, leaseStatus);
        return reply.code(200).send(result);
      } catch (error) {
        if (error instanceof CompletionRejectedError) {
          return sendError(reply, 409, 'COMPLETION_REJECTED', error.message, request.id);
        }
        throw error;
      }
    }
  );

  typedApp.post(
    '/internal/gateway/redeem',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Redeem a one-time signed gateway access ticket for the static artifact gateway',
        operationId: 'redeemInternalGatewayTicket',
        body: GatewayRedeemRequestSchema,
        response: {
          200: GatewayRedeemResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireGatewayPreValidation,
    },
    async (request, reply) => {
      const payload = await redeemGatewayTicket(pool, config, request.body.ticket, {
        appId: request.body.appId,
        origin: request.body.origin,
      });
      if (!payload) {
        return sendError(
          reply,
          401,
          'INVALID_GATEWAY_TICKET',
          'Ticket is invalid or already used',
          request.id
        );
      }
      return reply.code(200).send({
        mode: payload.mode,
        appId: payload.appId,
        origin: payload.origin,
        version: payload.version,
        userId: payload.userId,
        expiresAt: payload.exp,
      });
    }
  );

  typedApp.post(
    '/internal/platform/previews/:previewId',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Resolve a server-signed preview descriptor for an authenticated Platform API user',
        operationId: 'resolveInternalPreviewDescriptor',
        params: PreviewIdParamsSchema,
        body: InternalPreviewDescriptorRequestSchema,
        response: {
          200: PreviewDescriptorSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          500: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireInternalPreValidation,
    },
    async (request, reply) => {
      try {
        const descriptor = await buildPreviewDescriptor(
          pool,
          config,
          request.params.previewId,
          request.body.userId
        );
        return reply.code(200).send(descriptor);
      } catch (error) {
        const coded = error as { statusCode?: number; code?: string; message?: string };
        if (coded.statusCode && coded.code) {
          return sendError(
            reply,
            coded.statusCode,
            coded.code,
            coded.message ?? 'Preview unavailable',
            request.id
          );
        }
        throw error;
      }
    }
  );

  typedApp.post(
    '/internal/platform/access-ticket',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Mint a one-time gateway access ticket for an installed generated app',
        operationId: 'createInternalAppAccessTicket',
        body: AccessTicketRequestSchema,
        response: {
          200: AccessTicketResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireInternalPreValidation,
    },
    async (request, reply) => {
      try {
        const result = await createAppAccessTicket(pool, config, request.body.appId, {
          id: request.body.userId,
          login: request.body.userLogin,
        });
        return reply.code(200).send(result);
      } catch (error) {
        const coded = error as { statusCode?: number; code?: string; message?: string };
        if (coded.statusCode && coded.code) {
          return sendError(
            reply,
            coded.statusCode,
            coded.code,
            coded.message ?? 'Access unavailable',
            request.id
          );
        }
        throw error;
      }
    }
  );
}
