import { randomUUID } from 'node:crypto';
import type { FileGrantSubjectType } from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { authorize, type AuthorizationDecision } from '../auth/authorize.js';
import {
  actionsForMessageGrantTier,
  defaultActionsForTier,
  isExternalGrantTarget,
  strictestAccessTier,
  tierAllowsDownload,
  tierRequiresWatermark,
} from '../auth/constraints.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { ownsPersonalOrChatNode, type FileQueries } from '../auth/scope.js';
import { createFileSessionGuard, sendError, type AuthenticatedFileSession } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import { ApiErrorEnvelopeSchema, NodeIdParamsSchema, OkResponseSchema } from '../schemas.js';
import {
  GrantNodeShareBodySchema,
  NodeShareGrantParamsSchema,
  NodeSharesResponseSchema,
  PatchNodeShareGrantBodySchema,
  ShareDirectoryQuerySchema,
} from '../schemas-permissions.js';
import { purgeDetachedNodeIfUnreferenced } from '../storage/detached-nodes.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';
import { queryShareDirectoryAndGrants } from './share-queries.js';

async function authorizeGrantListingOrCreation(
  db: FileQueries,
  session: AuthenticatedFileSession,
  id: string,
  requireCreateShare: boolean,
  request: FastifyRequest,
  reply: FastifyReply
): Promise<AuthorizationDecision | null> {
  const decision = await authorize(db, session.user, requireCreateShare ? 'share' : 'read', {
    resourceId: id,
  });
  if (!decision.allowed || !decision.node) {
    sendError(
      reply,
      decision.reason === 'NOT_FOUND' ? 404 : 403,
      decision.reason ?? 'FORBIDDEN',
      decision.deniedBy?.reason ?? 'Cannot manage grants for this file',
      request.id
    );
    return null;
  }
  const canInspectGrants =
    decision.effectiveActions.has('share') ||
    decision.effectiveActions.has('manage') ||
    ownsPersonalOrChatNode(decision.node, session.user);
  if (!canInspectGrants) {
    sendError(reply, 403, 'FORBIDDEN', 'Cannot manage grants for this file', request.id);
    return null;
  }
  return decision;
}

export function registerShareRoutes(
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

  typedApp.get(
    '/api/v1/nodes/:id/share',
    {
      schema: {
        tags: ['Shares'],
        summary: 'Search share subjects and list unified grants (share, message, submission) on a node',
        operationId: 'getNodeShares',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        querystring: ShareDirectoryQuerySchema,
        response: {
          200: NodeSharesResponseSchema,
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
      const decision = await authorizeGrantListingOrCreation(pool, session, id, false, request, reply);
      if (!decision || !decision.node) return;

      const canManageAllGrants =
        decision.effectiveActions.has('manage') ||
        ownsPersonalOrChatNode(decision.node, session.user);

      const directoryAndGrants = await queryShareDirectoryAndGrants({
        pool,
        resourceId: id,
        actorUserId: session.user.id,
        searchQuery: request.query.q,
        canManageAllGrants,
      });

      return reply.code(200).send({
        ...directoryAndGrants,
        canManageAllGrants,
        policy: decision.policy,
      });
    }
  );

  typedApp.post(
    '/api/v1/nodes/:id/share',
    {
      schema: {
        tags: ['Shares'],
        summary: 'Create a unified grant on a file (supports ReBAC subjects, version pinning, and access tiers)',
        operationId: 'grantNodeShare',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: GrantNodeShareBodySchema,
        response: {
          201: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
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
      const body = request.body;

      const subjectType: FileGrantSubjectType = body.subjectType ?? 'user';
      const subjectId = (body.subjectId ?? body.recipientId ?? '').trim();

      const granted = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const decision = await authorizeGrantListingOrCreation(db, session, id, true, request, reply);
        if (!decision || !decision.node) return false;

        let sharedWithLogin: string | undefined;
        if (subjectType === 'user') {
          if (subjectId === session.user.id) {
            sendError(reply, 400, 'INVALID_RECIPIENT', 'Choose a different, verified Files user', request.id);
            return false;
          }
          const {
            rows: [recipient],
          } = await db.query<{ user_login: string }>(
            `SELECT user_login FROM fs_platform_users u WHERE platform_user_id = $1`,
            [subjectId]
          );
          if (!recipient) {
            sendError(reply, 400, 'INVALID_RECIPIENT', 'Choose a different, verified Files user', request.id);
            return false;
          }
          sharedWithLogin = recipient.user_login;
        }

        const nodeWithScope = decision.node as typeof decision.node & {
          owning_project_id?: string | null;
          owning_dept_id?: string | null;
        };
        if (
          decision.policy.noExternalShare &&
          isExternalGrantTarget({
            locationCategory: decision.node.location_category,
            resourceProjectId: nodeWithScope.owning_project_id,
            resourceDeptId: nodeWithScope.owning_dept_id,
            subjectType,
            subjectId,
          })
        ) {
          sendError(
            reply,
            403,
            'EXTERNAL_SHARE_BLOCKED',
            '该文件已设置禁止外发，不能共享给所属项目或部门以外的对象',
            request.id
          );
          return false;
        }

        // Enforce non-escalation: effective tier = strictest(requestedTier, granterTier, resourceMaxTier)
        const cappedByGranter = strictestAccessTier(body.accessTier, decision.effectiveTier);
        const effectiveTier = strictestAccessTier(cappedByGranter, decision.policy.maxAccessTier);
        const baseActions = defaultActionsForTier(effectiveTier);
        if (
          body.allowReshare &&
          tierAllowsDownload(effectiveTier) &&
          decision.effectiveActions.has('share')
        ) {
          baseActions.push('share');
        }
        const actions = baseActions.filter((act) => decision.effectiveActions.has(act));
        if (actions.length === 0) {
          sendError(reply, 403, 'INSUFFICIENT_PERMISSIONS', '当前权限不足以授予该访问档位', request.id);
          return false;
        }

        let pinnedVersionId: string | null = null;
        if (body.pinCurrentVersion) {
          pinnedVersionId = decision.node.current_version_id ?? null;
          if (!pinnedVersionId) {
            const verRes = await db.query<{ id: string }>(
              `SELECT id FROM fs_file_versions WHERE node_id = $1 ORDER BY version DESC LIMIT 1`,
              [id]
            );
            pinnedVersionId = verRes.rows[0]?.id ?? null;
          }
        }

        const grantId = randomUUID();
        const watermark = tierRequiresWatermark(effectiveTier) || decision.watermark;
        const sourceId = `share:${subjectType}:${subjectId}:${pinnedVersionId ?? 'latest'}`;

        await db.query(
          `INSERT INTO fs_grants (
             id, resource_id, version_id, subject_type, subject_id, actions,
             access_tier, watermark, source_type, source_id,
             granted_by_user_id, granted_by_login, expires_at, metadata
           )
           VALUES ($1, $2, $3::uuid, $4, $5, $6::text[], $7, $8, 'share', $9, $10::uuid, $11, $12::timestamptz, $13::jsonb)
           ON CONFLICT (
             resource_id,
             COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid),
             subject_type,
             subject_id,
             source_type,
             source_id
           ) WHERE revoked_at IS NULL
           DO UPDATE SET
             actions = EXCLUDED.actions,
             access_tier = EXCLUDED.access_tier,
             watermark = EXCLUDED.watermark,
             granted_by_user_id = EXCLUDED.granted_by_user_id,
             granted_by_login = EXCLUDED.granted_by_login,
             expires_at = EXCLUDED.expires_at,
             granted_at = now()`,
          [
            grantId,
            id,
            pinnedVersionId,
            subjectType,
            subjectId,
            actions,
            effectiveTier,
            watermark,
            sourceId,
            session.user.id,
            session.user.login,
            body.expiresAt ?? null,
            JSON.stringify(sharedWithLogin ? { sharedWithLogin } : {}),
          ]
        );
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1::uuid, $2, 'files.node.share', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            session.user.id,
            session.user.login,
            id,
            request.id,
            JSON.stringify({
              subjectType,
              subjectId,
              accessTier: effectiveTier,
              watermark,
              versionId: pinnedVersionId,
              expiresAt: body.expiresAt ?? null,
            }),
          ]
        );
        return true;
      });
      if (!granted) return;
      return reply.code(201).send({ ok: true });
    }
  );

  typedApp.delete(
    '/api/v1/nodes/:id/share/:grantId',
    {
      schema: {
        tags: ['Shares'],
        summary: 'Revoke a grant on a node (owners/managers can revoke any grant; sharers can revoke their own)',
        operationId: 'revokeNodeShare',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeShareGrantParamsSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id, grantId } = request.params;

      const revoked = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const decision = await authorizeGrantListingOrCreation(db, session, id, false, request, reply);
        if (!decision || !decision.node) return false;

        const canManageAll =
          decision.effectiveActions.has('manage') ||
          ownsPersonalOrChatNode(decision.node, session.user);

        const removed = await db.query<{ source_type: string }>(
          `UPDATE fs_grants
           SET revoked_at = now(), revoked_by_user_id = $3::uuid
           WHERE resource_id = $1
             AND id = $2
             AND revoked_at IS NULL
             AND ($4::boolean OR granted_by_user_id = $3::uuid)
           RETURNING source_type`,
          [id, grantId, session.user.id, canManageAll]
        );
        if (removed.rowCount && removed.rowCount > 0) {
          await purgeDetachedNodeIfUnreferenced(db, id);
        }

        if (!removed.rowCount) {
          // Check whether grant belongs to someone else and caller lacks manage permission
          const existsOther = await db.query(
            `SELECT 1 FROM fs_grants WHERE resource_id = $1 AND id = $2 AND revoked_at IS NULL`,
            [id, grantId]
          );
          if (existsOther.rowCount) {
            sendError(
              reply,
              403,
              'FORBIDDEN',
              '只有资源所有者、空间管理员或项目负责人可撤销他人创建的授权',
              request.id
            );
            return false;
          }
        } else {
          await db.query(
            `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
             VALUES ($1::uuid, $2, 'files.node.share.revoke', 'file', $3, 'success', $4, $5::jsonb)`,
            [
              session.user.id,
              session.user.login,
              id,
              request.id,
              JSON.stringify({ grantId, sourceType: removed.rows[0]?.source_type }),
            ]
          );
        }
        return true;
      });
      if (!revoked) return;
      return reply.code(200).send({ ok: true });
    }
  );

  typedApp.patch(
    '/api/v1/nodes/:id/share/:grantId',
    {
      schema: {
        tags: ['Shares'],
        summary: 'Update access tier, expiry, or reshare permission on an active grant',
        operationId: 'updateNodeShare',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeShareGrantParamsSchema,
        body: PatchNodeShareGrantBodySchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id, grantId } = request.params;
      const body = request.body;

      const updated = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const decision = await authorizeGrantListingOrCreation(db, session, id, false, request, reply);
        if (!decision || !decision.node) return false;
        const canManageAll =
          decision.effectiveActions.has('manage') || ownsPersonalOrChatNode(decision.node, session.user);
        const { rows: [existing] } = await db.query<{
          id: string;
          source_type: string;
          granted_by_user_id: string;
          actions: string[];
        }>(
          `SELECT id, source_type, granted_by_user_id, actions FROM fs_grants
           WHERE resource_id = $1 AND id = $2 AND revoked_at IS NULL`,
          [id, grantId]
        );
        if (!existing) {
          sendError(reply, 404, 'NOT_FOUND', '授权记录不存在或已撤销', request.id);
          return false;
        }
        if (!canManageAll && existing.granted_by_user_id !== session.user.id) {
          sendError(reply, 403, 'FORBIDDEN', '只有资源所有者、空间管理员或授权发起人可变更该授权权限', request.id);
          return false;
        }
        const effectiveTier = strictestAccessTier(
          strictestAccessTier(body.accessTier, decision.effectiveTier),
          decision.policy.maxAccessTier
        );
        const baseActions =
          existing.source_type === 'message'
            ? actionsForMessageGrantTier(effectiveTier)
            : defaultActionsForTier(effectiveTier);
        const allowReshare =
          body.allowReshare ?? (existing.source_type === 'message' ? effectiveTier === 'full' : existing.actions.includes('share'));
        if (
          allowReshare &&
          effectiveTier === 'full' &&
          tierAllowsDownload(effectiveTier) &&
          decision.effectiveActions.has('share') &&
          !baseActions.includes('share')
        ) {
          baseActions.push('share');
        }
        const actions = baseActions.filter((act) => decision.effectiveActions.has(act));
        if (actions.length === 0) {
          sendError(reply, 403, 'INSUFFICIENT_PERMISSIONS', '当前权限不足以变更为该访问档位', request.id);
          return false;
        }
        const watermark = tierRequiresWatermark(effectiveTier) || decision.watermark;
        const nextExpiresAt = body.expiresAt ?? null;
        await db.query(
          `UPDATE fs_grants SET actions = $3::text[], access_tier = $4, watermark = $5, expires_at = $6::timestamptz
           WHERE resource_id = $1 AND id = $2 AND revoked_at IS NULL`,
          [id, grantId, actions, effectiveTier, watermark, nextExpiresAt]
        );
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1::uuid, $2, 'files.node.share.update', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            session.user.id,
            session.user.login,
            id,
            request.id,
            JSON.stringify({ grantId, sourceType: existing.source_type, accessTier: effectiveTier, watermark, actions, expiresAt: nextExpiresAt }),
          ]
        );
        return true;
      });
      if (!updated) return;
      return reply.code(200).send({ ok: true });
    }
  );
}
