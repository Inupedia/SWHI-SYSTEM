import type { FileAclAction, FileAclPrincipalType } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import type { FileEventBus } from '../events/node-events.js';
import { enqueueOutboxEvent, PostgresOutboxEventBus, type OutboxRecordRow } from '../events/outbox.js';
import { ApiErrorEnvelopeSchema, NodeIdParamsSchema } from '../schemas.js';
import {
  GetNodeAclResponseSchema,
  PutNodeAclBodySchema,
} from '../schemas-permissions.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';
import { registerAccessPolicyRoutes } from './access-policy.js';

interface AclRow {
  id: string;
  node_id: string;
  principal_type: FileAclPrincipalType;
  principal_id: string;
  effect: 'allow' | 'deny';
  actions: FileAclAction[];
  inherit: boolean;
  created_by_user_id: string;
  created_at: Date;
  updated_at: Date;
}

function mapAclEntry(row: AclRow) {
  return {
    id: row.id,
    nodeId: row.node_id,
    principalType: row.principal_type,
    principalId: row.principal_id,
    effect: row.effect,
    actions: row.actions,
    inherit: row.inherit,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function registerAclRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  eventBus?: FileEventBus
): void {
  registerAccessPolicyRoutes(app, pool, config, platformClient);
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // GET /api/v1/nodes/:id/acl — View effective permissions and (for managers) explicit ACL rules
  typedApp.get(
    '/api/v1/nodes/:id/acl',
    {
      schema: {
        tags: ['ACL'],
        summary: 'Inspect effective directory/file permissions and explicit ACL entries on a node',
        operationId: 'getNodeAcl',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: GetNodeAclResponseSchema,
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
          access.reason === 'NOT_FOUND' ? 'Resource not found' : 'Access denied',
          request.id
        );
      }

      const effective = [...(access.effectiveActions ?? [])].sort();
      const canManage = access.effectiveActions?.has('manage') ?? false;
      const entries = canManage
        ? (
            await pool.query<AclRow>(
              `SELECT * FROM fs_node_acls WHERE node_id = $1 ORDER BY principal_type, principal_id, effect`,
              [id]
            )
          ).rows.map(mapAclEntry)
        : [];

      return reply.code(200).send({
        nodeId: id,
        aclInherit: access.node.acl_inherit ?? true,
        effectiveActions: effective,
        entries,
        policy: {
          sensitivityLevel: access.node.sensitivity_level ?? 'internal',
          noExternalShare: Boolean(access.node.no_external_share),
          maxAccessTier: access.node.max_access_tier ?? 'full',
        },
      });
    }
  );

  // PUT /api/v1/nodes/:id/acl — Update inheritance flag and explicit ACL rules on a folder/file
  typedApp.put(
    '/api/v1/nodes/:id/acl',
    {
      schema: {
        tags: ['ACL'],
        summary: 'Configure directory/node ACL rules and permission inheritance (requires manage permission)',
        operationId: 'replaceNodeAcl',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: PutNodeAclBodySchema,
        response: {
          200: GetNodeAclResponseSchema,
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

      const outboxRows: Array<OutboxRecordRow | null> = [];
      const updated = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const access = await checkNodeAccess(db, session.user, id, 'manage');
        if (!access.allowed || !access.node) {
          sendError(
            reply,
            access.reason === 'NOT_FOUND' ? 404 : 403,
            access.reason ?? 'FORBIDDEN',
            access.reason === 'READ_ONLY_MOUNT'
              ? 'Cannot modify ACL on a read-only mount'
              : 'Manage permission required to update node ACL',
            request.id
          );
          return null;
        }

        const node = access.node;
        const nextInherit = body.aclInherit ?? node.acl_inherit ?? true;
        if (body.aclInherit !== undefined) {
          await db.query('UPDATE fs_nodes SET acl_inherit = $2, updated_at = now() WHERE id = $1', [
            id,
            nextInherit,
          ]);
        }

        await db.query('DELETE FROM fs_node_acls WHERE node_id = $1', [id]);

        const deduped = new Map<string, (typeof body.entries)[number]>();
        for (const entry of body.entries) {
          const key = `${entry.principalType}:${entry.principalId}:${entry.effect}`;
          deduped.set(key, {
            ...entry,
            actions: [...new Set(entry.actions)],
          });
        }

        const insertedRows: AclRow[] = [];
        for (const entry of deduped.values()) {
          const {
            rows: [row],
          } = await db.query<AclRow>(
            `INSERT INTO fs_node_acls
               (node_id, principal_type, principal_id, effect, actions, inherit, created_by_user_id)
             VALUES ($1, $2, $3, $4, $5::text[], $6, $7)
             RETURNING *`,
            [
              id,
              entry.principalType,
              entry.principalId,
              entry.effect,
              entry.actions,
              entry.inherit,
              session.user.id,
            ]
          );
          if (row) insertedRows.push(row);
        }

        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.node.acl.update', $3, $4, 'success', $5, $6::jsonb)`,
          [
            session.user.id,
            session.user.login,
            node.kind,
            id,
            request.id,
            JSON.stringify({ aclInherit: nextInherit, entryCount: insertedRows.length }),
          ]
        );

        outboxRows.push(
          await enqueueOutboxEvent(db, {
            eventType: 'acl.updated',
            locationId: node.location_id,
            parentId: node.parent_id,
            nodeId: node.id,
            action: 'acl.updated',
            actorUserId: session.user.id,
            visibility: {
              locationCategory: node.location_category,
              ownerUserId: node.owner_user_id ?? null,
              ownerLogin: node.owner_login,
            },
            payload: { aclInherit: nextInherit, entryCount: insertedRows.length },
          })
        );

        const refreshed = await checkNodeAccess(db, session.user, id, 'read');
        return {
          nodeId: id,
          aclInherit: nextInherit,
          effectiveActions: [...(refreshed.effectiveActions ?? [])].sort(),
          entries: insertedRows.map(mapAclEntry),
          policy: {
            sensitivityLevel: node.sensitivity_level ?? 'internal',
            noExternalShare: Boolean(node.no_external_share),
            maxAccessTier: node.max_access_tier ?? 'full',
          },
        };
      });

      if (!updated) return;
      if (eventBus instanceof PostgresOutboxEventBus && outboxRows.length > 0) {
        eventBus.dispatchCommittedRows(outboxRows);
      }
      return reply.code(200).send(updated);
    }
  );
}
