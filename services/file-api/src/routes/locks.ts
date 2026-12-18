import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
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
  CheckinLockBodySchema,
  CheckinLockResponseSchema,
  CheckoutLockBodySchema,
  CheckoutLockResponseSchema,
  GetLockStatusResponseSchema,
  NodeIdParamsSchema,
  ReleaseLockBodySchema,
  ReleaseLockResponseSchema,
  RenewLockBodySchema,
  RenewLockResponseSchema,
} from '../schemas.js';
import {
  clampEditLockTtl,
  getActiveEditLock,
  mapEditLockSummary,
  type EditLockRow,
} from '../storage/edit-locks.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';

function dispatchLockOutbox(
  eventBus: FileEventBus | undefined,
  rows: readonly (OutboxRecordRow | null | undefined)[]
): void {
  if (rows.length === 0 || !eventBus) return;
  if (eventBus instanceof PostgresOutboxEventBus) {
    eventBus.dispatchCommittedRows(rows);
  }
}

export function registerEditLockRoutes(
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

  // 1. GET /api/v1/nodes/:id/lock — files.getLockStatus()
  typedApp.get(
    '/api/v1/nodes/:id/lock',
    {
      schema: {
        tags: ['Locks'],
        summary: 'Inspect current CAD/WPS collaborative edit lock status for a file',
        operationId: 'getFileLockStatus',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: GetLockStatusResponseSchema,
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

      const active = await getActiveEditLock(pool, id);
      if (!active) {
        return reply.code(200).send({ locked: false, lock: null });
      }
      return reply.code(200).send({
        locked: true,
        lock: mapEditLockSummary(active, session.user.id),
        ...(active.holder_user_id === session.user.id ? { lockToken: active.lock_token } : {}),
      });
    }
  );

  // 2. POST /api/v1/nodes/:id/lock/checkout — files.checkout()
  typedApp.post(
    '/api/v1/nodes/:id/lock/checkout',
    {
      schema: {
        tags: ['Locks'],
        summary: 'Acquire an exclusive collaborative edit lock (checkout) on an active managed file',
        operationId: 'checkoutFileLock',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: CheckoutLockBodySchema,
        response: {
          200: CheckoutLockResponseSchema,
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
      const { id } = request.params;
      const body = request.body ?? { clientApp: 'files.workspace', reason: '' };
      const ttlSeconds = clampEditLockTtl(body.ttlSeconds);
      const expectedEtag = extractIfMatchHeader(request) ?? body.expectedEtag;

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/nodes/:id/lock/checkout',
          requestPayload: { id, body, expectedEtag },
        },
        async () => {
          const outboxRows: Array<OutboxRecordRow | null> = [];
          const result = await withFileTransaction(pool, async (db) => {
            await lockNodeLocation(db, id);
            const access = await checkNodeAccess(db, session.user, id, 'edit');
            if (!access.allowed || !access.node) {
              sendError(
                reply,
                access.reason === 'NOT_FOUND' ? 404 : 403,
                access.reason ?? 'FORBIDDEN',
                access.reason === 'READ_ONLY_MOUNT'
                  ? 'Cannot check out a file on a read-only mount'
                  : 'Edit permission required to check out this file',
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
                'Only active managed files support exclusive edit checkout',
                request.id
              );
              return null;
            }

            if (expectedEtag && !matchesIfMatch(expectedEtag, node.etag, { required: true })) {
              sendError(
                reply,
                409,
                'CONFLICT',
                'Expected ETag does not match current file version before checkout',
                request.id
              );
              return null;
            }

            const {
              rows: [existing],
            } = await db.query<EditLockRow>('SELECT * FROM fs_edit_locks WHERE node_id = $1 FOR UPDATE', [id]);
            if (existing) {
              if (existing.expires_at.getTime() <= Date.now()) {
                await db.query('DELETE FROM fs_edit_locks WHERE node_id = $1', [id]);
              } else if (existing.holder_user_id !== session.user.id) {
                sendError(
                  reply,
                  409,
                  'EDIT_LOCKED',
                  `File is already checked out by ${existing.holder_display_name || existing.holder_login} (${existing.client_app}) until ${existing.expires_at.toISOString()}`,
                  request.id
                );
                return null;
              } else {
                // Idempotent re-checkout / refresh by the same holder
                const {
                  rows: [refreshed],
                } = await db.query<EditLockRow>(
                  `UPDATE fs_edit_locks
                   SET client_app = $2,
                       client_host = COALESCE($3, client_host),
                       reason = CASE WHEN $4 <> '' THEN $4 ELSE reason END,
                       renewed_at = now(),
                       expires_at = now() + ($5 || ' seconds')::interval
                   WHERE node_id = $1
                   RETURNING *`,
                  [id, body.clientApp, body.clientHost ?? null, body.reason ?? '', String(ttlSeconds)]
                );
                return {
                  statusCode: 200,
                  body: {
                    lock: mapEditLockSummary(refreshed!, session.user.id),
                    lockToken: refreshed!.lock_token,
                  },
                };
              }
            }

            const {
              rows: [latestVer],
            } = await db.query<{ id: string }>(
              `SELECT id FROM fs_file_versions
               WHERE node_id = $1
               ORDER BY (version = $2) DESC, version DESC
               LIMIT 1`,
              [id, node.version]
            );

            const {
              rows: [inserted],
            } = await db.query<EditLockRow>(
              `INSERT INTO fs_edit_locks
                 (node_id, holder_user_id, holder_login, holder_display_name, client_app, client_host,
                  base_version_id, base_etag, reason, expires_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + ($10 || ' seconds')::interval)
               RETURNING *`,
              [
                id,
                session.user.id,
                session.user.login,
                session.user.displayName,
                body.clientApp,
                body.clientHost ?? null,
                latestVer?.id ?? null,
                node.etag,
                body.reason ?? '',
                String(ttlSeconds),
              ]
            );

            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
               VALUES ($1, $2, 'files.lock.checkout', 'file', $3, 'success', $4, $5::jsonb)`,
              [
                session.user.id,
                session.user.login,
                id,
                request.id,
                JSON.stringify({
                  clientApp: body.clientApp,
                  ttlSeconds,
                  baseVersionId: latestVer?.id ?? null,
                }),
              ]
            );

            outboxRows.push(
              await enqueueOutboxEvent(db, {
                eventType: 'lock.acquired',
                locationId: node.location_id,
                parentId: node.parent_id,
                nodeId: node.id,
                versionId: latestVer?.id ?? null,
                action: 'lock.acquired',
                actorUserId: session.user.id,
                visibility: {
                  locationCategory: node.location_category,
                  ownerUserId: node.owner_user_id ?? null,
                  ownerLogin: node.owner_login,
                },
                payload: {
                  holderLogin: session.user.login,
                  clientApp: body.clientApp,
                  expiresAt: inserted!.expires_at.toISOString(),
                },
              })
            );

            return {
              statusCode: 200,
              body: {
                lock: mapEditLockSummary(inserted!, session.user.id),
                lockToken: inserted!.lock_token,
              },
            };
          });
          if (result) dispatchLockOutbox(eventBus, outboxRows);
          return result;
        }
      );
    }
  );

  // 3. POST /api/v1/nodes/:id/lock/renew — files.renewLock()
  typedApp.post(
    '/api/v1/nodes/:id/lock/renew',
    {
      schema: {
        tags: ['Locks'],
        summary: 'Extend the lease TTL of an active edit lock held by the current user',
        operationId: 'renewFileLock',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: RenewLockBodySchema,
        response: {
          200: RenewLockResponseSchema,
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
      const { id } = request.params;
      const body = request.body ?? {};
      const lockToken = extractEditLockTokenHeader(request) ?? body.lockToken;
      const ttlSeconds = clampEditLockTtl(body.ttlSeconds);

      const outboxRows: Array<OutboxRecordRow | null> = [];
      const renewed = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const access = await checkNodeAccess(db, session.user, id, 'edit');
        if (!access.allowed || !access.node) {
          sendError(reply, access.reason === 'NOT_FOUND' ? 404 : 403, access.reason ?? 'FORBIDDEN', 'Access denied', request.id);
          return null;
        }

        const {
          rows: [existing],
        } = await db.query<EditLockRow>('SELECT * FROM fs_edit_locks WHERE node_id = $1 FOR UPDATE', [id]);
        if (!existing || existing.expires_at.getTime() <= Date.now()) {
          if (existing) await db.query('DELETE FROM fs_edit_locks WHERE node_id = $1', [id]);
          sendError(reply, 409, 'LOCK_EXPIRED', 'No active edit lock found for this file', request.id);
          return null;
        }
        if (existing.holder_user_id !== session.user.id) {
          sendError(reply, 409, 'EDIT_LOCKED', 'Edit lock is held by another user', request.id);
          return null;
        }
        if (!lockToken || existing.lock_token !== lockToken) {
          sendError(reply, 409, 'EDIT_LOCK_TOKEN_REQUIRED', 'Matching lockToken is required to renew lock', request.id);
          return null;
        }

        const {
          rows: [updated],
        } = await db.query<EditLockRow>(
          `UPDATE fs_edit_locks
           SET renewed_at = now(), expires_at = now() + ($2 || ' seconds')::interval
           WHERE node_id = $1
           RETURNING *`,
          [id, String(ttlSeconds)]
        );

        outboxRows.push(
          await enqueueOutboxEvent(db, {
            eventType: 'lock.renewed',
            locationId: access.node.location_id,
            parentId: access.node.parent_id,
            nodeId: id,
            action: 'lock.renewed',
            actorUserId: session.user.id,
            visibility: {
              locationCategory: access.node.location_category,
              ownerUserId: access.node.owner_user_id ?? null,
              ownerLogin: access.node.owner_login,
            },
            payload: { expiresAt: updated!.expires_at.toISOString() },
          })
        );

        return { lock: mapEditLockSummary(updated!, session.user.id) };
      });
      if (!renewed) return;
      dispatchLockOutbox(eventBus, outboxRows);
      return reply.code(200).send(renewed);
    }
  );

  // 4. POST /api/v1/nodes/:id/lock/checkin — files.checkin()
  typedApp.post(
    '/api/v1/nodes/:id/lock/checkin',
    {
      schema: {
        tags: ['Locks'],
        summary: 'Complete a collaborative editing session (checkin), verifying version/ETag and releasing the lock',
        operationId: 'checkinFileLock',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: CheckinLockBodySchema,
        response: {
          200: CheckinLockResponseSchema,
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
      const { id } = request.params;
      const body = request.body ?? {};
      const lockToken = extractEditLockTokenHeader(request) ?? body.lockToken;
      const expectedEtag = extractIfMatchHeader(request) ?? body.expectedEtag;

      const outboxRows: Array<OutboxRecordRow | null> = [];
      const checkedIn = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const access = await checkNodeAccess(db, session.user, id, 'edit');
        if (!access.allowed || !access.node) {
          sendError(reply, access.reason === 'NOT_FOUND' ? 404 : 403, access.reason ?? 'FORBIDDEN', 'Access denied', request.id);
          return null;
        }
        const node = access.node;

        const {
          rows: [existing],
        } = await db.query<EditLockRow>('SELECT * FROM fs_edit_locks WHERE node_id = $1 FOR UPDATE', [id]);
        if (!existing || existing.expires_at.getTime() <= Date.now()) {
          if (existing) await db.query('DELETE FROM fs_edit_locks WHERE node_id = $1', [id]);
          sendError(reply, 409, 'LOCK_EXPIRED', 'Edit lock has expired or does not exist', request.id);
          return null;
        }
        if (existing.holder_user_id !== session.user.id) {
          sendError(reply, 409, 'EDIT_LOCKED', 'Cannot check in a file locked by another user', request.id);
          return null;
        }
        if (!lockToken || existing.lock_token !== lockToken) {
          sendError(reply, 409, 'EDIT_LOCK_TOKEN_REQUIRED', 'Matching lockToken is required to check in', request.id);
          return null;
        }
        if (expectedEtag && !matchesIfMatch(expectedEtag, node.etag, { required: true })) {
          sendError(reply, 409, 'CONFLICT', 'Checkin ETag does not match current file version', request.id);
          return null;
        }

        const {
          rows: [latestVer],
        } = await db.query<{ id: string; version: number }>(
          `SELECT id, version FROM fs_file_versions
           WHERE node_id = $1
           ORDER BY (version = $2) DESC, version DESC
           LIMIT 1`,
          [id, node.version]
        );
        if (body.newVersionId && latestVer && body.newVersionId !== latestVer.id) {
          sendError(
            reply,
            409,
            'VERSION_CONFLICT',
            'Checkin newVersionId does not match the latest committed file version',
            request.id
          );
          return null;
        }

        await db.query('DELETE FROM fs_edit_locks WHERE node_id = $1', [id]);
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.lock.checkin', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            session.user.id,
            session.user.login,
            id,
            request.id,
            JSON.stringify({
              version: latestVer?.version ?? node.version,
              versionId: latestVer?.id ?? null,
              changeNote: body.changeNote ?? '',
            }),
          ]
        );

        outboxRows.push(
          await enqueueOutboxEvent(db, {
            eventType: 'lock.checked_in',
            locationId: node.location_id,
            parentId: node.parent_id,
            nodeId: id,
            versionId: latestVer?.id ?? null,
            action: 'lock.checked_in',
            actorUserId: session.user.id,
            visibility: {
              locationCategory: node.location_category,
              ownerUserId: node.owner_user_id ?? null,
              ownerLogin: node.owner_login,
            },
            payload: {
              holderLogin: session.user.login,
              version: latestVer?.version ?? node.version,
              changeNote: body.changeNote ?? '',
            },
          })
        );

        return {
          ok: true as const,
          checkedIn: true as const,
          nodeId: id,
          version: latestVer?.version ?? node.version,
          versionId: latestVer?.id ?? null,
        };
      });

      if (!checkedIn) return;
      dispatchLockOutbox(eventBus, outboxRows);
      return reply.code(200).send(checkedIn);
    }
  );

  // 5. POST /api/v1/nodes/:id/lock/release — files.releaseLock()
  typedApp.post(
    '/api/v1/nodes/:id/lock/release',
    {
      schema: {
        tags: ['Locks'],
        summary: 'Release an active edit lock (holder with lockToken, or space manager with force=true)',
        operationId: 'releaseFileLock',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: ReleaseLockBodySchema,
        response: {
          200: ReleaseLockResponseSchema,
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
      const { id } = request.params;
      const body = request.body ?? { force: false };
      const lockToken = extractEditLockTokenHeader(request) ?? body.lockToken;

      const outboxRows: Array<OutboxRecordRow | null> = [];
      const released = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const access = await checkNodeAccess(db, session.user, id, 'read');
        if (!access.allowed || !access.node) {
          sendError(reply, access.reason === 'NOT_FOUND' ? 404 : 403, access.reason ?? 'FORBIDDEN', 'Access denied', request.id);
          return null;
        }
        const node = access.node;
        const canForceUnlock = Boolean(body.force && access.effectiveActions?.has('manage'));

        const {
          rows: [existing],
        } = await db.query<EditLockRow>('SELECT * FROM fs_edit_locks WHERE node_id = $1 FOR UPDATE', [id]);
        if (!existing) {
          return { ok: true as const, released: false };
        }
        if (existing.expires_at.getTime() <= Date.now()) {
          await db.query('DELETE FROM fs_edit_locks WHERE node_id = $1', [id]);
          return { ok: true as const, released: true };
        }

        const isHolder = existing.holder_user_id === session.user.id;
        if (!isHolder && !canForceUnlock) {
          sendError(
            reply,
            403,
            'FORBIDDEN',
            'Only the lock holder or a space manager (with force=true) can release this lock',
            request.id
          );
          return null;
        }
        if (isHolder && !canForceUnlock && lockToken && existing.lock_token !== lockToken) {
          sendError(reply, 409, 'EDIT_LOCK_TOKEN_REQUIRED', 'Provided lockToken does not match active lock', request.id);
          return null;
        }

        await db.query('DELETE FROM fs_edit_locks WHERE node_id = $1', [id]);
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.lock.release', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            session.user.id,
            session.user.login,
            id,
            request.id,
            JSON.stringify({ forced: !isHolder, previousHolder: existing.holder_login }),
          ]
        );

        outboxRows.push(
          await enqueueOutboxEvent(db, {
            eventType: 'lock.released',
            locationId: node.location_id,
            parentId: node.parent_id,
            nodeId: id,
            action: 'lock.released',
            actorUserId: session.user.id,
            visibility: {
              locationCategory: node.location_category,
              ownerUserId: node.owner_user_id ?? null,
              ownerLogin: node.owner_login,
            },
            payload: {
              forced: !isHolder,
              previousHolder: existing.holder_login,
            },
          })
        );

        return { ok: true as const, released: true };
      });

      if (!released) return;
      dispatchLockOutbox(eventBus, outboxRows);
      return reply.code(200).send(released);
    }
  );
}
