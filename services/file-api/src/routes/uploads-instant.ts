import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { authorize, type AuthorizationDecision } from '../auth/authorize.js';
import { strictestAccessTier } from '../auth/constraints.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import type { FileEventBus } from '../events/node-events.js';
import { PostgresOutboxEventBus, type OutboxRecordRow } from '../events/outbox.js';
import {
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  runIdempotentJson,
} from '../http/idempotency.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import {
  assertDestinationStorageQuotas,
  resolveDestinationStorageBackendRecord,
} from '../storage/destination-backend.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { getUploadDestination, publishManagedUpload } from '../storage/publish-upload.js';
import { withFileTransaction } from '../storage/tree.js';

export const InstantUploadBodySchema = z.object({
  locationId: z.string().trim().min(1).max(120),
  parentId: z.string().uuid().nullable().default(null),
  replaceId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(255),
  mime: z.string().trim().max(180).default('application/octet-stream'),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{64}$/, 'sha256 must be a 64-character hex string'),
  conflict: z.enum(['fail', 'keepBoth']).default('fail'),
});

export const InstantUploadResponseSchema = z.discriminatedUnion('instant', [
  z.object({
    instant: z.literal(false),
  }),
  z.object({
    instant: z.literal(true),
    nodeId: z.string().uuid(),
  }),
]);

const MIN_INSTANT_RESPONSE_MS = 20;

async function padResponseFloor(startedAtMs: number): Promise<void> {
  const elapsed = performance.now() - startedAtMs;
  if (elapsed >= MIN_INSTANT_RESPONSE_MS) return;
  await new Promise<void>((resolve) => setTimeout(resolve, MIN_INSTANT_RESPONSE_MS - elapsed));
}

async function resolveDestinationScopeOwner(
  db: PoolClient | Pool,
  locationId: string,
  parentId: string | null
): Promise<{ projectId: string | null; deptId: string | null }> {
  if (!parentId) return { projectId: null, deptId: null };
  const res = await db
    .query<{ project_id: string | null; dept_id: string | null }>(
      `WITH RECURSIVE anc AS (
         SELECT id, parent_id FROM fs_nodes WHERE id = $1::uuid AND location_id = $2
         UNION ALL
         SELECT p.id, p.parent_id FROM fs_nodes p JOIN anc ON p.id = anc.parent_id
       )
       SELECT
         (SELECT ps.project_id FROM fs_project_spaces ps JOIN anc ON anc.id = ps.root_node_id LIMIT 1) AS project_id,
         (SELECT fd.dept_id FROM fs_departments fd JOIN anc ON anc.id = fd.root_node_id LIMIT 1) AS dept_id`,
      [parentId, locationId]
    )
    .catch(() => ({ rows: [] as Array<{ project_id: string | null; dept_id: string | null }> }));
  return {
    projectId: res.rows[0]?.project_id ?? null,
    deptId: res.rows[0]?.dept_id ?? null,
  };
}

/**
 * Restricted zero-traffic Instant Upload (`POST /api/v1/uploads/instant`, ADR-034):
 *  1. Checks destination upload authorization FIRST so destination errors never leak blob existence.
 *  2. Requires caller to hold `full` unwatermarked download access on at least one live version
 *     referencing the active backend's blob (`download_watermarked` and `preview_only*` return
 *     identical `{ instant: false }` so watermarked files can never be laundered into raw copies).
 *  3. Enforces MAC `noExternalShare` boundary and inherits source `sensitivityLevel`,
 *     `noExternalShare`, and `maxAccessTier` onto the newly created node.
 */
export function registerInstantUploadRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  typedApp.post(
    '/api/v1/uploads/instant',
    {
      schema: {
        tags: ['Uploads'],
        summary:
          'Attempt restricted zero-byte instant pointer creation when caller holds full access to an existing content-addressed blob',
        operationId: 'tryInstantUpload',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: InstantUploadBodySchema,
        response: {
          200: InstantUploadResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          413: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const startedAt = performance.now();
      const body = request.body;
      const cleanName = sanitizeNodeName(body.name);
      if (!cleanName) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid file name', request.id);
      }
      if (body.sizeBytes > config.maxUploadBytes) {
        return sendError(
          reply,
          413,
          'PAYLOAD_TOO_LARGE',
          'File exceeds maximum upload size',
          request.id
        );
      }

      const ifMatch = extractIfMatchHeader(request);
      const lockToken = extractEditLockTokenHeader(request);
      const cleanSha = body.sha256.toLowerCase();

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/uploads/instant',
          requestPayload: {
            locationId: body.locationId,
            parentId: body.parentId,
            replaceId: body.replaceId ?? null,
            name: cleanName,
            sizeBytes: body.sizeBytes,
            sha256: cleanSha,
            conflict: body.conflict,
            ifMatch: ifMatch ?? null,
          },
        },
        async () => {
          // 1. Validate destination write permission BEFORE probing fs_blobs (zero oracle leakage)
          let destPermission: Awaited<ReturnType<typeof getUploadDestination>> = null;
          try {
            destPermission = await withFileTransaction(pool, async (db) => {
              const dest = await getUploadDestination(db, session, {
                locationId: body.locationId,
                parentId: body.parentId,
                replaceId: body.replaceId ?? null,
                ifMatch,
                lockToken,
              });
              if (!dest) return null;
              await assertDestinationStorageQuotas(db, config, {
                locationId: body.locationId,
                parentId: body.parentId,
                locationCategory: dest.category,
                ownerUserId: dest.replacementOwnerUserId ?? session.user.id,
                incomingBytes: body.sizeBytes,
                replaceNodeId: body.replaceId ?? null,
              });
              return dest;
            });
          } catch (err) {
            if (err instanceof StorageError) {
              sendError(reply, err.statusCode, err.code, err.message, request.id);
              return null;
            }
            throw err;
          }
          if (!destPermission) {
            sendError(reply, 403, 'FORBIDDEN', 'Cannot upload to the destination', request.id);
            return null;
          }

          // 2. Locate matching active blob on the destination's routed storage backend (domain-isolated dedup!)
          const activeBackend = await resolveDestinationStorageBackendRecord(pool, {
            locationId: body.locationId,
            parentId: body.parentId,
          });
          if (!activeBackend) {
            await padResponseFloor(startedAt);
            return { statusCode: 200, body: { instant: false as const } };
          }

          const blobRes = await pool.query<{
            id: string;
            storage_key: string;
            size_bytes: string;
            sha256: string;
          }>(
            `SELECT id, storage_key, size_bytes::text AS size_bytes, sha256
             FROM fs_blobs
             WHERE backend_id = $1::uuid
               AND sha256 = $2
               AND size_bytes = $3
               AND state = 'active'
             ORDER BY canonical DESC, created_at ASC
             LIMIT 1`,
            [activeBackend.id, cleanSha, body.sizeBytes]
          );
          const candidateBlob = blobRes.rows[0];
          if (!candidateBlob) {
            await padResponseFloor(startedAt);
            return { statusCode: 200, body: { instant: false as const } };
          }

          // 3. Verify caller holds `full` unwatermarked access on at least one live version of this blob
          const versionsRes = await pool.query<{
            version_id: string;
            node_id: string;
            etag: string | null;
          }>(
            `SELECT v.id AS version_id, v.node_id, v.etag
             FROM fs_file_versions v
             JOIN fs_nodes n ON n.id = v.node_id
             WHERE v.blob_id = $1::uuid
               AND n.status IN ('active', 'detached')
             ORDER BY v.created_at DESC
             LIMIT 25`,
            [candidateBlob.id]
          );

          const destScope = await resolveDestinationScopeOwner(
            pool,
            body.locationId,
            body.parentId
          );

          let authorizedDecision: AuthorizationDecision | null = null;
          let sourceEtag: string | null = null;

          for (const ver of versionsRes.rows) {
            const decision = await authorize(pool, session.user, 'download', {
              resourceId: ver.node_id,
              versionId: ver.version_id,
            });
            if (
              !decision.allowed ||
              !decision.node ||
              !decision.effectiveActions.has('download') ||
              decision.effectiveTier !== 'full' ||
              decision.watermark
            ) {
              continue;
            }

            if (decision.policy.noExternalShare) {
              const srcNode = decision.node as {
                owning_project_id?: string | null;
                owning_dept_id?: string | null;
                location_id: string;
              };
              const sameProject =
                Boolean(srcNode.owning_project_id) &&
                srcNode.owning_project_id === destScope.projectId;
              const sameDept =
                Boolean(srcNode.owning_dept_id) && srcNode.owning_dept_id === destScope.deptId;
              if (!sameProject && !sameDept) {
                continue;
              }
            }

            authorizedDecision = decision;
            sourceEtag = ver.etag;
            break;
          }

          if (!authorizedDecision) {
            await padResponseFloor(startedAt);
            return { statusCode: 200, body: { instant: false as const } };
          }

          // 4. Atomically bind a new file/version pointer to the existing blob with inherited MAC policy
          const outboxRows: Array<OutboxRecordRow | null> = [];
          const newNodeId = randomUUID();
          const inheritedPolicy = authorizedDecision.policy;

          try {
            const published = await withFileTransaction(pool, async (db) => {
              const lockedBlob = await db.query<{ storage_key: string; state: string }>(
                `SELECT storage_key, state
                 FROM fs_blobs
                 WHERE id = $1::uuid AND state = 'active'
                 FOR UPDATE`,
                [candidateBlob.id]
              );
              if (!lockedBlob.rows[0]) return null;

              const nodeId = await publishManagedUpload(
                db,
                session,
                newNodeId,
                {
                  locationId: body.locationId,
                  parentId: body.parentId,
                  replaceId: body.replaceId ?? null,
                  ifMatch,
                  lockToken,
                  conflict: body.conflict,
                  name: cleanName,
                  mime: body.mime,
                  quota: config,
                  explicitBackendId: activeBackend.id,
                  inheritedPolicy,
                },
                {
                  storageKey: lockedBlob.rows[0].storage_key,
                  sizeBytes: body.sizeBytes,
                  sha256: cleanSha,
                  etag:
                    sourceEtag ||
                    `"${cleanSha.slice(0, 24)}-${body.sizeBytes}"`,
                },
                request.id,
                outboxRows
              );
              if (!nodeId) return null;

              // If replacing an existing node, ensure its MAC policy is at least as strict as BOTH its existing policy and the source
              if (body.replaceId) {
                await db.query(
                  `UPDATE fs_nodes
                   SET no_external_share = (no_external_share OR $2::boolean),
                       sensitivity_level = CASE
                         WHEN sensitivity_level = 'controlled' OR $3::text = 'controlled' THEN 'controlled'
                         WHEN sensitivity_level = 'internal' OR $3::text = 'internal' THEN 'internal'
                         ELSE 'public'
                       END,
                       max_access_tier = CASE
                         WHEN max_access_tier = 'preview_only_timed' OR $4::text = 'preview_only_timed' THEN 'preview_only_timed'
                         WHEN max_access_tier = 'preview_only' OR $4::text = 'preview_only' THEN 'preview_only'
                         WHEN max_access_tier = 'download_watermarked' OR $4::text = 'download_watermarked' THEN 'download_watermarked'
                         ELSE 'full'
                       END
                   WHERE id = $1::uuid`,
                  [
                    nodeId,
                    inheritedPolicy.noExternalShare,
                    inheritedPolicy.sensitivityLevel,
                    strictestAccessTier(inheritedPolicy.maxAccessTier, 'full'),
                  ]
                );
              }

              return { nodeId, locationCategory: destPermission!.category };
            });

            if (!published) {
              await padResponseFloor(startedAt);
              return { statusCode: 200, body: { instant: false as const } };
            }

            if (eventBus) {
              if (eventBus instanceof PostgresOutboxEventBus && outboxRows.length > 0) {
                eventBus.dispatchCommittedRows(outboxRows);
              } else {
                eventBus.publish({
                  type: 'node.changed',
                  locationId: body.locationId,
                  parentId: body.parentId,
                  nodeId: published.nodeId,
                  action: body.replaceId ? 'version.upload' : 'file.upload',
                  at: new Date().toISOString(),
                  visibility: {
                    locationCategory: published.locationCategory,
                    ownerUserId: session.user.id,
                    ownerLogin: session.user.login,
                  },
                });
              }
            }

            await padResponseFloor(startedAt);
            return {
              statusCode: 200,
              body: { instant: true as const, nodeId: published.nodeId },
            };
          } catch (err) {
            if (err instanceof StorageError) {
              sendError(reply, err.statusCode, err.code, err.message, request.id);
              return null;
            }
            throw err;
          }
        }
      );
    }
  );
}
