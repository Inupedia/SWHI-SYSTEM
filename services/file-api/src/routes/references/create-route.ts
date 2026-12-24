import { checkNodeAccess } from '../../auth/scope.js';
import { sendError } from '../../auth/session.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../../events/outbox.js';
import { matchesIfMatch, runIdempotentJson } from '../../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CreateReferenceBodySchema,
  CreateReferenceResponseSchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import {
  assertBlobLiveForMutation,
  resolveReadableTarget,
} from '../../storage/resolve-readable.js';
import { createSubmissionHold, type VersionRetentionState } from '../../storage/retention.js';
import { lockNodeLocation, withFileTransaction } from '../../storage/tree.js';
import {
  dispatchOutbox,
  type ReferenceRouteContext,
  type VersionRow,
} from './shared.js';

export function registerCreateReferenceRoute(ctx: ReferenceRouteContext): void {
  const { typedApp, pool, adapters, eventBus, requireMutationSession } = ctx;

  // 1. POST /api/v1/references — Mint a latest or pinned FileRef
  // P0-2: Formal submissions MUST specify explicit `versionId` (and optionally `expectedEtag`);
  //       returns 409 VERSION_CONFLICT if the file advanced to a newer version after user selection.
  // P0-3: Formal submissions create a short-lived `pending_submission` hold (3-stage lifecycle)
  //       rather than permanently locking `pinned_submission` before business commit succeeds.
  typedApp.post(
    '/api/v1/references',
    {
      schema: {
        tags: ['References'],
        summary:
          'Create a latest or pinned FileRef for an active managed file (submission requires explicit versionId and stages a temporary retention hold)',
        operationId: 'createFileReference',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateReferenceBodySchema,
        response: {
          201: CreateReferenceResponseSchema,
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
      const body = request.body;

      if (body.purpose === 'submission' && !body.versionId) {
        return sendError(
          reply,
          400,
          'VALIDATION_ERROR',
          'Formal submission references require an explicit versionId to prevent submitting an unintended version',
          request.id,
          { versionId: ['Explicit versionId is required when purpose is submission'] }
        );
      }

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/references',
          requestPayload: body,
        },
        async () => {
          const effectiveMode = body.purpose === 'submission' ? 'pinned' : body.mode;
          const requiredAccess = body.purpose === 'submission' ? 'submit' : 'read';

          // Pre-verify physical storage outside transaction locks ONLY AFTER read/submit authorization succeeds
          if (effectiveMode !== 'latest') {
            const preAccess = await checkNodeAccess(pool, session.user, body.nodeId, requiredAccess, {
              allowTrash: false,
            });
            if (
              preAccess.allowed &&
              preAccess.node?.kind === 'file' &&
              preAccess.node.status === 'active' &&
              preAccess.node.location_adapter_kind === 'managed_posix'
            ) {
              try {
                const preVerRes = body.versionId
                  ? await pool.query<{ id: string; storage_key: string }>(
                      `SELECT id, storage_key FROM fs_file_versions WHERE node_id = $1 AND id = $2 LIMIT 1`,
                      [body.nodeId, body.versionId]
                    )
                  : await pool.query<{ id: string; storage_key: string }>(
                      `SELECT id, storage_key FROM fs_file_versions WHERE node_id = $1 ORDER BY version DESC LIMIT 1`,
                      [body.nodeId]
                    );
                const preVer = preVerRes.rows[0];
                if (preVer) {
                  const readable = await resolveReadableTarget({
                    db: pool,
                    adapters,
                    locationAdapterKind: preAccess.node.location_adapter_kind,
                    locationId: preAccess.node.location_id,
                    storageKey: preVer.storage_key,
                    nodeId: body.nodeId,
                    versionId: preVer.id,
                  });
                  const st = await readable.adapter.stat(readable.storageKey);
                  if (!st.exists) {
                    sendError(
                      reply,
                      410,
                      'VERSION_GONE',
                      'Target file version object is missing from storage',
                      request.id,
                      undefined,
                      { retryable: false }
                    );
                    return null;
                  }
                }
              } catch (err) {
                if (err instanceof StorageError) {
                  sendError(reply, err.statusCode, err.code, err.message, request.id);
                  return null;
                }
                throw err;
              }
            }
          }

          const outboxRows: Array<OutboxRecordRow | null> = [];
          let result: Awaited<ReturnType<typeof withFileTransaction<{
            statusCode: number;
            body: Record<string, unknown>;
          } | null>>> = null;
          try {
            result = await withFileTransaction(pool, async (db) => {
            await lockNodeLocation(db, body.nodeId);
            const access = await checkNodeAccess(db, session.user, body.nodeId, requiredAccess, {
              allowTrash: false,
            });
            if (!access.allowed || !access.node) {
              if (access.reason === 'NOT_FOUND') {
                const remoteCheck = await db.query(
                  'SELECT 1 FROM fs_remote_node_refs WHERE id = $1 LIMIT 1',
                  [body.nodeId]
                );
                if (remoteCheck.rowCount) {
                  sendError(
                    reply,
                    400,
                    'UNSUPPORTED_SOURCE',
                    'Only active managed files can be turned into FileRefs (NAS/local files are rejected)',
                    request.id
                  );
                  return null;
                }
              }
              sendError(
                reply,
                access.reason === 'NOT_FOUND' ? 404 : 403,
                access.reason ?? 'FORBIDDEN',
                access.reason === 'NOT_FOUND'
                  ? 'Referenced file not found or inactive'
                  : body.purpose === 'submission'
                    ? 'Submit permission required to stage a formal submission'
                    : 'Access denied',
                request.id
              );
              return null;
            }

            const node = access.node;
            if (node.kind !== 'file') {
              sendError(
                reply,
                400,
                'NOT_A_FILE',
                'Only active files can be referenced; folders are not supported',
                request.id
              );
              return null;
            }
            if (node.status !== 'active') {
              sendError(
                reply,
                409,
                'CONFLICT',
                'Only active files can be referenced',
                request.id
              );
              return null;
            }
            if (node.location_adapter_kind !== 'managed_posix') {
              sendError(
                reply,
                400,
                'UNSUPPORTED_SOURCE',
                'Only active managed space files are eligible for references and submissions',
                request.id
              );
              return null;
            }

            if (effectiveMode === 'latest') {
              await assertBlobLiveForMutation(db, { nodeId: node.id });
              await db.query(
                `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
                 VALUES ($1, $2, 'files.reference.create', 'file', $3, 'success', $4, $5::jsonb)`,
                [
                  session.user.id,
                  session.user.login,
                  node.id,
                  request.id,
                  JSON.stringify({ mode: 'latest', purpose: body.purpose }),
                ]
              );
              return {
                statusCode: 201,
                body: {
                  ref: {
                    v: 1 as const,
                    resourceId: node.id,
                    revision: { mode: 'latest' as const },
                  },
                  version: node.version,
                  etag: node.etag,
                },
              };
            }

            const currentVerQuery = await db.query<VersionRow>(
              `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
               FROM fs_file_versions
               WHERE node_id = $1
               ORDER BY (version = $2) DESC, version DESC
               LIMIT 1
               FOR UPDATE`,
              [node.id, node.version]
            );
            const currentVer = currentVerQuery.rows[0];

            const verQuery = body.versionId
              ? await db.query<VersionRow>(
                  `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
                   FROM fs_file_versions
                   WHERE node_id = $1 AND id = $2
                   FOR UPDATE`,
                  [node.id, body.versionId]
                )
              : currentVerQuery;
            const ver = verQuery.rows[0];
            if (!ver) {
              sendError(
                reply,
                410,
                'VERSION_GONE',
                'Target file version does not exist',
                request.id,
                undefined,
                { retryable: false }
              );
              return null;
            }

            if (body.purpose === 'submission') {
              if (!body.allowHistoricalVersion && currentVer && ver.id !== currentVer.id) {
                sendError(
                  reply,
                  409,
                  'VERSION_CONFLICT',
                  `文件已更新至最新版本 V${currentVer.version}（原选中版本为 V${ver.version}），请刷新并重新确认后再正式提资`,
                  request.id,
                  {
                    versionId: [
                      `Expected current version ${currentVer.id} (V${currentVer.version}), received ${ver.id} (V${ver.version})`,
                    ],
                  },
                  { retryable: false }
                );
                return null;
              }
              if (body.expectedEtag !== undefined) {
                const targetEtag = body.allowHistoricalVersion ? ver.etag : (node.etag ?? ver.etag);
                if (!matchesIfMatch(body.expectedEtag, targetEtag, { required: true })) {
                  sendError(
                    reply,
                    409,
                    'VERSION_CONFLICT',
                    `文件版本校验不一致（当前版本 V${currentVer?.version ?? node.version}），请刷新确认最新内容后再正式提资`,
                    request.id,
                    {
                      expectedEtag: [
                        `ETag mismatch; current version is V${currentVer?.version ?? node.version}`,
                      ],
                    },
                    { retryable: false }
                  );
                  return null;
                }
              }
            } else if (body.expectedEtag !== undefined) {
              if (!matchesIfMatch(body.expectedEtag, ver.etag, { required: true })) {
                sendError(
                  reply,
                  409,
                  'VERSION_CONFLICT',
                  'Pinned file version ETag does not match expected value',
                  request.id,
                  { expectedEtag: ['ETag mismatch for requested version'] },
                  { retryable: false }
                );
                return null;
              }
            }

            await assertBlobLiveForMutation(db, { versionId: ver.id });

            let retentionState: VersionRetentionState = ver.retention_state;
            let holdId: string | undefined;
            let holdExpiresAt: string | undefined;
            if (body.purpose === 'submission') {
              const staged = await createSubmissionHold(db, {
                nodeId: node.id,
                versionId: ver.id,
                actorUserId: session.user.id,
                intentSessionId: body.intentSessionId ?? null,
                ttlMinutes: body.holdTtlMinutes,
              });
              retentionState = staged.retentionState;
              holdId = staged.hold.id;
              holdExpiresAt = staged.hold.expires_at.toISOString();

              outboxRows.push(
                await enqueueOutboxEvent(db, {
                  eventType: 'submission.held',
                  locationId: node.location_id,
                  parentId: node.parent_id,
                  nodeId: node.id,
                  versionId: ver.id,
                  action: 'submission.held',
                  actorUserId: session.user.id,
                  visibility: {
                    locationCategory: node.location_category,
                    ownerUserId: node.owner_user_id ?? null,
                    ownerLogin: node.owner_login,
                  },
                  payload: {
                    holdId,
                    holdExpiresAt,
                    version: ver.version,
                    retentionState,
                    intentSessionId: body.intentSessionId ?? null,
                  },
                })
              );
            }

            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
               VALUES ($1, $2, 'files.reference.create', 'file', $3, 'success', $4, $5::jsonb)`,
              [
                session.user.id,
                session.user.login,
                node.id,
                request.id,
                JSON.stringify({
                  mode: 'pinned',
                  purpose: body.purpose,
                  versionId: ver.id,
                  version: ver.version,
                  retentionState,
                  ...(holdId ? { holdId } : {}),
                }),
              ]
            );

            return {
              statusCode: 201,
              body: {
                ref: {
                  v: 1 as const,
                  resourceId: node.id,
                  revision: { mode: 'pinned' as const, versionId: ver.id },
                },
                retentionState,
                ...(holdId ? { holdId } : {}),
                ...(holdExpiresAt ? { holdExpiresAt } : {}),
                version: ver.version,
                etag: ver.etag,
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
          if (result) dispatchOutbox(eventBus, outboxRows);
          return result;
        }
      );
    }
  );
}
