import { checkNodeAccess, ownsPersonalNode } from '../../auth/scope.js';
import { sendError } from '../../auth/session.js';
import { checkVersionReadAccess } from '../../auth/version-access.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../../events/outbox.js';
import {
  ApiErrorEnvelopeSchema,
  ReleaseSubmissionHoldResponseSchema,
  ResolveReferenceBodySchema,
  ResolveReferenceResponseSchema,
  SubmissionHoldParamsSchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import { resolveReadableTarget } from '../../storage/resolve-readable.js';
import { releaseSubmissionHold } from '../../storage/retention.js';
import { withFileTransaction } from '../../storage/tree.js';
import { inferPreviewRepresentation } from '../previews.js';
import {
  dispatchOutbox,
  type ReferenceRouteContext,
  type VersionRow,
} from './shared.js';

export function registerHoldAndResolveRoutes(ctx: ReferenceRouteContext): void {
  const { typedApp, pool, adapters, eventBus, requireMutationSession } = ctx;

  // 1b. POST /api/v1/references/holds/:holdId/release — P0-3 Stage 3 client cancel / failure compensation
  typedApp.post(
    '/api/v1/references/holds/:holdId/release',
    {
      schema: {
        tags: ['References'],
        summary: 'Release an unconfirmed submission retention hold and restore standard retention if unused',
        operationId: 'releaseSubmissionHold',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: SubmissionHoldParamsSchema,
        response: {
          200: ReleaseSubmissionHoldResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { holdId } = request.params;

      const outboxRows: Array<OutboxRecordRow | null> = [];
      const released = await withFileTransaction(pool, async (db) => {
        const res = await releaseSubmissionHold(db, {
          holdId,
          actorUserId: session.user.id,
        });
        if (res.outcome === 'not_found') {
          sendError(reply, 404, 'NOT_FOUND', 'Submission hold not found', request.id);
          return null;
        }
        if (res.outcome === 'forbidden') {
          sendError(reply, 403, 'FORBIDDEN', 'Only the creator can release this submission hold', request.id);
          return null;
        }
        if (res.outcome === 'already_confirmed') {
          sendError(
            reply,
            409,
            'CONFLICT',
            'Submission hold has already been confirmed by a business record',
            request.id
          );
          return null;
        }

        const {
          rows: [nodeMeta],
        } = await db.query<{
          location_id: string;
          parent_id: string | null;
          owner_user_id: string | null;
          owner_login: string;
          location_category: string;
        }>(
          `SELECT n.location_id, n.parent_id, n.owner_user_id, n.owner_login, l.category AS location_category
           FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id
           WHERE n.id = $1`,
          [res.hold.node_id]
        );

        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.submission.hold.release', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            session.user.id,
            session.user.login,
            res.hold.node_id,
            request.id,
            JSON.stringify({
              holdId: res.hold.id,
              versionId: res.hold.version_id,
              retentionState: res.retentionState,
            }),
          ]
        );

        if (nodeMeta) {
          outboxRows.push(
            await enqueueOutboxEvent(db, {
              eventType: 'submission.released',
              locationId: nodeMeta.location_id,
              parentId: nodeMeta.parent_id,
              nodeId: res.hold.node_id,
              versionId: res.hold.version_id,
              action: 'submission.released',
              actorUserId: session.user.id,
              visibility: {
                locationCategory: nodeMeta.location_category,
                ownerUserId: nodeMeta.owner_user_id,
                ownerLogin: nodeMeta.owner_login,
              },
              payload: {
                holdId: res.hold.id,
                retentionState: res.retentionState,
              },
            })
          );
        }

        return {
          ok: true as const,
          holdId: res.hold.id,
          status: (res.hold.status === 'expired' ? 'expired' : 'released') as 'released' | 'expired',
          retentionState: res.retentionState,
        };
      });

      if (!released) return;
      dispatchOutbox(eventBus, outboxRows);
      return reply.code(200).send(released);
    }
  );

  // 2. POST /api/v1/references/resolve — Live per-user permission verification and sanitized metadata resolution
  typedApp.post(
    '/api/v1/references/resolve',
    {
      schema: {
        tags: ['References'],
        summary:
          'Resolve a FileRef against live user permissions (retains authorized read access to formal submissions even if trashed, never silently downgrades missing versions)',
        operationId: 'resolveFileReference',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: ResolveReferenceBodySchema,
        response: {
          200: ResolveReferenceResponseSchema,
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
      const { ref } = request.body;

      if (ref.revision.mode === 'pinned') {
        const versionAccess = await checkVersionReadAccess(
          pool,
          session.user,
          ref.resourceId,
          ref.revision.versionId
        );
        if (!versionAccess.allowed) {
          const reason =
            versionAccess.reason === 'FORBIDDEN'
              ? ('FORBIDDEN' as const)
              : versionAccess.reason === 'VERSION_GONE'
                ? ('VERSION_GONE' as const)
                : ('NOT_FOUND' as const);
          const message =
            reason === 'FORBIDDEN'
              ? 'You do not have permission to access this referenced file'
              : reason === 'VERSION_GONE'
                ? 'Pinned file version record is no longer available'
                : 'Referenced file was not found or is no longer active';
          return reply.code(200).send({
            status: 'unavailable' as const,
            ref,
            reason,
            message,
            actions: [],
          });
        }

        const { node, version: ver, accessibleViaRetention, canBrowse, canShare, canDownload, canPreview } =
          versionAccess;
        let statExists = false;
        let pinnedDestroyed = false;
        try {
          const readable = await resolveReadableTarget({
            db: pool,
            adapters,
            locationAdapterKind: node.location_adapter_kind,
            locationId: node.location_id,
            storageKey: ver.storage_key,
            nodeId: node.id,
            versionId: ver.id,
          });
          statExists = (await readable.adapter.stat(readable.storageKey)).exists;
        } catch (err) {
          if (err instanceof StorageError && err.code === 'BLOB_DESTROYED') {
            pinnedDestroyed = true;
          } else if (err instanceof StorageError && err.code === 'NOT_FOUND') {
            statExists = false;
          } else {
            throw err;
          }
        }
        if (pinnedDestroyed || !statExists) {
          return reply.code(200).send({
            status: 'unavailable' as const,
            ref,
            reason: pinnedDestroyed ? ('BLOB_DESTROYED' as const) : ('VERSION_GONE' as const),
            message: pinnedDestroyed
              ? 'Pinned file version has been destroyed by compliance policy'
              : 'Pinned file version object is missing from storage',
            actions: [],
          });
        }

        const previewRep = inferPreviewRepresentation(node.name);
        const actions: Array<'open' | 'preview' | 'download' | 'reveal' | 'versions' | 'copy' | 'share'> = [
          'open',
        ];
        if (canPreview) actions.push('preview');
        if (canDownload) actions.push('download');
        if (canBrowse) actions.push('reveal');
        if (!accessibleViaRetention && node.location_adapter_kind === 'managed_posix') {
          actions.push('versions');
          if (canDownload) actions.push('copy');
        }
        if (canShare) actions.push('share');

        return reply.code(200).send({
          status: 'available' as const,
          ref,
          resolvedRevision: { mode: 'pinned' as const, versionId: ver.id },
          metadata: {
            id: node.id,
            locationId: node.location_id,
            name: node.name,
            mimeType: ver.mime_type,
            extension: node.extension,
            sizeBytes: Number(ver.size_bytes),
            sha256: ver.sha256,
            etag: ver.etag,
            version: ver.version,
            versionId: ver.id,
            retentionState: ver.retention_state,
            sourceNodeStatus: node.status === 'detached' ? 'active' : node.status,
            accessibleViaRetention,
            createdAt: ver.created_at.toISOString(),
            updatedAt: ver.created_at.toISOString(),
            contentUrl: `/api/v1/files/${node.id}/versions/${ver.id}/content`,
            previewRepresentation: previewRep,
            previewUrl: previewRep
              ? `/api/v1/files/${node.id}/versions/${ver.id}/preview/${previewRep}`
              : null,
            accessTier: versionAccess.effectiveTier,
            watermark: versionAccess.watermark,
            watermarkText: versionAccess.watermarkText,
          },
          actions,
        });
      }

      const access = await checkNodeAccess(pool, session.user, ref.resourceId, 'read', { allowTrash: false });
      if (!access.allowed || !access.node) {
        const reason = access.reason === 'FORBIDDEN' ? 'FORBIDDEN' : 'NOT_FOUND';
        return reply.code(200).send({
          status: 'unavailable' as const,
          ref,
          reason,
          message:
            reason === 'FORBIDDEN'
              ? 'You do not have permission to access this referenced file'
              : 'Referenced file was not found or is no longer active',
          actions: [],
        });
      }

      const node = access.node;
      if (
        node.kind !== 'file' ||
        (node.status !== 'active' && node.status !== 'detached') ||
        !node.storage_key
      ) {
        return reply.code(200).send({
          status: 'unavailable' as const,
          ref,
          reason: 'NOT_FOUND' as const,
          message: 'Referenced resource is unavailable',
          actions: [],
        });
      }

      const previewRep = inferPreviewRepresentation(node.name);
      const effective = access.effectiveActions;
      const canBrowse =
        node.status === 'detached'
          ? false
          : node.location_category === 'personal'
            ? ownsPersonalNode(node, session.user)
            : node.membership !== null &&
              node.membership !== undefined &&
              node.membership !== 'none' &&
              (effective ? effective.has('browse') : true);
      const canShare =
        node.status !== 'detached' &&
        !node.location_read_only &&
        (effective
          ? effective.has('share')
          : ownsPersonalNode(node, session.user) || node.membership === 'admin');

      const actions: Array<'open' | 'preview' | 'download' | 'reveal' | 'versions' | 'copy' | 'share'> = [
        'open',
      ];
      const canDownloadLatest = !effective || effective.has('download');
      if (!effective || effective.has('preview')) actions.push('preview');
      if (canDownloadLatest) actions.push('download');
      if (canBrowse) actions.push('reveal');
      if (node.location_adapter_kind === 'managed_posix') {
        actions.push('versions');
        if (canDownloadLatest) actions.push('copy');
      }
      if (canShare) actions.push('share');

      let latestStatExists = false;
      let latestDestroyed = false;
      try {
        const readable = await resolveReadableTarget({
          db: pool,
          adapters,
          locationAdapterKind: node.location_adapter_kind,
          locationId: node.location_id,
          storageKey: node.storage_key,
          nodeId: node.id,
          versionId: node.current_version_id ?? null,
        });
        latestStatExists = (await readable.adapter.stat(readable.storageKey)).exists;
      } catch (err) {
        if (err instanceof StorageError && err.code === 'BLOB_DESTROYED') {
          latestDestroyed = true;
        } else if (err instanceof StorageError && err.code === 'NOT_FOUND') {
          latestStatExists = false;
        } else {
          throw err;
        }
      }
      if (latestDestroyed || !latestStatExists) {
        return reply.code(200).send({
          status: 'unavailable' as const,
          ref,
          reason: latestDestroyed ? ('BLOB_DESTROYED' as const) : ('NOT_FOUND' as const),
          message: latestDestroyed
            ? 'Referenced file has been destroyed by compliance policy'
            : 'Underlying file content is missing from storage',
          actions: [],
        });
      }

      let latestVer: VersionRow | undefined;
      if (node.location_adapter_kind === 'managed_posix') {
        const { rows } = await pool.query<VersionRow>(
          `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
           FROM fs_file_versions
           WHERE node_id = $1
           ORDER BY (version = $2) DESC, version DESC
           LIMIT 1`,
          [node.id, node.version]
        );
        latestVer = rows[0];
      }

      return reply.code(200).send({
        status: 'available' as const,
        ref,
        resolvedRevision: latestVer
          ? { mode: 'pinned' as const, versionId: latestVer.id }
          : { mode: 'latest' as const },
        metadata: {
          id: node.id,
          locationId: node.location_id,
          name: node.name,
          mimeType: node.mime_type,
          extension: node.extension,
          sizeBytes: Number(node.size_bytes),
          sha256: node.sha256,
          etag: node.etag,
          version: node.version,
          versionId: latestVer?.id ?? null,
          retentionState: latestVer?.retention_state ?? null,
          sourceNodeStatus: node.status === 'detached' ? 'active' : node.status,
          accessibleViaRetention: false,
          createdAt: node.created_at.toISOString(),
          updatedAt: node.updated_at.toISOString(),
          contentUrl: `/api/v1/files/${node.id}/content`,
          previewRepresentation: previewRep,
          previewUrl: previewRep ? `/api/v1/files/${node.id}/preview/${previewRep}` : null,
          accessTier: access.effectiveTier ?? 'full',
          watermark: Boolean(access.watermark),
          watermarkText: access.watermarkText ?? null,
        },
        actions,
      });
    }
  );
}
