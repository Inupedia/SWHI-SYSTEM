import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  CancelJobRequestSchema,
  CreateCreationRequestSchema,
  CreateRefinementRequestSchema,
  CreationIdSchema,
  InstallVersionRequestSchema,
  JobIdSchema,
  ListCreationsQuerySchema,
  OperationAcceptedResponseSchema,
  OperationIdSchema,
  PreviewRequestSchema,
  QaReportSchema,
  ResumeJobRequestSchema,
  RollbackRequestSchema,
  UninstallRequestSchema,
  UpdateCreationRequestSchema,
  VersionAcceptanceSchema,
  VersionIdSchema,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { isAdmin, requireFactorySession, sendError } from '../auth/session.js';
import {
  FactoryDomainError,
  createCreation,
  createRefinement,
  deleteCreation,
  renameCreation,
} from '../domain/creations.js';
import { listCreationSummaries, decodeCursor, loadCreationDetail, loadJobEvents, loadJobSnapshot, loadRefinementHistory } from '../jobs/snapshot.js';
import { cancelJob } from '../jobs/cancel.js';
import { resumeJob } from '../jobs/resume.js';
import type { RunnerClient } from '../runner/client.js';
import { requestPreviewForJob } from '../preview/service.js';
import { recordFactoryAudit } from '../audit/audit.js';
import {
  loadLatestOperation,
  loadOperation,
  installVersion,
  rollbackVersion,
  uninstallApp,
} from '../release/operations.js';

export interface RouteDeps {
  pool: Pool;
  config: AppFactoryConfig;
  platform: PlatformAuthClient;
  runner: RunnerClient;
}

function handleDomainError(error: unknown, reply: import('fastify').FastifyReply, requestId: string): boolean {
  if (error instanceof FactoryDomainError) {
    sendError(reply, error.statusCode, error.code, error.message, requestId);
    return true;
  }
  const coded = error as { statusCode?: number; code?: string; message?: string };
  if (coded?.statusCode && coded?.code) {
    sendError(reply, coded.statusCode, coded.code, coded.message ?? 'Request rejected', requestId);
    return true;
  }
  return false;
}

export function registerFactoryRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { pool, config, platform, runner } = deps;

  const auth = (
    request: import('fastify').FastifyRequest,
    reply: import('fastify').FastifyReply
  ) => requireFactorySession(request, reply, pool, config, platform);

  app.get('/api/v1/app-factory/creations', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const parsed = ListCreationsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid pagination parameters', request.id);
    }
    const cursor = parsed.data.cursor ? decodeCursor(parsed.data.cursor) : null;
    const result = await listCreationSummaries(pool, session.user.id, cursor, parsed.data.limit);
    return reply.send(result);
  });

  app.post('/api/v1/app-factory/creations', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const parsed = CreateCreationRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid request', request.id);
    }
    try {
      const result = await createCreation(pool, config, session, parsed.data);
      await recordFactoryAudit(pool, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'factory.creation.create',
        targetType: 'creation',
        targetId: result.creationId,
        outcome: 'success',
        requestId: request.id,
        metadata: { jobId: result.jobId },
      });
      return reply.code(202).send(result);
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.get('/api/v1/app-factory/creations/:id', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const creationId = (request.params as { id: string }).id;
    if (!CreationIdSchema.safeParse(creationId).success) {
      return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    }
    const ownerCheck = await pool.query<{ owner_user_id: string }>(
      'SELECT owner_user_id FROM factory_creations WHERE id = $1',
      [creationId]
    );
    if (ownerCheck.rows[0]?.owner_user_id !== session.user.id) {
      return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    }
    const [detail, latestOperation, refinementHistory] = await Promise.all([
      loadCreationDetail(pool, creationId),
      loadLatestOperation(pool, creationId, session.user.id),
      loadRefinementHistory(pool, creationId, session.user.id),
    ]);
    if (!detail) return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    return reply.send({ ...detail, latestOperation, refinementHistory });
  });

  app.patch('/api/v1/app-factory/creations/:id', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const creationId = (request.params as { id: string }).id;
    if (!CreationIdSchema.safeParse(creationId).success) {
      return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    }
    const parsed = UpdateCreationRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid request', request.id);
    }
    try {
      const updated = await renameCreation(pool, session, creationId, parsed.data.title);
      await recordFactoryAudit(pool, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'factory.creation.rename',
        targetType: 'creation',
        targetId: creationId,
        outcome: 'success',
        requestId: request.id,
        metadata: { title: updated.title },
      });
      return reply.send(updated);
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.delete('/api/v1/app-factory/creations/:id', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const creationId = (request.params as { id: string }).id;
    if (!CreationIdSchema.safeParse(creationId).success) {
      return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    }
    try {
      const result = await deleteCreation(pool, config, session, creationId);
      await recordFactoryAudit(pool, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'factory.creation.delete',
        targetType: 'creation',
        targetId: creationId,
        outcome: 'success',
        requestId: request.id,
        metadata: { appId: result.appId },
      });
      return reply.send({ deleted: true });
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.post('/api/v1/app-factory/creations/:id/refinements', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const creationId = (request.params as { id: string }).id;
    if (!CreationIdSchema.safeParse(creationId).success) {
      return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    }
    const parsed = CreateRefinementRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid request', request.id);
    }
    try {
      const result = await createRefinement(pool, config, session, creationId, parsed.data);
      return reply.code(202).send(result);
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.get('/api/v1/app-factory/jobs/:id', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const jobId = (request.params as { id: string }).id;
    if (!JobIdSchema.safeParse(jobId).success) {
      return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
    }
    const owner = await pool.query<{ owner_user_id: string }>(
      'SELECT owner_user_id FROM factory_jobs WHERE id = $1',
      [jobId]
    );
    if (owner.rows[0]?.owner_user_id !== session.user.id) {
      return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
    }
    const snapshot = await loadJobSnapshot(pool, jobId);
    if (!snapshot) return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
    return reply.send(snapshot);
  });

  app.get('/api/v1/app-factory/jobs/:id/events', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const jobId = (request.params as { id: string }).id;
    if (!JobIdSchema.safeParse(jobId).success) {
      return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
    }
    const query = request.query as { after?: string; limit?: string };
    const after = Math.max(0, Number.parseInt(query.after ?? '0', 10) || 0);
    const limit = Math.min(200, Math.max(1, Number.parseInt(query.limit ?? '100', 10) || 100));
    const owner = await pool.query<{ owner_user_id: string }>(
      'SELECT owner_user_id FROM factory_jobs WHERE id = $1',
      [jobId]
    );
    if (owner.rows[0]?.owner_user_id !== session.user.id) {
      return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
    }
    const page = await loadJobEvents(pool, jobId, after, limit);
    return reply.send({ jobId, ...page });
  });

  app.post('/api/v1/app-factory/jobs/:id/cancel', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const jobId = (request.params as { id: string }).id;
    if (!JobIdSchema.safeParse(jobId).success) {
      return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
    }
    const parsed = CancelJobRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid cancel request', request.id);
    }
    try {
      const result = await cancelJob(pool, config, runner, session, jobId);
      return reply.send(result);
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.post('/api/v1/app-factory/jobs/:id/resume', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const jobId = (request.params as { id: string }).id;
    if (!JobIdSchema.safeParse(jobId).success) {
      return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
    }
    const parsed = ResumeJobRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid resume request', request.id);
    }
    const privileged = Boolean(
      parsed.data.approvedAdditionalBudget?.modelCalls ||
      parsed.data.approvedAdditionalBudget?.tokens ||
      parsed.data.allowProviderMigration
    );
    if (privileged && !isAdmin(session)) {
      return sendError(reply, 403, 'FORBIDDEN', '追加预算或授权跨模型迁移需要管理员权限', request.id);
    }
    try {
      const result = await resumeJob(pool, config, session.user.id, jobId, parsed.data);
      if (privileged) {
        await recordFactoryAudit(pool, {
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          action: 'factory.job.resume.authorized',
          targetType: 'job',
          targetId: jobId,
          outcome: 'success',
          requestId: request.id,
          metadata: {
            approvedAdditionalBudget: parsed.data.approvedAdditionalBudget ?? null,
            allowProviderMigration: Boolean(parsed.data.allowProviderMigration),
          },
        });
      }
      return reply.code(202).send(result);
    } catch (error) {
      if (!handleDomainError(error, reply, request.id)) throw error;
    }
  });

  app.post('/api/v1/app-factory/jobs/:id/preview', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const jobId = (request.params as { id: string }).id;
    if (!JobIdSchema.safeParse(jobId).success) {
      return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
    }
    const parsed = PreviewRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid preview request', request.id);
    }
    try {
      const result = await requestPreviewForJob(pool, config, session, jobId, parsed.data.versionId);
      return reply.send(result);
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.get('/api/v1/app-factory/creations/:id/versions/:versionId/acceptance', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const { id, versionId } = request.params as { id: string; versionId: string };
    if (!CreationIdSchema.safeParse(id).success || !VersionIdSchema.safeParse(versionId).success) {
      return sendError(reply, 404, 'VERSION_NOT_FOUND', '未找到该版本', request.id);
    }
    const result = await pool.query<{ reports: Record<string, unknown> }>(
      `SELECT v.reports FROM factory_versions v JOIN factory_creations c ON c.id = v.creation_id
       WHERE c.id = $1 AND v.id = $2 AND c.owner_user_id = $3`,
      [id, versionId, session.user.id]
    );
    const reports = result.rows[0]?.reports;
    if (!reports) return sendError(reply, 404, 'VERSION_NOT_FOUND', '未找到该版本', request.id);
    const release = VersionAcceptanceSchema.shape.release.safeParse(reports.release);
    const visual = VersionAcceptanceSchema.shape.visualReport.safeParse(reports.visualReport);
    const qaReports = (Array.isArray(reports.qaReports) ? reports.qaReports : []).flatMap((report) => {
      const parsed = QaReportSchema.safeParse(report);
      return parsed.success ? [parsed.data] : [];
    });
    return reply.send(VersionAcceptanceSchema.parse({
      release: release.success ? release.data : null,
      qaReports,
      visualReport: visual.success ? visual.data : null,
    }));
  });

  app.post('/api/v1/app-factory/creations/:id/releases/:version/install', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const params = request.params as { id: string; version: string };
    if (!CreationIdSchema.safeParse(params.id).success) {
      return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    }
    const parsed = InstallVersionRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid request', request.id);
    }
    try {
      const result = await installVersion(
        { pool, config, platform },
        session,
        params.id,
        params.version,
        parsed.data.expectedRevision,
        parsed.data.idempotencyKey
      );
      return reply.code(202).send(OperationAcceptedResponseSchema.parse(result));
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.post('/api/v1/app-factory/creations/:id/rollback', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const creationId = (request.params as { id: string }).id;
    if (!CreationIdSchema.safeParse(creationId).success) {
      return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    }
    const parsed = RollbackRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid request', request.id);
    }
    try {
      const result = await rollbackVersion(
        { pool, config, platform },
        session,
        creationId,
        parsed.data.versionId,
        parsed.data.expectedRevision,
        parsed.data.idempotencyKey
      );
      return reply.code(202).send(OperationAcceptedResponseSchema.parse(result));
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.post('/api/v1/app-factory/creations/:id/uninstall', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const creationId = (request.params as { id: string }).id;
    if (!CreationIdSchema.safeParse(creationId).success) {
      return sendError(reply, 404, 'CREATION_NOT_FOUND', '未找到该应用', request.id);
    }
    const parsed = UninstallRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid request', request.id);
    }
    try {
      const result = await uninstallApp(
        { pool, config, platform },
        session,
        creationId,
        parsed.data.expectedRevision,
        parsed.data.idempotencyKey
      );
      return reply.code(202).send(OperationAcceptedResponseSchema.parse(result));
    } catch (error) {
      if (handleDomainError(error, reply, request.id)) return;
      throw error;
    }
  });

  app.get('/api/v1/app-factory/operations/:id', async (request, reply) => {
    const session = await auth(request, reply);
    if (!session) return;
    const operationId = (request.params as { id: string }).id;
    if (!OperationIdSchema.safeParse(operationId).success) {
      return sendError(reply, 404, 'OPERATION_NOT_FOUND', '未找到该操作', request.id);
    }
    const operation = await loadOperation(pool, operationId, session.user.id);
    if (!operation) return sendError(reply, 404, 'OPERATION_NOT_FOUND', '未找到该操作', request.id);
    return reply.send(operation);
  });
}
