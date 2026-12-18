import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import { checkVersionReadAccess } from '../auth/version-access.js';
import type { FileApiConfig } from '../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  CreateDependencyBodySchema,
  CreateDependencyResponseSchema,
  NodeDependenciesResponseSchema,
  NodeIdParamsSchema,
  PatchDependencyBodySchema,
  PatchDependencyParamsSchema,
  PatchDependencyResponseSchema,
  UpstreamImpactQuerySchema,
  UpstreamImpactReportSchema,
} from '../schemas.js';
import {
  computeUpstreamImpactReport,
  mapDependencyDto,
  type VersionDependencyRow,
} from '../storage/dependencies.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';

export function registerDependencyRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // 1. POST /api/v1/nodes/:id/dependencies — Register an upstream version dependency for a downstream deliverable
  typedApp.post(
    '/api/v1/nodes/:id/dependencies',
    {
      schema: {
        tags: ['Dependencies'],
        summary: 'Register a version-level engineering dependency from an upstream file version to this downstream deliverable',
        operationId: 'createVersionDependency',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: CreateDependencyBodySchema,
        response: {
          200: CreateDependencyResponseSchema,
          201: CreateDependencyResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id: downstreamNodeId } = request.params;
      const body = request.body;

      if (downstreamNodeId === body.upstreamNodeId) {
        return sendError(
          reply,
          400,
          'VALIDATION_ERROR',
          'A file cannot declare an engineering dependency on itself',
          request.id
        );
      }

      const result = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, downstreamNodeId);

        const downstreamAccess = await checkNodeAccess(db, session.user, downstreamNodeId, 'edit');
        if (!downstreamAccess.allowed || !downstreamAccess.node) {
          sendError(
            reply,
            downstreamAccess.reason === 'NOT_FOUND' ? 404 : 403,
            downstreamAccess.reason ?? 'FORBIDDEN',
            'Edit permission required on downstream deliverable',
            request.id
          );
          return null;
        }
        if (
          downstreamAccess.node.kind !== 'file' ||
          downstreamAccess.node.status !== 'active' ||
          downstreamAccess.node.location_adapter_kind !== 'managed_posix'
        ) {
          sendError(
            reply,
            400,
            'UNSUPPORTED_SOURCE',
            'Downstream deliverable must be an active managed file',
            request.id
          );
          return null;
        }

        // Verify live read permission on the specific upstream version (supports retained submissions even if trashed!)
        const upstreamAccess = await checkVersionReadAccess(
          db,
          session.user,
          body.upstreamNodeId,
          body.upstreamVersionId
        );
        if (!upstreamAccess.allowed) {
          const status =
            upstreamAccess.reason === 'VERSION_GONE'
              ? 410
              : upstreamAccess.reason === 'NOT_FOUND'
                ? 404
                : upstreamAccess.reason === 'NOT_A_FILE'
                  ? 400
                  : 403;
          sendError(
            reply,
            status,
            upstreamAccess.reason,
            'Upstream file version is unavailable or access denied',
            request.id
          );
          return null;
        }

        // Check dedup first
        const existing = await db.query<VersionDependencyRow>(
          `SELECT * FROM fs_version_dependencies
           WHERE upstream_version_id = $1 AND downstream_node_id = $2 AND relation_type = $3`,
          [body.upstreamVersionId, downstreamNodeId, body.relationType]
        );
        if (existing.rows[0]) {
          return {
            statusCode: 200 as const,
            body: {
              dependency: mapDependencyDto(existing.rows[0]),
              created: false,
            },
          };
        }

        let downstreamVersionId = body.downstreamVersionId ?? null;
        if (!downstreamVersionId) {
          const {
            rows: [dv],
          } = await db.query<{ id: string }>(
            `SELECT id FROM fs_file_versions
             WHERE node_id = $1
             ORDER BY (version = $2) DESC, version DESC
             LIMIT 1`,
            [downstreamNodeId, downstreamAccess.node.version]
          );
          downstreamVersionId = dv?.id ?? null;
        }

        const {
          rows: [inserted],
        } = await db.query<VersionDependencyRow>(
          `INSERT INTO fs_version_dependencies
             (upstream_node_id, upstream_version_id, downstream_node_id, downstream_version_id,
              relation_type, downstream_discipline, owner_user_id, owner_login, project_id,
              review_required, review_status, note)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'current', $11)
           RETURNING *`,
          [
            body.upstreamNodeId,
            body.upstreamVersionId,
            downstreamNodeId,
            downstreamVersionId,
            body.relationType,
            body.downstreamDiscipline ?? null,
            session.user.id,
            session.user.login,
            body.projectId ?? null,
            body.reviewRequired,
            body.note,
          ]
        );

        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.dependency.create', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            session.user.id,
            session.user.login,
            downstreamNodeId,
            request.id,
            JSON.stringify({
              dependencyId: inserted!.id,
              upstreamNodeId: body.upstreamNodeId,
              upstreamVersionId: body.upstreamVersionId,
              relationType: body.relationType,
              downstreamDiscipline: body.downstreamDiscipline ?? null,
            }),
          ]
        );

        return {
          statusCode: 201 as const,
          body: {
            dependency: mapDependencyDto(inserted!),
            created: true,
          },
        };
      });

      if (!result) return;
      return reply.code(result.statusCode).send(result.body);
    }
  );

  // 2. GET /api/v1/nodes/:id/dependencies — List upstream inputs and downstream dependents
  typedApp.get(
    '/api/v1/nodes/:id/dependencies',
    {
      schema: {
        tags: ['Dependencies'],
        summary: 'List upstream design inputs and downstream deliverables linked to a file',
        operationId: 'listNodeDependencies',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: NodeDependenciesResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;

      const access = await checkNodeAccess(pool, session.user, id, 'read');
      if (!access.allowed || !access.node) {
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'File not found' : 'Access denied',
          request.id
        );
      }

      const [upstream, downstream] = await Promise.all([
        pool.query<VersionDependencyRow>(
          'SELECT * FROM fs_version_dependencies WHERE downstream_node_id = $1 ORDER BY updated_at DESC, id',
          [id]
        ),
        pool.query<VersionDependencyRow>(
          'SELECT * FROM fs_version_dependencies WHERE upstream_node_id = $1 ORDER BY updated_at DESC, id',
          [id]
        ),
      ]);

      return reply.code(200).send({
        nodeId: id,
        upstream: upstream.rows.map(mapDependencyDto),
        downstream: downstream.rows.map(mapDependencyDto),
      });
    }
  );

  // 3. GET /api/v1/nodes/:id/impact — Engineering upstream change-impact report
  typedApp.get(
    '/api/v1/nodes/:id/impact',
    {
      schema: {
        tags: ['Dependencies'],
        summary:
          'Analyze downstream deliverables, disciplines, owners, and review status impacted when an upstream file updates',
        operationId: 'getNodeChangeImpact',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        querystring: UpstreamImpactQuerySchema,
        response: {
          200: UpstreamImpactReportSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;

      const access = await checkNodeAccess(pool, session.user, id, 'read');
      if (!access.allowed || !access.node) {
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'File not found' : 'Access denied',
          request.id
        );
      }

      const report = await computeUpstreamImpactReport(pool, access.node, {
        fromVersionId: request.query.fromVersionId,
      });
      return reply.code(200).send(report);
    }
  );

  // 4. PATCH /api/v1/dependencies/:dependencyId — Mark downstream dependency verified_valid or updated to new version
  typedApp.patch(
    '/api/v1/dependencies/:dependencyId',
    {
      schema: {
        tags: ['Dependencies'],
        summary: 'Update review status or re-baseline a version dependency after engineering review',
        operationId: 'updateVersionDependency',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: PatchDependencyParamsSchema,
        body: PatchDependencyBodySchema,
        response: {
          200: PatchDependencyResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { dependencyId } = request.params;
      const body = request.body;

      const updated = await withFileTransaction(pool, async (db) => {
        const {
          rows: [existing],
        } = await db.query<VersionDependencyRow>(
          'SELECT * FROM fs_version_dependencies WHERE id = $1 FOR UPDATE',
          [dependencyId]
        );
        if (!existing) {
          sendError(reply, 404, 'NOT_FOUND', 'Version dependency not found', request.id);
          return null;
        }

        const downstreamAccess = await checkNodeAccess(db, session.user, existing.downstream_node_id, 'edit');
        if (!downstreamAccess.allowed) {
          sendError(reply, 403, 'FORBIDDEN', 'Edit permission required on downstream deliverable', request.id);
          return null;
        }

        if (body.upstreamVersionId && body.upstreamVersionId !== existing.upstream_version_id) {
          const upstreamAccess = await checkVersionReadAccess(
            db,
            session.user,
            existing.upstream_node_id,
            body.upstreamVersionId
          );
          if (!upstreamAccess.allowed) {
            sendError(
              reply,
              upstreamAccess.reason === 'VERSION_GONE' ? 410 : 403,
              upstreamAccess.reason,
              'Target upstream version is unavailable or access denied',
              request.id
            );
            return null;
          }
        }

        const {
          rows: [row],
        } = await db.query<VersionDependencyRow>(
          `UPDATE fs_version_dependencies
           SET review_status = $2,
               upstream_version_id = COALESCE($3::uuid, upstream_version_id),
               downstream_version_id = COALESCE($4::uuid, downstream_version_id),
               note = COALESCE($5, note),
               updated_at = now()
           WHERE id = $1
           RETURNING *`,
          [
            dependencyId,
            body.reviewStatus,
            body.upstreamVersionId ?? null,
            body.downstreamVersionId ?? null,
            body.note ?? null,
          ]
        );

        return { dependency: mapDependencyDto(row!) };
      });

      if (!updated) return;
      return reply.code(200).send(updated);
    }
  );
}
