import { checkNodeAccess } from '../../auth/scope.js';
import { sendError } from '../../auth/session.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../../events/outbox.js';
import { enterStorageActorContext } from '../../storage/actor-context.js';
import {
  ApiErrorEnvelopeSchema,
  CreateInternalLinkBodySchema,
  CreateInternalLinkResponseSchema,
  DeleteInternalLinkParamsSchema,
  DeleteInternalLinkQuerySchema,
  DeleteInternalLinkResponseSchema,
  ReleaseInternalSubmissionHoldBodySchema,
  ReleaseSubmissionHoldResponseSchema,
} from '../../schemas.js';
import {
  confirmSubmissionHold,
  recomputeVersionRetentionState,
  releaseSubmissionHold,
  type VersionRetentionState,
} from '../../storage/retention.js';
import { lockNodeLocation, withFileTransaction } from '../../storage/tree.js';
import { requireProviderToken, resolveProviderActor, toFileActor } from '../providers.js';
import {
  dispatchOutbox,
  mapResourceLink,
  type ReferenceRouteContext,
  type ResourceLinkRow,
  type VersionRow,
} from './shared.js';

export function registerInternalLinkRoutes(ctx: ReferenceRouteContext): void {
  const { typedApp, pool, config, adapters, eventBus } = ctx;

  // 4. POST /api/v1/internal/links — Internal business service registration of fs_resource_links (Stage 2 confirm)
  typedApp.post(
    '/api/v1/internal/links',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Register a business resource link against a FileRef and confirm submission retention',
        operationId: 'createInternalResourceLink',
        body: CreateInternalLinkBodySchema,
        response: {
          200: CreateInternalLinkResponseSchema,
          201: CreateInternalLinkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const body = request.body;
      const resolved = await resolveProviderActor(pool, {
        userId: body.actorUserId,
        userLogin: body.actorLogin,
      });
      const actor = resolved ? toFileActor(resolved) : null;
      if (!actor) return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      enterStorageActorContext({ userId: actor.id, userLogin: actor.login });
      if (body.purpose === 'submission' && body.ref.revision.mode !== 'pinned') {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Submission links require a pinned FileRef', request.id);
      }

      const outboxRows: Array<OutboxRecordRow | null> = [];
      const result = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, body.ref.resourceId);
        const access = await checkNodeAccess(db, actor, body.ref.resourceId, 'read', { allowTrash: false });
        if (!access.allowed || !access.node) {
          sendError(
            reply,
            access.reason === 'NOT_FOUND' ? 404 : 403,
            access.reason ?? 'FORBIDDEN',
            access.reason === 'NOT_FOUND' ? 'Referenced file not found' : 'Actor cannot access referenced file',
            request.id
          );
          return null;
        }
        const node = access.node;
        if (node.kind !== 'file' || node.status !== 'active' || node.location_adapter_kind !== 'managed_posix') {
          sendError(
            reply,
            400,
            'UNSUPPORTED_SOURCE',
            'Only active managed files can be linked to business records',
            request.id
          );
          return null;
        }

        let versionId: string | null = null;
        let retentionState: VersionRetentionState | undefined;
        if (body.ref.revision.mode === 'pinned') {
          const {
            rows: [ver],
          } = await db.query<VersionRow>(
            `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
             FROM fs_file_versions
             WHERE node_id = $1 AND id = $2
             FOR UPDATE`,
            [node.id, body.ref.revision.versionId]
          );
          if (!ver) {
            sendError(
              reply,
              410,
              'VERSION_GONE',
              'Pinned file version does not exist',
              request.id,
              undefined,
              { retryable: false }
            );
            return null;
          }
          const stat = await adapters.managed.stat(ver.storage_key);
          if (!stat.exists) {
            sendError(
              reply,
              410,
              'VERSION_GONE',
              'Pinned file version content is missing from storage',
              request.id,
              undefined,
              { retryable: false }
            );
            return null;
          }
          versionId = ver.id;
          retentionState = ver.retention_state;
        }

        const existing = await db.query<ResourceLinkRow>(
          `SELECT * FROM fs_resource_links
           WHERE node_id = $1
             AND COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid)
               = COALESCE($2::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
             AND target_type = $3
             AND target_id = $4`,
          [node.id, versionId, body.targetType, body.targetId]
        );
        if (existing.rows[0]) {
          if (body.purpose === 'submission' && versionId) {
            const confirmed = await confirmSubmissionHold(db, {
              nodeId: node.id,
              versionId,
              linkId: existing.rows[0].id,
              holdId: body.holdId ?? null,
              actorUserId: actor.id,
            });
            retentionState = confirmed.retentionState;
          }
          return {
            statusCode: 200 as const,
            body: {
              link: mapResourceLink(existing.rows[0]),
              created: false,
              ...(retentionState ? { retentionState } : {}),
            },
          };
        }

        const inserted = await db.query<ResourceLinkRow>(
          `INSERT INTO fs_resource_links
             (node_id, version_id, target_type, target_id, project_id, purpose, created_by_user_id, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
           RETURNING *`,
          [
            node.id,
            versionId,
            body.targetType,
            body.targetId,
            body.projectId ?? null,
            body.purpose,
            actor.id,
            JSON.stringify(body.metadata ?? {}),
          ]
        );
        const createdLink = inserted.rows[0]!;

        const grantSourceType =
          body.targetType.includes('review')
            ? 'review'
            : body.targetType.includes('delivery')
              ? 'delivery'
              : 'submission';
        for (const uid of body.authorizedUserIds ?? []) {
          await db.query(
            `INSERT INTO fs_grants (
               resource_id, version_id, subject_type, subject_id, actions,
               access_tier, watermark, source_type, source_id, project_id,
               granted_by_user_id, granted_by_login
             )
             VALUES ($1, $2::uuid, 'user', $3, ARRAY['preview', 'download']::text[], 'full', false, $4, $5, $6, $7::uuid, $8)
             ON CONFLICT DO NOTHING`,
            [
              node.id,
              versionId,
              uid,
              grantSourceType,
              createdLink.id,
              body.projectId ?? null,
              actor.id,
              actor.login || 'system',
            ]
          );
        }
        for (const roleCode of body.authorizedRoles ?? []) {
          const cleanRole = roleCode.trim();
          if (!cleanRole) continue;
          await db.query(
            `INSERT INTO fs_grants (
               resource_id, version_id, subject_type, subject_id, actions,
               access_tier, watermark, source_type, source_id, project_id,
               granted_by_user_id, granted_by_login
             )
             VALUES ($1, $2::uuid, 'role', $3, ARRAY['preview', 'download']::text[], 'full', false, $4, $5, $6, $7::uuid, $8)
             ON CONFLICT DO NOTHING`,
            [
              node.id,
              versionId,
              cleanRole,
              grantSourceType,
              createdLink.id,
              body.projectId ?? null,
              actor.id,
              actor.login || 'system',
            ]
          );
        }

        if (body.purpose === 'submission' && versionId) {
          const confirmed = await confirmSubmissionHold(db, {
            nodeId: node.id,
            versionId,
            linkId: createdLink.id,
            holdId: body.holdId ?? null,
            actorUserId: actor.id,
          });
          retentionState = confirmed.retentionState;

          outboxRows.push(
            await enqueueOutboxEvent(db, {
              eventType: 'submission.confirmed',
              locationId: node.location_id,
              parentId: node.parent_id,
              nodeId: node.id,
              versionId,
              action: 'submission.confirmed',
              actorUserId: actor.id,
              visibility: {
                locationCategory: node.location_category,
                ownerUserId: node.owner_user_id ?? null,
                ownerLogin: node.owner_login,
              },
              payload: {
                linkId: createdLink.id,
                targetType: body.targetType,
                targetId: body.targetId,
                projectId: body.projectId ?? null,
                retentionState,
                confirmedHoldIds: confirmed.confirmedHoldIds,
              },
            })
          );
        }

        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.link.create', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            actor.id,
            actor.login || null,
            node.id,
            request.id,
            JSON.stringify({
              linkId: createdLink.id,
              versionId,
              targetType: body.targetType,
              targetId: body.targetId,
              purpose: body.purpose,
              retentionState,
            }),
          ]
        );

        return {
          statusCode: 201 as const,
          body: {
            link: mapResourceLink(createdLink),
            created: true,
            ...(retentionState ? { retentionState } : {}),
          },
        };
      });
      if (!result) return;
      dispatchOutbox(eventBus, outboxRows);
      return reply.code(result.statusCode).send(result.body);
    }
  );

  // 4b. POST /api/v1/internal/submissions/release — Internal failure compensation for business commit rollback
  typedApp.post(
    '/api/v1/internal/submissions/release',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Compensate a failed business submission commit by releasing its pending submission hold',
        operationId: 'releaseInternalSubmissionHold',
        body: ReleaseInternalSubmissionHoldBodySchema,
        response: {
          200: ReleaseSubmissionHoldResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const { holdId, actorUserId } = request.body;
      const released = await withFileTransaction(pool, async (db) => {
        const res = await releaseSubmissionHold(db, {
          holdId,
          actorUserId,
          allowAnyActor: true,
        });
        if (res.outcome === 'not_found') {
          sendError(reply, 404, 'NOT_FOUND', 'Submission hold not found', request.id);
          return null;
        }
        if (res.outcome === 'already_confirmed') {
          sendError(
            reply,
            409,
            'CONFLICT',
            'Submission hold has already been confirmed by a business link',
            request.id
          );
          return null;
        }
        if (res.outcome === 'forbidden') {
          sendError(reply, 403, 'FORBIDDEN', 'Not allowed to release submission hold', request.id);
          return null;
        }
        return {
          ok: true as const,
          holdId: res.hold.id,
          status: (res.hold.status === 'expired' ? 'expired' : 'released') as 'released' | 'expired',
          retentionState: res.retentionState,
        };
      });
      if (!released) return;
      return reply.code(200).send(released);
    }
  );

  // 5. DELETE /api/v1/internal/links/:id — Internal unlink (supports optional withdrawal releaseRetention=1)
  typedApp.delete(
    '/api/v1/internal/links/:id',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary:
          'Remove a business resource link without deleting the underlying file or version (optional releaseRetention=1 recomputes version retention)',
        operationId: 'deleteInternalResourceLink',
        params: DeleteInternalLinkParamsSchema,
        querystring: DeleteInternalLinkQuerySchema,
        response: {
          200: DeleteInternalLinkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const releaseRetention = request.query.releaseRetention === '1';
      const resolved = await resolveProviderActor(pool, {
        userId: request.query.actorUserId,
        userLogin: request.query.actorLogin,
      });
      const actor = resolved ? toFileActor(resolved) : null;
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      }

      const deleted = await withFileTransaction(pool, async (db) => {
        const {
          rows: [link],
        } = await db.query<ResourceLinkRow>(
          'SELECT * FROM fs_resource_links WHERE id = $1 FOR UPDATE',
          [id]
        );
        if (!link) {
          sendError(reply, 404, 'NOT_FOUND', 'Resource link not found', request.id);
          return null;
        }

        const isCreator = link.created_by_user_id === actor.id;
        if (!isCreator) {
          const access = await checkNodeAccess(db, actor, link.node_id, 'write', { allowTrash: true });
          if (!access.allowed) {
            sendError(
              reply,
              403,
              'FORBIDDEN',
              'Actor is not authorized to remove this resource link',
              request.id
            );
            return null;
          }
        }

        await db.query(
          `UPDATE fs_grants
           SET revoked_at = now(), revoked_by_user_id = $2::uuid
           WHERE source_id = $1 AND source_type IN ('submission', 'review', 'delivery') AND revoked_at IS NULL`,
          [id, actor.id]
        );
        await db.query('DELETE FROM fs_resource_links WHERE id = $1', [id]);

        let retentionState: VersionRetentionState | undefined;
        if (releaseRetention && link.version_id && link.purpose === 'submission') {
          retentionState =
            (await recomputeVersionRetentionState(db, link.version_id, {
              preservePinnedWithoutLinks: false,
            })) ?? undefined;
        }

        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.link.delete', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            actor.id,
            actor.login || null,
            link.node_id,
            request.id,
            JSON.stringify({
              linkId: id,
              targetType: link.target_type,
              targetId: link.target_id,
              releaseRetention,
              ...(retentionState ? { retentionState } : {}),
            }),
          ]
        );

        return {
          ok: true as const,
          deleted: true as const,
          ...(retentionState ? { retentionState } : {}),
        };
      });
      if (!deleted) return;
      return reply.code(200).send(deleted);
    }
  );
}
