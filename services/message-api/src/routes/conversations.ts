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
import type { MessageEventBus } from '../events/bus.js';
import { syncConversationMembersToFileApi } from './message-grants.js';
import {
  buildDirectPairKey,
  mapConversationRow,
  runInTransaction,
  type ConversationRow,
} from './message-helpers.js';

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
                ELSE COALESCE(
                  (SELECT CASE
                     WHEN mm.recalled_at IS NOT NULL THEN '此消息已撤回'
                     ELSE COALESCE(NULLIF(left(mm.body, 120), ''), '[文件]')
                   END
                   FROM msg_messages mm
                   WHERE mm.conversation_id = c.id AND mm.seq >= COALESCE(cm.visible_from_seq, 0)
                   ORDER BY mm.seq DESC LIMIT 1),
                  c.last_message_preview
                )
              END AS last_message_preview,
              CASE
                WHEN COALESCE(c.last_message_seq, 0) < COALESCE(cm.visible_from_seq, 0) THEN NULL
                ELSE COALESCE(
                  (SELECT mm.created_at FROM msg_messages mm WHERE mm.conversation_id = c.id AND mm.seq >= COALESCE(cm.visible_from_seq, 0) ORDER BY mm.seq DESC LIMIT 1),
                  c.last_message_at
                )
              END AS last_message_at,
              (SELECT count(*) FROM msg_conversation_members cm2 WHERE cm2.conversation_id = c.id) AS member_count,
              (SELECT count(*) FROM msg_messages mm WHERE mm.conversation_id = c.id AND mm.recalled_at IS NULL AND mm.seq > cm.last_read_seq AND mm.seq >= COALESCE(cm.visible_from_seq, 0)) AS unread_count,
              EXISTS (
                SELECT 1 FROM msg_message_mentions mmn
                INNER JOIN msg_messages mm ON mm.id = mmn.message_id
                WHERE mmn.conversation_id = c.id
                  AND mmn.resource_type = 'user'
                  AND (mmn.resource_id = $1::text OR (mmn.resource_id = 'all' AND mm.sender_user_id <> $1))
                  AND mm.recalled_at IS NULL
                  AND mm.seq > cm.last_read_seq
                  AND mm.seq >= COALESCE(cm.visible_from_seq, 0)
              ) AS has_unread_mention_me
       FROM msg_conversations c
       INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $1
       ORDER BY cm.pinned_at DESC NULLS LAST, c.updated_at DESC
       LIMIT 100`,
      [session.userId]
    );

    const peerIds = Array.from(
      new Set(rows.filter((r) => r.kind === 'direct' && r.peer_user_id).map((r) => r.peer_user_id!))
    );
    const peerMeta = new Map<string, { title: string; avatar?: UserAvatarSpec | null }>();
    if (peerIds.length > 0 && platformClient.resolveCollaborationResources) {
      try {
        const resolved = await platformClient.resolveCollaborationResources(
          { userId: session.userId, login: session.login, roles: session.roles },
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
    }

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
      const { conv, created } = await runInTransaction(pool, async (db) => {
        if (directPairKey) {
          const existing = await db.query<ConversationRow>(
            `SELECT * FROM msg_conversations WHERE direct_pair_key = $1`,
            [directPairKey]
          );
          if (existing.rows[0]) {
            return { conv: existing.rows[0], created: false };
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
        return { conv: inserted, created: true };
      });

      if (created) {
        await syncConversationMembersToFileApi(
          config,
          conv.id,
          memberIds.map((userId) => ({ userId, visibleFromSeq: 0, active: true }))
        );
        for (const uid of peers) {
          eventBus.publish({ type: 'member.added', conversationId: conv.id, userId: uid });
        }
      }

      return reply.code(created ? 201 : 200).send({
        item: mapConversationRow({ ...conv, member_count: memberIds.length, unread_count: 0 }),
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

      const updated = await pool.query(
        `UPDATE msg_conversation_members
         SET last_read_seq = GREATEST(last_read_seq, $3)
         WHERE conversation_id = $1 AND user_id = $2
         RETURNING last_read_seq`,
        [request.params.id, session.userId, request.body.lastReadSeq]
      );
      if (updated.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      return reply.code(200).send({ ok: true, lastReadSeq: Number(updated.rows[0]!.last_read_seq) });
    }
  );
}
