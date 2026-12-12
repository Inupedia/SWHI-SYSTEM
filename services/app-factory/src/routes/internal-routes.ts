import { z } from 'zod';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  InternalPreviewDescriptorRequestSchema,
  RunnerCompleteRequestSchema,
  RunnerEventNotificationSchema,
  RunnerPrototypePreviewRequestSchema,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import { sendError } from '../auth/session.js';
import { sha256Hex, timingSafeEqualString } from '../auth/crypto.js';
import { appendJobEvent } from '../jobs/events.js';
import { handleRunnerCompletion, CompletionRejectedError } from '../jobs/completion.js';
import { redeemGatewayTicket } from '../gateway/tickets.js';
import { buildPreviewDescriptor, createAppAccessTicket, registerPrototypePreview } from '../preview/service.js';

const GatewayRedeemSchema = z
  .object({
    ticket: z.string().min(20).max(8192),
    appId: z.string().min(2).max(64),
    origin: z.string().url().max(256),
  })
  .strict();

const AccessTicketRequestSchema = z
  .object({
    appId: z.string().min(2).max(64),
    userId: z.string().min(1).max(64),
    userLogin: z.string().min(1).max(120),
  })
  .strict();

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
  config: AppFactoryConfig
): void {
  app.post('/internal/runner/events', async (request, reply) => {
    if (!requireRunnerToken(request, reply, config)) return;
    const parsed = RunnerEventNotificationSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid runner events', request.id);
    }
    const jobToken = request.headers['x-factory-job-token'];
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<{ id: string; runner_token_hash: string | null; stage: string; status: string }>(
        'SELECT id, runner_token_hash, stage, status FROM factory_jobs WHERE id = $1 FOR UPDATE',
        [parsed.data.jobId]
      );
      const row = result.rows[0];
      if (!row?.runner_token_hash || typeof jobToken !== 'string' || sha256Hex(jobToken) !== row.runner_token_hash) {
        await client.query('ROLLBACK');
        return sendError(reply, 401, 'UNAUTHORIZED_JOB', 'Invalid job token', request.id);
      }
      if (!['running', 'cancelling'].includes(row.status)) {
        await client.query('ROLLBACK');
        return sendError(reply, 409, 'JOB_NOT_RUNNING', 'Job is not executing', request.id);
      }

      let stage = row.stage;
      for (const event of parsed.data.events) {
        await appendJobEvent(client, row.id, event);
        if (event.type === 'stage.started' && event.stage) stage = event.stage;
      }
      await client.query(
        `UPDATE factory_jobs SET stage = $2, lease_expires_at = now() + interval '90 seconds',
           usage = usage || $4::jsonb,
           updated_at = CASE WHEN $3 THEN now() ELSE updated_at END WHERE id = $1`,
        [row.id, stage, parsed.data.events.length > 0, JSON.stringify(parsed.data.usage ?? {})]
      );
      await client.query('COMMIT');
      return reply.send({ ok: true });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });

  app.post('/internal/runner/prototype-preview', async (request, reply) => {
    if (!requireRunnerToken(request, reply, config)) return;
    const parsed = RunnerPrototypePreviewRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid prototype preview payload', request.id);
    }
    const jobToken = request.headers['x-factory-job-token'];
    if (typeof jobToken !== 'string' || jobToken.length < 16) {
      return sendError(reply, 401, 'UNAUTHORIZED_JOB', 'Invalid job token', request.id);
    }
    try {
      const result = await registerPrototypePreview(pool, config, {
        jobId: parsed.data.jobId,
        jobToken,
        relativePath: parsed.data.relativePath,
        sha256: parsed.data.sha256,
        title: parsed.data.title,
      });
      return reply.send(result);
    } catch (error) {
      const coded = error as { statusCode?: number; code?: string; message?: string };
      if (coded.statusCode && coded.code) {
        return sendError(reply, coded.statusCode, coded.code, coded.message ?? 'Prototype preview rejected', request.id);
      }
      throw error;
    }
  });

  app.post('/internal/runner/complete', async (request, reply) => {
    if (!requireRunnerToken(request, reply, config)) return;
    const parsed = RunnerCompleteRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      request.log.warn({ issues: parsed.error.issues }, 'invalid runner completion payload');
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid runner completion', request.id);
    }
    try {
      const result = await handleRunnerCompletion(
        { pool, config },
        { jobId: parsed.data.jobId, token: parsed.data.token, completion: parsed.data.completion }
      );
      return reply.send(result);
    } catch (error) {
      if (error instanceof CompletionRejectedError) {
        return sendError(reply, 409, 'COMPLETION_REJECTED', error.message, request.id);
      }
      throw error;
    }
  });

  app.post('/internal/gateway/redeem', async (request, reply) => {
    if (!requireInternalToken(request, reply, config)) return;
    const parsed = GatewayRedeemSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid gateway ticket', request.id);
    }
    const payload = await redeemGatewayTicket(pool, config, parsed.data.ticket, {
      appId: parsed.data.appId,
      origin: parsed.data.origin,
    });
    if (!payload) {
      return sendError(reply, 401, 'INVALID_GATEWAY_TICKET', 'Ticket is invalid or already used', request.id);
    }
    return reply.send({
      mode: payload.mode,
      appId: payload.appId,
      origin: payload.origin,
      version: payload.version,
      userId: payload.userId,
      expiresAt: payload.exp,
    });
  });

  app.post('/internal/platform/previews/:previewId', async (request, reply) => {
    if (!requireInternalToken(request, reply, config)) return;
    const parsed = InternalPreviewDescriptorRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid preview request', request.id);
    }
    try {
      const descriptor = await buildPreviewDescriptor(
        pool,
        config,
        (request.params as { previewId: string }).previewId,
        parsed.data.userId
      );
      return reply.send(descriptor);
    } catch (error) {
      const coded = error as { statusCode?: number; code?: string; message?: string };
      if (coded.statusCode && coded.code) {
        return sendError(reply, coded.statusCode, coded.code, coded.message ?? 'Preview unavailable', request.id);
      }
      throw error;
    }
  });

  app.post('/internal/platform/access-ticket', async (request, reply) => {
    if (!requireInternalToken(request, reply, config)) return;
    const parsed = AccessTicketRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid access ticket request', request.id);
    }
    try {
      const result = await createAppAccessTicket(pool, config, parsed.data.appId, {
        id: parsed.data.userId,
        login: parsed.data.userLogin,
      });
      return reply.send(result);
    } catch (error) {
      const coded = error as { statusCode?: number; code?: string; message?: string };
      if (coded.statusCode && coded.code) {
        return sendError(reply, coded.statusCode, coded.code, coded.message ?? 'Access unavailable', request.id);
      }
      throw error;
    }
  });
}
