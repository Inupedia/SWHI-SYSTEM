import {
  CreateConversationInputSchema,
  parseUserAvatarSpec,
  type UserAvatarSpec,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus, MessageStreamEnvelope } from '../events/bus.js';
import { insertOutboxStreamEvent, markMemberReadAndSyncCounters } from '../events/outbox.js';
import {
  enqueueMemberGrantSync,
  syncOrFlushMemberGrantsPostCommit,
} from '../events/grant-sync-outbox.js';
import {
  buildDirectPairKey,
  mapConversationRow,
  runInTransaction,
  type ConversationRow,
} from './message-helpers.js';

async function resolveDirectPeerMeta(
  platformClient: PlatformAuthClient,
  actor: { userId: string; login: string; roles: string[] },
  peerIds: readonly string[]
): Promise<Map<string, { title: string; avatar?: UserAvatarSpec | null }>> {
  const peerMeta = new Map<string, { title: string; avatar?: UserAvatarSpec | null }>();
  if (peerIds.length === 0 || !platformClient.resolveCollaborationResources) {
    return peerMeta;
  }
  try {
    const resolved = await platformClient.resolveCollaborationResources(
      actor,
      peerIds.map((id) => ({ v: 1 as const, type: 'user', id, provider: 'system.platform' }))
    );
    for (const item of resolved) {
      if (item.status === 'available' && item.title) {
        const avatar = parseUserAvatarSpec(item.metadata?.avatar);
        peerMeta.set(item.ref.id, {
          title: item.title,
          ...(avatar ? { avatar } : {}),
        });
      }
    }
  } catch {
    // Fallback to stored title if platform resolver temporarily unavailable
  }
  return peerMeta;
}

export function registerConversationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/api/v1/conversations', async (request, reply) => {
    const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
    if (!session) return;

    const { rows } = await pool.query<ConversationRow>(
      `SELECT c.id, c.kind, c.title, c.project_id, c.announcement, c.announcement_updated_at,
              c.created_at, c.updated_at,
              cm.notify_level, cm.pinned_at, cm.archived_at,
              CASE WHEN c.kind = 'direct' THEN (
                SELECT cm3.user_id FROM msg_conversation_members cm3
                WHERE cm3.conversation_id = c.id AND cm3.user_id <> $1
                LIMIT 1
              ) ELSE NULL END AS peer_user_id,
              CASE
                WHEN COALESCE(c.last_message_seq, 0) < COALESCE(cm.visible_from_seq, 0) THEN NULL
                ELSE c.last_message_preview
              END AS last_message_preview,
              CASE
                WHEN COALESCE(c.last_message_seq, 0) < COALESCE(cm.visible_from_seq, 0) THEN NULL
                ELSE c.last_message_at
              END AS last_message_at,
              (SELECT count(*) FROM msg_conversation_members cm2 WHERE cm2.conversation_id = c.id) AS member_count,
              COALESCE(cm.unread_count, 0) AS unread_count,
              (COALESCE(cm.unread_mention_count, 0) > 0) AS has_unread_mention_me
       FROM msg_conversations c
       INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $1
       ORDER BY cm.pinned_at DESC NULLS LAST, c.updated_at DESC
       LIMIT 100`,
      [session.userId]
    );

    const peerIds = Array.from(
      new Set(rows.filter((r) => r.kind === 'direct' && r.peer_user_id).map((r) => r.peer_user_id!))
    );
    const peerMeta = await resolveDirectPeerMeta(
      platformClient,
      { userId: session.userId, login: session.login, roles: session.roles },
      peerIds
    );

    return reply.code(200).send({
      items: rows.map((r) => {
        const peer = r.peer_user_id ? peerMeta.get(r.peer_user_id) : undefined;
        return mapConversationRow(r, peer?.title, peer?.avatar);
      }),
    });
  });

  typedApp.post(
    '/api/v1/conversations',
    { schema: { body: CreateConversationInputSchema } },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const body = request.body;
      const peers = Array.from(new Set(body.memberUserIds)).filter((id) => id !== session.userId);
      let directPairKey: string | null = null;

      if (body.kind === 'direct') {
        if (peers.length !== 1) {
          return sendError(
            reply,
            400,
            'INVALID_DIRECT_CHAT',
            'Direct chat requires exactly one peer user other than yourself',
            request.id
          );
        }
        directPairKey = buildDirectPairKey(session.userId, peers[0]!);
      }

      const memberIds = [session.userId, ...peers];
      const { conv, created, memberEvents, enqueuedInTx } = await runInTransaction(pool, async (db) => {
        if (directPairKey) {
          const existing = await db.query<ConversationRow>(
            `SELECT * FROM msg_conversations WHERE direct_pair_key = $1`,
            [directPairKey]
          );
          if (existing.rows[0]) {
            return {
              conv: existing.rows[0],
              created: false,
              memberEvents: [] as MessageStreamEnvelope[],
              enqueuedInTx: false,
            };
          }
        }

        const { rows } = await db.query<ConversationRow>(
          `INSERT INTO msg_conversations (kind, title, project_id, created_by_user_id, direct_pair_key)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (direct_pair_key) WHERE direct_pair_key IS NOT NULL
           DO UPDATE SET updated_at = msg_conversations.updated_at
           RETURNING *`,
          [body.kind, body.title, body.projectId ?? null, session.userId, directPairKey]
        );
        const inserted = rows[0]!;
        for (const uid of memberIds) {
          await db.query(
            `INSERT INTO msg_conversation_members (conversation_id, user_id, role, visible_from_seq)
             VALUES ($1, $2, $3, 0)
             ON CONFLICT (conversation_id, user_id) DO NOTHING`,
            [inserted.id, uid, uid === session.userId ? 'owner' : 'member']
          );
        }

        const envelopes: MessageStreamEnvelope[] = [];
        for (const uid of memberIds) {
          const ev = { type: 'member.added' as const, conversationId: inserted.id, userId: uid };
          const seq = await insertOutboxStreamEvent(db, {
            eventType: 'member.added',
            conversationId: inserted.id,
            actorId: session.userId,
            projectId: inserted.project_id,
            resource: { v: 1, type: 'conversation', id: inserted.id, provider: 'system.message' },
            payload: { userId: uid },
            streamEvent: ev,
          });
          envelopes.push({ event: ev, outboxSeq: seq });
        }

        const enqueuedInTx = await enqueueMemberGrantSync(
          db,
          inserted.id,
          memberIds.map((userId) => ({ userId, visibleFromSeq: 0, active: true }))
        );

        return { conv: inserted, created: true, memberEvents: envelopes, enqueuedInTx };
      });

      if (created) {
        await syncOrFlushMemberGrantsPostCommit({
          pool,
          config,
          enqueuedInTx,
          conversationId: conv.id,
          records: memberIds.map((userId) => ({ userId, visibleFromSeq: 0, active: true })),
          onWarn: (err) => request.log.warn({ err }, 'conversation create grant sync deferred to retry worker'),
        });
        for (const env of memberEvents) {
          eventBus.publish(env.event, env.outboxSeq);
        }
      }

      const directPeerId = body.kind === 'direct' ? peers[0] ?? null : null;
      const peerMeta = directPeerId
        ? await resolveDirectPeerMeta(
            platformClient,
            { userId: session.userId, login: session.login, roles: session.roles },
            [directPeerId]
          )
        : undefined;
      const peer = directPeerId ? peerMeta?.get(directPeerId) : undefined;

      return reply.code(created ? 201 : 200).send({
        item: mapConversationRow(
          {
            ...conv,
            ...(directPeerId ? { peer_user_id: directPeerId } : {}),
            member_count: memberIds.length,
            unread_count: 0,
          },
          peer?.title,
          peer?.avatar
        ),
      });
    }
  );

  typedApp.post(
    '/api/v1/conversations/:id/read',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ lastReadSeq: z.number().int().nonnegative() }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const result = await markMemberReadAndSyncCounters(pool, {
        conversationId: request.params.id,
        userId: session.userId,
        targetSeq: request.body.lastReadSeq,
      });
      if (!result.found) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      if (result.advanced) {
        eventBus.publishEphemeral({
          type: 'conversation.read',
          conversationId: request.params.id,
          userId: session.userId,
          lastReadSeq: result.lastReadSeq,
        });
      }
      return reply.code(200).send({ ok: true, lastReadSeq: result.lastReadSeq });
    }
  );

  typedApp.post(
    '/api/v1/conversations/:id/typing',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ isTyping: z.boolean() }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const check = await pool.query(
        `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (check.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }

      eventBus.publishEphemeral({
        type: 'typing.updated',
        conversationId: request.params.id,
        userId: session.userId,
        displayName: session.displayName,
        isTyping: request.body.isTyping,
      });
      return reply.code(200).send({ ok: true });
    }
  );
}
