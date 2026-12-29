import type { AiInternalClient } from '@swhi/service-kit';
import { parseUserAvatarSpec, type UserAvatarSpec } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import {
  enqueueMemberGrantSync,
  syncOrFlushMemberGrantsPostCommit,
} from '../events/grant-sync-outbox.js';
import { insertOutboxStreamEvent } from '../events/outbox.js';
import {
  deriveAgentUserId,
  listAvailableMessageAgents,
} from './agent-catalog-resolver.js';
import {
  resolveCurrentMaxSeq,
  resolveNextJoinVisibleSeq,
} from './message-grants.js';

export function registerMemberRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus,
  aiClient?: AiInternalClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/conversations/:id/members',
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
      if (!session) return;

      const check = await pool.query(
        `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (check.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }

      const { rows } = await pool.query<{
        user_id: string;
        role: 'owner' | 'member';
        member_kind?: 'user' | 'agent';
        last_read_seq: string | number;
        joined_at: Date;
      }>(
        `SELECT user_id, role, member_kind, last_read_seq, joined_at
         FROM msg_conversation_members
         WHERE conversation_id = $1
         ORDER BY joined_at ASC`,
        [request.params.id]
      );

      const userMeta = new Map<
        string,
        {
          displayName: string;
          subtitle?: string;
          departmentName?: string | null;
          departmentPath?: string | null;
          username?: string | null;
          avatar?: UserAvatarSpec | null;
        }
      >();
      const humanRows = rows.filter((r) => (r.member_kind ?? 'user') !== 'agent');
      const hasAgentRows = rows.some((r) => r.member_kind === 'agent');
      const agentMetaByUserId = new Map<string, { displayName: string; subtitle?: string }>();
      if (hasAgentRows) {
        const liveAgents = await listAvailableMessageAgents({ config, aiClient });
        for (const agent of liveAgents) {
          agentMetaByUserId.set(deriveAgentUserId(agent.slug), {
            displayName: agent.name,
            subtitle: agent.description,
          });
        }
      }

      if (humanRows.length > 0 && platformClient.resolveCollaborationResources) {
        try {
          const resolved = await platformClient.resolveCollaborationResources(
            { userId: session.userId, login: session.login, roles: session.roles },
            humanRows.map((r) => ({
              v: 1 as const,
              type: 'user' as const,
              id: r.user_id,
              provider: 'system.platform',
            }))
          );
          for (const item of resolved) {
            if (item.status === 'available' && item.title) {
              const avatar = parseUserAvatarSpec(item.metadata?.avatar);
              const departmentName =
                typeof item.metadata?.departmentName === 'string' ? item.metadata.departmentName : null;
              const departmentPath =
                typeof item.metadata?.departmentPath === 'string' ? item.metadata.departmentPath : null;
              const username =
                typeof item.metadata?.username === 'string' ? item.metadata.username : null;
              userMeta.set(item.ref.id, {
                displayName: item.title,
                subtitle: item.subtitle,
                departmentName,
                departmentPath,
                username,
                ...(avatar ? { avatar } : {}),
              });
            }
          }
        } catch {
          // Graceful fallback to short user ID if platform resolution is temporarily unavailable
        }
      }

      return reply.code(200).send({
        items: rows.map((r) => {
          const meta = userMeta.get(r.user_id);
          const agentMeta = r.member_kind === 'agent' ? agentMetaByUserId.get(r.user_id) : undefined;
          return {
            userId: r.user_id,
            displayName:
              meta?.displayName ??
              agentMeta?.displayName ??
              (r.user_id === session.userId
                ? session.displayName
                : r.member_kind === 'agent'
                  ? '智能体'
                  : `成员 ${r.user_id.slice(0, 6)}`),
            subtitle: meta?.subtitle ?? agentMeta?.subtitle,
            ...(meta?.departmentName !== undefined ? { departmentName: meta.departmentName } : {}),
            ...(meta?.departmentPath !== undefined ? { departmentPath: meta.departmentPath } : {}),
            ...(meta?.username !== undefined ? { username: meta.username } : {}),
            ...(meta?.avatar ? { avatar: meta.avatar } : {}),
            role: r.role,
            memberKind: r.member_kind ?? 'user',
            lastReadSeq: Number(r.last_read_seq),
            joinedAt: r.joined_at instanceof Date ? r.joined_at.toISOString() : new Date(r.joined_at).toISOString(),
          };
        }),
      });
    }
  );

  typedApp.post(
    '/api/v1/conversations/:id/transfer-owner',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ targetUserId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const actorRes = await pool.query<{ role: string }>(
        `SELECT role FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (actorRes.rows[0]?.role !== 'owner') {
        return sendError(reply, 403, 'FORBIDDEN', 'Only conversation owner can transfer ownership', request.id);
      }

      const targetRes = await pool.query(
        `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, request.body.targetUserId]
      );
      if (targetRes.rows.length === 0) {
        return sendError(reply, 404, 'MEMBER_NOT_FOUND', 'Target user is not a member of this conversation', request.id);
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE msg_conversation_members SET role = 'member' WHERE conversation_id = $1 AND user_id = $2`,
          [request.params.id, session.userId]
        );
        await client.query(
          `UPDATE msg_conversation_members SET role = 'owner' WHERE conversation_id = $1 AND user_id = $2`,
          [request.params.id, request.body.targetUserId]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }

      return reply.code(200).send({ ok: true, ownerUserId: request.body.targetUserId });
    }
  );

  typedApp.post(
    '/api/v1/conversations/:id/members',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ userIds: z.array(z.string().uuid()).min(1).max(100) }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const convRes = await pool.query<{ kind: string; role: string }>(
        `SELECT c.kind, cm.role
         FROM msg_conversations c
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id
         WHERE c.id = $1 AND cm.user_id = $2`,
        [request.params.id, session.userId]
      );
      const conv = convRes.rows[0];
      if (!conv) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      if (conv.kind === 'direct') {
        return sendError(reply, 400, 'DIRECT_CHAT_IMMUTABLE', 'Cannot invite members into a direct chat', request.id);
      }

      const joinVisibleSeq = await resolveNextJoinVisibleSeq(pool, request.params.id);
      const added: string[] = [];
      const pendingEvents: Array<{
        streamEvent: { type: 'member.added'; conversationId: string; userId: string };
        outboxSeq?: number;
      }> = [];
      let enqueuedInTx = false;

      const addClient = await pool.connect();
      try {
        await addClient.query('BEGIN');
        for (const uid of new Set(request.body.userIds)) {
          const ins = await addClient.query(
            `INSERT INTO msg_conversation_members (conversation_id, user_id, role, last_read_seq, visible_from_seq)
             VALUES ($1, $2, 'member', GREATEST($3 - 1, 0), $3)
             ON CONFLICT (conversation_id, user_id) DO NOTHING
             RETURNING user_id`,
            [request.params.id, uid, joinVisibleSeq]
          );
          if (ins.rows.length > 0) {
            added.push(uid);
            const streamEvent = {
              type: 'member.added' as const,
              conversationId: request.params.id,
              userId: uid,
            };
            const outboxSeq = await insertOutboxStreamEvent(addClient, {
              eventType: 'member.added',
              conversationId: request.params.id,
              actorId: session.userId,
              resource: { v: 1, type: 'conversation', id: request.params.id, provider: 'system.message' },
              payload: { userId: uid },
              streamEvent,
            });
            pendingEvents.push({ streamEvent, outboxSeq });
          }
        }
        if (added.length > 0) {
          enqueuedInTx = await enqueueMemberGrantSync(
            addClient,
            request.params.id,
            added.map((userId) => ({ userId, visibleFromSeq: joinVisibleSeq, active: true }))
          );
        }
        await addClient.query('COMMIT');
      } catch (err) {
        await addClient.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        addClient.release();
      }

      for (const item of pendingEvents) {
        eventBus.publish(item.streamEvent, item.outboxSeq);
      }
      if (added.length > 0) {
        await syncOrFlushMemberGrantsPostCommit({
          pool,
          config,
          enqueuedInTx,
          conversationId: request.params.id,
          records: added.map((userId) => ({ userId, visibleFromSeq: joinVisibleSeq, active: true })),
          onWarn: (err) => request.log.warn({ err }, 'member add grant sync deferred to retry worker'),
        });
      }
      return reply.code(200).send({ addedUserIds: added, visibleFromSeq: joinVisibleSeq });
    }
  );

  typedApp.delete(
    '/api/v1/conversations/:id/members/:userId',
    {
      schema: {
        params: z.object({ id: z.string().uuid(), userId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const actorRes = await pool.query<{ role: string }>(
        `SELECT role FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      const actor = actorRes.rows[0];
      if (!actor) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }

      const isSelf = request.params.userId === session.userId;
      if (!isSelf && actor.role !== 'owner') {
        return sendError(reply, 403, 'FORBIDDEN', 'Only conversation owner can remove other members', request.id);
      }

      const streamEvent = {
        type: 'member.removed' as const,
        conversationId: request.params.id,
        userId: request.params.userId,
      };
      let leavingVisibleFromSeq = 0;
      let leaveMaxSeq = 0;
      let enqueuedInTx = false;
      let outboxSeq: number | undefined;

      const rmClient = await pool.connect();
      try {
        await rmClient.query('BEGIN');
        const targetRow = await rmClient.query<{ visible_from_seq?: string | number | null }>(
          `SELECT visible_from_seq
           FROM msg_conversation_members
           WHERE conversation_id = $1 AND user_id = $2
           FOR UPDATE`,
          [request.params.id, request.params.userId]
        );
        leavingVisibleFromSeq = Number(targetRow.rows[0]?.visible_from_seq ?? 0);
        leaveMaxSeq = await resolveCurrentMaxSeq(rmClient, request.params.id);

        await rmClient.query(
          `DELETE FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
          [request.params.id, request.params.userId]
        );

        // Atomically transfer ownership in the SAME transaction if owner left and another member remains
        if (isSelf && actor.role === 'owner') {
          await rmClient.query(
            `UPDATE msg_conversation_members
             SET role = 'owner'
             WHERE conversation_id = $1
               AND user_id = (
                 SELECT user_id FROM msg_conversation_members
                 WHERE conversation_id = $1
                 ORDER BY joined_at ASC LIMIT 1
               )`,
            [request.params.id]
          );
        }

        enqueuedInTx = await enqueueMemberGrantSync(rmClient, request.params.id, [
          {
            userId: request.params.userId,
            visibleFromSeq: leavingVisibleFromSeq,
            visibleUntilSeq: leaveMaxSeq,
            active: false,
          },
        ]);

        outboxSeq = await insertOutboxStreamEvent(rmClient, {
          eventType: 'member.removed',
          conversationId: request.params.id,
          actorId: session.userId,
          resource: { v: 1, type: 'conversation', id: request.params.id, provider: 'system.message' },
          payload: { userId: request.params.userId },
          streamEvent,
        });
        await rmClient.query('COMMIT');
      } catch (err) {
        await rmClient.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        rmClient.release();
      }

      await syncOrFlushMemberGrantsPostCommit({
        pool,
        config,
        enqueuedInTx,
        conversationId: request.params.id,
        records: [
          {
            userId: request.params.userId,
            visibleFromSeq: leavingVisibleFromSeq,
            visibleUntilSeq: leaveMaxSeq,
            active: false,
          },
        ],
        onWarn: (err) => request.log.warn({ err }, 'member removal grant sync deferred to retry worker'),
      });

      eventBus.publish(streamEvent, outboxSeq);
      return reply.code(200).send({ ok: true });
    }
  );
}
