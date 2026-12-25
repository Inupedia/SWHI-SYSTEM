import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { QaReportSchema } from '@swhi/app-factory-contracts';
import type { AiInternalClient } from '@swhi/service-kit';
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
import {
  decodeCursor,
  listCreationSummaries,
  loadCreationDetail,
  loadJobEvents,
  loadJobSnapshot,
  loadRefinementHistory,
} from '../jobs/snapshot.js';
import { cancelJob } from '../jobs/cancel.js';
import { resumeJob } from '../jobs/resume.js';
import type { RunnerClient } from '../runner/client.js';
import { requestPreviewForJob } from '../preview/service.js';
import { recordFactoryAudit } from '../audit/audit.js';
import {
  installVersion,
  loadLatestOperation,
  loadOperation,
  rollbackVersion,
  uninstallApp,
} from '../release/operations.js';
import {
  ApiErrorEnvelopeSchema,
  CancelJobRequestSchema,
  CancelJobResponseSchema,
  CreateCreationRequestSchema,
  CreateCreationResponseSchema,
  CreateRefinementRequestSchema,
  CreationDetailSchema,
  CreationIdParamsSchema,
  CreationReleaseParamsSchema,
  CreationVersionParamsSchema,
  DeleteCreationResponseSchema,
  InstallVersionRequestSchema,
  JobAcceptedResponseSchema,
  JobEventPageSchema,
  JobEventsQuerySchema,
  JobIdParamsSchema,
  JobSnapshotSchema,
  ListCreationsQuerySchema,
  ListCreationsResponseSchema,
  OperationAcceptedResponseSchema,
  OperationIdParamsSchema,
  PreviewRequestSchema,
  PreviewResponseSchema,
  ReleaseOperationSchema,
  RenameCreationResponseSchema,
  ResumeJobRequestSchema,
  RollbackRequestSchema,
  UninstallRequestSchema,
  UpdateCreationRequestSchema,
  VersionAcceptanceSchema,
} from '../schemas.js';

export interface RouteDeps {
  pool: Pool;
  config: AppFactoryConfig;
  platform: PlatformAuthClient;
  runner: RunnerClient;
  aiClient?: AiInternalClient;
}

function handleDomainError(error: unknown, reply: FastifyReply, requestId: string): boolean {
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
  const { pool, config, platform, runner, aiClient } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const requireSessionPreValidation = async (request: FastifyRequest, reply: FastifyReply) => {
    const session = await requireFactorySession(request, reply, pool, config, platform);
    if (!session) return reply;
    request.factorySession = session;
  };

  typedApp.get(
    '/api/v1/app-factory/creations',
    {
      schema: {
        tags: ['Creations'],
        summary: 'List generated app creations owned by the current user with cursor pagination',
        operationId: 'listCreations',
        security: [{ sessionCookie: [] }],
        querystring: ListCreationsQuerySchema,
        response: {
          200: ListCreationsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const cursor = request.query.cursor ? decodeCursor(request.query.cursor) : null;
      const result = await listCreationSummaries(pool, session.user.id, cursor, request.query.limit);
      return reply.code(200).send(result);
    }
  );

  typedApp.post(
    '/api/v1/app-factory/creations',
    {
      schema: {
        tags: ['Creations'],
        summary: 'Create a new generated application and enqueue its initial generation job',
        operationId: 'createCreation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateCreationRequestSchema,
        response: {
          202: CreateCreationResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      try {
        const result = await createCreation(pool, config, session, request.body, aiClient);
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
    }
  );

  typedApp.get(
    '/api/v1/app-factory/creations/:id',
    {
      schema: {
        tags: ['Creations'],
        summary: 'Get full detail, versions, latest operation, and refinement history for a creation',
        operationId: 'getCreation',
        security: [{ sessionCookie: [] }],
        params: CreationIdParamsSchema,
        response: {
          200: CreationDetailSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const creationId = request.params.id;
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
      return reply.code(200).send({ ...detail, latestOperation, refinementHistory });
    }
  );

  typedApp.patch(
    '/api/v1/app-factory/creations/:id',
    {
      schema: {
        tags: ['Creations'],
        summary: 'Rename a generated application creation',
        operationId: 'renameCreation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: CreationIdParamsSchema,
        body: UpdateCreationRequestSchema,
        response: {
          200: RenameCreationResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const creationId = request.params.id;
      try {
        const updated = await renameCreation(pool, session, creationId, request.body.title);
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
        return reply.code(200).send(updated);
      } catch (error) {
        if (handleDomainError(error, reply, request.id)) return;
        throw error;
      }
    }
  );

  typedApp.delete(
    '/api/v1/app-factory/creations/:id',
    {
      schema: {
        tags: ['Creations'],
        summary: 'Delete an uninstalled creation and clean up its previews and artifacts',
        operationId: 'deleteCreation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: CreationIdParamsSchema,
        response: {
          200: DeleteCreationResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const creationId = request.params.id;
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
        return reply.code(200).send({ deleted: true });
      } catch (error) {
        if (handleDomainError(error, reply, request.id)) return;
        throw error;
      }
    }
  );

  typedApp.post(
    '/api/v1/app-factory/creations/:id/refinements',
    {
      schema: {
        tags: ['Creations'],
        summary: 'Enqueue a refinement job against an approved base version of a creation',
        operationId: 'createCreationRefinement',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: CreationIdParamsSchema,
        body: CreateRefinementRequestSchema,
        response: {
          202: JobAcceptedResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const creationId = request.params.id;
      try {
        const result = await createRefinement(pool, config, session, creationId, request.body, aiClient);
        return reply.code(202).send(result);
      } catch (error) {
        if (handleDomainError(error, reply, request.id)) return;
        throw error;
      }
    }
  );

  typedApp.get(
    '/api/v1/app-factory/jobs/:id',
    {
      schema: {
        tags: ['Jobs'],
        summary: 'Get current snapshot, progress, usage, and preview state for a generation job',
        operationId: 'getJob',
        security: [{ sessionCookie: [] }],
        params: JobIdParamsSchema,
        response: {
          200: JobSnapshotSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const jobId = request.params.id;
      const owner = await pool.query<{ owner_user_id: string }>(
        'SELECT owner_user_id FROM factory_jobs WHERE id = $1',
        [jobId]
      );
      if (owner.rows[0]?.owner_user_id !== session.user.id) {
        return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
      }
      const snapshot = await loadJobSnapshot(pool, jobId);
      if (!snapshot) return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
      return reply.code(200).send(snapshot);
    }
  );

  typedApp.get(
    '/api/v1/app-factory/jobs/:id/events',
    {
      schema: {
        tags: ['Jobs'],
        summary: 'Poll incremental job timeline events after a given sequence cursor',
        operationId: 'listJobEvents',
        security: [{ sessionCookie: [] }],
        params: JobIdParamsSchema,
        querystring: JobEventsQuerySchema,
        response: {
          200: JobEventPageSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const jobId = request.params.id;
      const { after, limit } = request.query;
      const owner = await pool.query<{ owner_user_id: string }>(
        'SELECT owner_user_id FROM factory_jobs WHERE id = $1',
        [jobId]
      );
      if (owner.rows[0]?.owner_user_id !== session.user.id) {
        return sendError(reply, 404, 'JOB_NOT_FOUND', '未找到该任务', request.id);
      }
      const page = await loadJobEvents(pool, jobId, after, limit);
      return reply.code(200).send({ jobId, ...page });
    }
  );

  typedApp.post(
    '/api/v1/app-factory/jobs/:id/cancel',
    {
      schema: {
        tags: ['Jobs'],
        summary: 'Request transactional cancellation of an active generation job',
        operationId: 'cancelJob',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: JobIdParamsSchema,
        body: CancelJobRequestSchema,
        response: {
          200: CancelJobResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const jobId = request.params.id;
      try {
        const result = await cancelJob(pool, config, runner, session, jobId, aiClient);
        return reply.code(200).send(result);
      } catch (error) {
        if (handleDomainError(error, reply, request.id)) return;
        throw error;
      }
    }
  );

  typedApp.post(
    '/api/v1/app-factory/jobs/:id/resume',
    {
      schema: {
        tags: ['Jobs'],
        summary: 'Resume a blocked generation job from its last checkpoint, optionally with admin budget top-up or provider migration',
        operationId: 'resumeJob',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: JobIdParamsSchema,
        body: ResumeJobRequestSchema.optional(),
        response: {
          202: JobAcceptedResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const jobId = request.params.id;
      const body = request.body ?? {};
      const privileged = Boolean(
        body.approvedAdditionalBudget?.modelCalls ||
          body.approvedAdditionalBudget?.tokens ||
          body.allowProviderMigration
      );
      if (privileged && !isAdmin(session)) {
        return sendError(reply, 403, 'FORBIDDEN', '追加预算或授权跨模型迁移需要管理员权限', request.id);
      }
      try {
        const result = await resumeJob(pool, config, session.user.id, jobId, body, aiClient);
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
              approvedAdditionalBudget: body.approvedAdditionalBudget ?? null,
              allowProviderMigration: Boolean(body.allowProviderMigration),
            },
          });
        }
        return reply.code(202).send(result);
      } catch (error) {
        if (!handleDomainError(error, reply, request.id)) throw error;
      }
    }
  );

  typedApp.post(
    '/api/v1/app-factory/jobs/:id/preview',
    {
      schema: {
        tags: ['Jobs'],
        summary: 'Allocate or reuse an isolated preview descriptor reference for a job candidate version',
        operationId: 'requestJobPreview',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: JobIdParamsSchema,
        body: PreviewRequestSchema.optional(),
        response: {
          200: PreviewResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const jobId = request.params.id;
      const body = request.body ?? {};
      try {
        const result = await requestPreviewForJob(pool, config, session, jobId, body.versionId);
        return reply.code(200).send(result);
      } catch (error) {
        if (handleDomainError(error, reply, request.id)) return;
        throw error;
      }
    }
  );

  typedApp.get(
    '/api/v1/app-factory/creations/:id/versions/:versionId/acceptance',
    {
      schema: {
        tags: ['Creations'],
        summary: 'Get sanitized release gates, QA reports, and visual verification summary for a creation version',
        operationId: 'getCreationVersionAcceptance',
        security: [{ sessionCookie: [] }],
        params: CreationVersionParamsSchema,
        response: {
          200: VersionAcceptanceSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const { id, versionId } = request.params;
      const result = await pool.query<{ reports: Record<string, unknown> }>(
        `SELECT v.reports FROM factory_versions v JOIN factory_creations c ON c.id = v.creation_id
         WHERE c.id = $1 AND v.id = $2 AND c.owner_user_id = $3`,
        [id, versionId, session.user.id]
      );
      const reports = result.rows[0]?.reports;
      if (!reports) return sendError(reply, 404, 'VERSION_NOT_FOUND', '未找到该版本', request.id);
      const release = VersionAcceptanceSchema.shape.release.safeParse(reports.release);
      const visual = VersionAcceptanceSchema.shape.visualReport.safeParse(reports.visualReport);
      const qaReports = (Array.isArray(reports.qaReports) ? reports.qaReports : []).flatMap(
        (report) => {
          const parsed = QaReportSchema.safeParse(report);
          return parsed.success ? [parsed.data] : [];
        }
      );
      return reply.code(200).send(
        VersionAcceptanceSchema.parse({
          release: release.success ? release.data : null,
          qaReports,
          visualReport: visual.success ? visual.data : null,
        })
      );
    }
  );

  typedApp.post(
    '/api/v1/app-factory/creations/:id/releases/:version/install',
    {
      schema: {
        tags: ['Releases'],
        summary: 'Start an asynchronous install or update operation for an approved creation version',
        operationId: 'installCreationRelease',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: CreationReleaseParamsSchema,
        body: InstallVersionRequestSchema,
        response: {
          202: OperationAcceptedResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const { id, version } = request.params;
      try {
        const result = await installVersion(
          { pool, config, platform },
          session,
          id,
          version,
          request.body.expectedRevision,
          request.body.idempotencyKey
        );
        return reply.code(202).send(OperationAcceptedResponseSchema.parse(result));
      } catch (error) {
        if (handleDomainError(error, reply, request.id)) return;
        throw error;
      }
    }
  );

  typedApp.post(
    '/api/v1/app-factory/creations/:id/rollback',
    {
      schema: {
        tags: ['Releases'],
        summary: 'Start an asynchronous rollback operation to a previously approved creation version',
        operationId: 'rollbackCreationRelease',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: CreationIdParamsSchema,
        body: RollbackRequestSchema,
        response: {
          202: OperationAcceptedResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const creationId = request.params.id;
      try {
        const result = await rollbackVersion(
          { pool, config, platform },
          session,
          creationId,
          request.body.versionId,
          request.body.expectedRevision,
          request.body.idempotencyKey
        );
        return reply.code(202).send(OperationAcceptedResponseSchema.parse(result));
      } catch (error) {
        if (handleDomainError(error, reply, request.id)) return;
        throw error;
      }
    }
  );

  typedApp.post(
    '/api/v1/app-factory/creations/:id/uninstall',
    {
      schema: {
        tags: ['Releases'],
        summary: 'Start an asynchronous uninstall operation removing an installed generated app from the catalog',
        operationId: 'uninstallCreation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: CreationIdParamsSchema,
        body: UninstallRequestSchema,
        response: {
          202: OperationAcceptedResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const creationId = request.params.id;
      try {
        const result = await uninstallApp(
          { pool, config, platform },
          session,
          creationId,
          request.body.expectedRevision,
          request.body.idempotencyKey
        );
        return reply.code(202).send(OperationAcceptedResponseSchema.parse(result));
      } catch (error) {
        if (handleDomainError(error, reply, request.id)) return;
        throw error;
      }
    }
  );

  typedApp.get(
    '/api/v1/app-factory/operations/:id',
    {
      schema: {
        tags: ['Releases'],
        summary: 'Get status and outcome of an asynchronous release lifecycle operation',
        operationId: 'getReleaseOperation',
        security: [{ sessionCookie: [] }],
        params: OperationIdParamsSchema,
        response: {
          200: ReleaseOperationSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const operationId = request.params.id;
      const operation = await loadOperation(pool, operationId, session.user.id);
      if (!operation) return sendError(reply, 404, 'OPERATION_NOT_FOUND', '未找到该操作', request.id);
      return reply.code(200).send(operation);
    }
  );
}
