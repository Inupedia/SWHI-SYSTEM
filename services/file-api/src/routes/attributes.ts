import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { FileApiConfig } from '../config/env.js';
import type { FileEventBus } from '../events/node-events.js';
import { enqueueOutboxEvent, PostgresOutboxEventBus, type OutboxRecordRow } from '../events/outbox.js';
import {
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  matchesIfMatch,
  runIdempotentJson,
} from '../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  NodeIdParamsSchema,
  NodeTagsResponseSchema,
  NodeVersionParamsSchema,
  NodeVersionsResponseSchema,
  ReplaceNodeTagsBodySchema,
  RestoreNodeVersionResponseSchema,
} from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import { propagateUpstreamVersionChange } from '../storage/dependencies.js';
import { assertEditLockAllowsMutation } from '../storage/edit-locks.js';
import { assertBlobLiveForMutation } from '../storage/resolve-readable.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';
import { appendFileRevision, type FileRevision } from '../storage/versions.js';
import { formatDisplayName, userDisplayNameSubquerySql } from './files/shared.js';
import { registerVersionDeleteRoute } from './version-delete.js';

export function registerAttributeRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  typedApp.get(
    '/api/v1/nodes/:id/versions',
    {
      schema: {
        tags: ['Versions'],
        summary: 'List revision history for an active managed file (read permission sufficient)',
        operationId: 'listNodeVersions',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: NodeVersionsResponseSchema,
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
      if (
        access.node.kind !== 'file' ||
        access.node.location_adapter_kind !== 'managed_posix' ||
        (access.node.status !== 'active' && access.node.status !== 'detached')
      ) {
        return sendError(
          reply,
          403,
          'FORBIDDEN',
          'Version history is only available for active managed files',
          request.id
        );
      }

      const { rows } = await pool.query<{
        id: string;
        version: number;
        size_bytes: string;
        sha256: string | null;
        author_login: string;
        author_display_name: string | null;
        retention_state: 'standard' | 'pending_submission' | 'pinned_submission' | 'archived';
        created_at: Date;
      }>(
        `SELECT v.id, v.version, v.size_bytes, v.sha256, v.author_login,
                ${userDisplayNameSubquerySql('v.author_user_id', 'v.author_login')} AS author_display_name,
                v.retention_state, v.created_at
         FROM fs_file_versions v
         WHERE v.node_id = $1
         ORDER BY v.version DESC`,
        [id]
      );
      return reply.code(200).send({
        versions: rows.map((row) => ({
          versionId: row.id,
          version: row.version,
          sizeBytes: Number(row.size_bytes),
          sha256: row.sha256,
          authorLogin: row.author_login,
          authorDisplayName: formatDisplayName(row.author_display_name, row.author_login),
          retentionState: row.retention_state,
          createdAt: row.created_at.toISOString(),
        })),
      });
    }
  );

  typedApp.post(
    '/api/v1/nodes/:id/versions/:version/restore',
    {
      schema: {
        tags: ['Versions'],
        summary: 'Restore a previous revision of a managed file as a new latest version',
        operationId: 'restoreNodeVersion',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeVersionParamsSchema,
        response: {
          200: RestoreNodeVersionResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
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
      const { id, version } = request.params;
      const ifMatch = extractIfMatchHeader(request);
      const lockToken = extractEditLockTokenHeader(request);

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/nodes/:id/versions/:version/restore',
          requestPayload: { id, version, ifMatch },
        },
        async () => {
          const outboxRows: Array<OutboxRecordRow | null> = [];
          const restoredMetas: Array<{
            locationId: string;
            locationCategory: string;
            ownerUserId: string | null;
            ownerLogin: string;
            parentId: string | null;
          }> = [];
          let result: { statusCode: number; body: { version: number; versionId?: string } } | null = null;
          try {
            result = await withFileTransaction(pool, async (db) => {
              await lockNodeLocation(db, id);
              const access = await checkNodeAccess(db, session.user, id, 'edit');
              if (
                !access.allowed ||
                access.node?.kind !== 'file' ||
                access.node.location_adapter_kind !== 'managed_posix' ||
                access.node.status !== 'active'
              ) {
                sendError(reply, 403, 'FORBIDDEN', 'Cannot restore this file version', request.id);
                return null;
              }
              await assertEditLockAllowsMutation(db, {
                nodeId: id,
                actor: session.user,
                lockToken,
                ifMatch,
                currentEtag: access.node.etag,
              });
              if (!matchesIfMatch(ifMatch, access.node.etag)) {
                sendError(
                  reply,
                  409,
                  'CONFLICT',
                  'If-Match ETag does not match current resource version',
                  request.id
                );
                return null;
              }
              const { rows: [revision] } = await db.query<FileRevision>(
                `SELECT id, version, blob_id, storage_key, size_bytes, sha256, etag, mime_type FROM fs_file_versions
                 WHERE node_id = $1 AND version = $2`,
                [id, version]
              );
              if (!revision) {
                sendError(reply, 404, 'NOT_FOUND', 'Version not found', request.id);
                return null;
              }
              await assertBlobLiveForMutation(db, {
                blobId: revision.blob_id ?? null,
                versionId: revision.id ?? null,
              });
              const created = await appendFileRevision(
                db,
                id,
                { id: session.user.id, login: session.user.login },
                revision
              );
              if (created.versionId) {
                const impact = await propagateUpstreamVersionChange(db, {
                  upstreamNodeId: id,
                  newVersionId: created.versionId,
                  newVersion: created.version,
                  actorUserId: session.user.id,
                  locationId: access.node.location_id,
                  locationCategory: access.node.location_category,
                  ownerUserId: access.node.owner_user_id ?? null,
                  ownerLogin: access.node.owner_login,
                  parentId: access.node.parent_id,
                });
                if (impact.outboxRow) outboxRows.push(impact.outboxRow);
              }
              outboxRows.push(
                await enqueueOutboxEvent(db, {
                  eventType: 'version.published',
                  locationId: access.node.location_id,
                  parentId: access.node.parent_id,
                  nodeId: id,
                  versionId: created.versionId || null,
                  action: 'version.restore',
                  actorUserId: session.user.id,
                  visibility: {
                    locationCategory: access.node.location_category,
                    ownerUserId: access.node.owner_user_id ?? null,
                    ownerLogin: access.node.owner_login,
                  },
                  payload: { from: version, to: created.version, versionId: created.versionId },
                })
              );
              await db.query(
                `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
                 VALUES ($1, $2, 'files.version.restore', 'file', $3, 'success', $4, $5::jsonb)`,
                [
                  session.user.id,
                  session.user.login,
                  id,
                  request.id,
                  JSON.stringify({ from: version, to: created.version, versionId: created.versionId }),
                ]
              );
              restoredMetas.push({
                locationId: access.node.location_id,
                locationCategory: access.node.location_category,
                ownerUserId: access.node.owner_user_id ?? null,
                ownerLogin: access.node.owner_login,
                parentId: access.node.parent_id,
              });
              return {
                statusCode: 200,
                body: {
                  version: created.version,
                  ...(created.versionId ? { versionId: created.versionId } : {}),
                },
              };
            });
          } catch (err) {
            if (err instanceof StorageError) {
              sendError(reply, err.statusCode, err.code, err.message, request.id);
              return null;
            }
            throw err;
          }
          if (result && eventBus) {
            if (eventBus instanceof PostgresOutboxEventBus && outboxRows.length > 0) {
              eventBus.dispatchCommittedRows(outboxRows);
            } else {
              for (const restoredMeta of restoredMetas) {
                eventBus.publish({
                  type: 'node.changed',
                  locationId: restoredMeta.locationId,
                  parentId: restoredMeta.parentId,
                  nodeId: id,
                  action: 'version.restore',
                  at: new Date().toISOString(),
                  visibility: {
                    locationCategory: restoredMeta.locationCategory,
                    ownerUserId: restoredMeta.ownerUserId,
                    ownerLogin: restoredMeta.ownerLogin,
                  },
                });
              }
            }
          }
          return result;
        }
      );
    }
  );

  typedApp.put(
    '/api/v1/nodes/:id/tags',
    {
      schema: {
        tags: ['Tags'],
        summary: 'Replace color-coded tags on an active file or folder',
        operationId: 'replaceNodeTags',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: ReplaceNodeTagsBodySchema,
        response: {
          200: NodeTagsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;
      const tags = [...new Map(request.body.tags.map((tag) => [tag.name.toLowerCase(), tag])).values()];

      const saved = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const access = await checkNodeAccess(db, session.user, id, 'write');
        if (access.node?.status !== 'active') {
          sendError(reply, 403, 'FORBIDDEN', 'Cannot edit file tags', request.id);
          return false;
        }
        await db.query('DELETE FROM fs_node_tags WHERE node_id = $1', [id]);
        await db.query(
          'INSERT INTO fs_node_tags (node_id, name, color) SELECT $1, name, color FROM jsonb_to_recordset($2::jsonb) AS x(name text, color text)',
          [id, JSON.stringify(tags)]
        );
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
           VALUES ($1, $2, 'files.node.tags', $3, $4, 'success', $5)`,
          [session.user.id, session.user.login, access.node.kind, id, request.id]
        );
        return true;
      });
      if (!saved) return;
      return reply.code(200).send({ tags });
    }
  );

  registerVersionDeleteRoute(app, pool, config, platformClient, eventBus);
}
