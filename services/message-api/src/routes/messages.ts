import {
  CreateConversationInputSchema,
  parseUserAvatarSpec,
  SendMessageInputSchema,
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
import {
  buildDirectPairKey,
  loadReactionsByMessageIds,
  mapConversationRow,
  mapMessageRow,
  runInTransaction,
  type ConversationRow,
  type MessageRow,
} from './message-helpers.js';

export function registerMessageRoutes(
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
      `SELECT c.id, c.kind, c.title, c.project_id, c.created_at, c.updated_at,
              CASE WHEN c.kind = 'direct' THEN (
                SELECT cm3.user_id FROM msg_conversation_members cm3
                WHERE cm3.conversation_id = c.id AND cm3.user_id <> $1
                LIMIT 1
              ) ELSE NULL END AS peer_user_id,
              COALESCE(c.last_message_preview, (SELECT left(mm.body, 120) FROM msg_messages mm WHERE mm.conversation_id = c.id ORDER BY mm.seq DESC LIMIT 1)) AS last_message_preview,
              COALESCE(c.last_message_at, (SELECT mm.created_at FROM msg_messages mm WHERE mm.conversation_id = c.id ORDER BY mm.seq DESC LIMIT 1)) AS last_message_at,
              (SELECT count(*) FROM msg_conversation_members cm2 WHERE cm2.conversation_id = c.id) AS member_count,
              (SELECT count(*) FROM msg_messages mm WHERE mm.conversation_id = c.id AND mm.seq > cm.last_read_seq) AS unread_count,
              EXISTS (
                SELECT 1 FROM msg_message_mentions mmn
                INNER JOIN msg_messages mm ON mm.id = mmn.message_id
                WHERE mmn.conversation_id = c.id
                  AND mmn.resource_type = 'user'
                  AND mmn.resource_id = $1::text
                  AND mm.seq > cm.last_read_seq
              ) AS has_unread_mention_me
       FROM msg_conversations c
       INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $1
       ORDER BY c.updated_at DESC
       LIMIT 100`,
      [session.userId]
    );

    // Dynamically resolve the OTHER participant's display name for direct chats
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
            `INSERT INTO msg_conversation_members (conversation_id, user_id, role)
             VALUES ($1, $2, $3)
             ON CONFLICT (conversation_id, user_id) DO NOTHING`,
            [inserted.id, uid, uid === session.userId ? 'owner' : 'member']
          );
        }
        return { conv: inserted, created: true };
      });

      if (created) {
        for (const uid of peers) {
          eventBus.publish({ type: 'member.added', conversationId: conv.id, userId: uid });
        }
      }

      return reply.code(created ? 201 : 200).send({
        item: mapConversationRow({ ...conv, member_count: memberIds.length, unread_count: 0 }),
      });
    }
  );

  typedApp.get(
    '/api/v1/conversations/:id/messages',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        querystring: z.object({
          beforeSeq: z.coerce.number().int().positive().optional(),
          afterSeq: z.coerce.number().int().nonnegative().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
      if (!session) return;

      const { beforeSeq, afterSeq, limit } = request.query;
      if (beforeSeq !== undefined && afterSeq !== undefined) {
        return sendError(
          reply,
          400,
          'INVALID_CURSOR',
          'beforeSeq and afterSeq are mutually exclusive',
          request.id
        );
      }

      const memberCheck = await pool.query(
        `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (memberCheck.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }

      const fetchLimit = limit + 1;
      let rows: MessageRow[];
      let reversed = false;

      if (afterSeq !== undefined) {
        const res = await pool.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE conversation_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3`,
          [request.params.id, afterSeq, fetchLimit]
        );
        rows = res.rows;
      } else if (beforeSeq !== undefined) {
        const res = await pool.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE conversation_id = $1 AND seq < $2 ORDER BY seq DESC LIMIT $3`,
          [request.params.id, beforeSeq, fetchLimit]
        );
        rows = res.rows;
        reversed = true;
      } else {
        const res = await pool.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE conversation_id = $1 ORDER BY seq DESC LIMIT $2`,
          [request.params.id, fetchLimit]
        );
        rows = res.rows;
        reversed = true;
      }

      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      if (reversed) sliced.reverse();
      const reactionsMap = await loadReactionsByMessageIds(
        pool,
        sliced.map((r) => r.id)
      );
      return reply
        .code(200)
        .send({ items: sliced.map((r) => mapMessageRow(r, reactionsMap.get(r.id))), hasMore });
    }
  );

  typedApp.post(
    '/api/v1/conversations/:id/messages',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: SendMessageInputSchema,
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const body = request.body;
      const derivedSegments = Array.isArray(body.segments) && body.segments.length > 0 ? body.segments : null;
      const derivedBody = derivedSegments
        ? derivedSegments
            .map((seg) =>
              seg.kind === 'text'
                ? seg.text
                : seg.resource.type === 'user'
                  ? `@${seg.resource.label ?? seg.resource.id}`
                  : (seg.resource.label ?? seg.resource.id)
            )
            .join('')
            .trim()
        : body.body.trim();
      const effectiveBody = body.body.trim() || derivedBody;
      const mentionMap = new Map<string, (typeof body.mentions)[number]>();
      if (derivedSegments) {
        for (const seg of derivedSegments) {
          if (seg.kind === 'resource') {
            const r = seg.resource;
            mentionMap.set(`${r.provider}:${r.type}:${r.id}:${r.versionId ?? ''}`, r);
          }
        }
      }
      for (const m of body.mentions) {
        mentionMap.set(`${m.provider}:${m.type}:${m.id}:${m.versionId ?? ''}`, m);
      }
      const effectiveMentions = Array.from(mentionMap.values()).slice(0, 30);
      const previewText =
        effectiveBody.slice(0, 120) ||
        (body.attachments.length > 0 ? `[文件 × ${body.attachments.length}]` : '[资源引用]');

      const outcome = await runInTransaction(pool, async (db) => {
        const convRes = await db.query<{ project_id: string | null }>(
          `SELECT c.project_id
           FROM msg_conversations c
           INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id
           WHERE c.id = $1 AND cm.user_id = $2
           FOR UPDATE OF c`,
          [request.params.id, session.userId]
        );
        if (convRes.rows.length === 0) {
          return { status: 'forbidden' as const };
        }
        const projectId = convRes.rows[0]!.project_id;

        if (body.clientMessageId) {
          const dup = await db.query<MessageRow>(
            `SELECT * FROM msg_messages
             WHERE conversation_id = $1 AND sender_user_id = $2 AND client_message_id = $3`,
            [request.params.id, session.userId, body.clientMessageId]
          );
          if (dup.rows[0]) {
            if (dup.rows[0].body !== effectiveBody) {
              return { status: 'conflict' as const };
            }
            return { status: 'duplicate' as const, message: mapMessageRow(dup.rows[0]) };
          }
        }

        const { rows } = await db.query<MessageRow>(
          `INSERT INTO msg_messages
             (conversation_id, sender_user_id, sender_display_name, body, segments, mentions, attachments, reply_to_message_id, client_message_id)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9)
           RETURNING *`,
          [
            request.params.id,
            session.userId,
            session.displayName,
            effectiveBody,
            derivedSegments ? JSON.stringify(derivedSegments) : null,
            JSON.stringify(effectiveMentions),
            JSON.stringify(body.attachments),
            body.replyToMessageId ?? null,
            body.clientMessageId ?? null,
          ]
        );
        const message = mapMessageRow(rows[0]!);

        for (const mention of effectiveMentions) {
          await db.query(
            `INSERT INTO msg_message_mentions
               (message_id, conversation_id, resource_provider, resource_type, resource_id, resource_version_id, resource_label)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
              message.id,
              request.params.id,
              mention.provider,
              mention.type,
              mention.id,
              mention.versionId ?? null,
              mention.label ?? null,
            ]
          );
        }

        await db.query(
          `UPDATE msg_conversations
           SET last_message_preview = $2,
               last_message_seq = GREATEST(last_message_seq, $3),
               last_message_at = now(),
               updated_at = now()
           WHERE id = $1`,
          [request.params.id, previewText, message.seq]
        );
        await db.query(
          `UPDATE msg_conversation_members SET last_read_seq = GREATEST(last_read_seq, $3)
           WHERE conversation_id = $1 AND user_id = $2`,
          [request.params.id, session.userId, message.seq]
        );

        await db.query(
          `INSERT INTO msg_event_outbox (event_type, conversation_id, actor_id, project_id, resource, payload)
           VALUES ('message.sent', $1, $2, $3, $4::jsonb, $5::jsonb)`,
          [
            request.params.id,
            session.userId,
            projectId,
            JSON.stringify({
              v: 1,
              type: 'message',
              id: message.id,
              provider: 'system.message',
              ...(projectId ? { projectId } : {}),
              label: previewText.slice(0, 80),
            }),
            JSON.stringify({
              conversationId: request.params.id,
              mentionsCount: effectiveMentions.length,
              attachmentsCount: body.attachments.length,
            }),
          ]
        );

        return { status: 'created' as const, message };
      });

      if (outcome.status === 'forbidden') {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      if (outcome.status === 'conflict') {
        return sendError(
          reply,
          409,
          'CLIENT_MESSAGE_CONFLICT',
          'clientMessageId was already used with different message content',
          request.id
        );
      }
      if (outcome.status === 'duplicate') {
        return reply.code(200).send({ item: outcome.message });
      }

      eventBus.publish({
        type: 'message.created',
        conversationId: request.params.id,
        message: outcome.message,
      });

      return reply.code(201).send({ item: outcome.message });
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

  typedApp.patch(
    '/api/v1/messages/:id/task-link',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ taskId: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const { rows } = await pool.query<MessageRow>(
        `UPDATE msg_messages m
         SET linked_task_id = $2
         FROM msg_conversation_members cm
         WHERE m.id = $1 AND cm.conversation_id = m.conversation_id AND cm.user_id = $3
         RETURNING m.*`,
        [request.params.id, request.body.taskId, session.userId]
      );
      if (rows.length === 0) {
        return sendError(reply, 404, 'NOT_FOUND', 'Message not found or access denied', request.id);
      }
      const message = mapMessageRow(rows[0]!);
      eventBus.publish({
        type: 'message.task_linked',
        conversationId: message.conversationId,
        messageId: message.id,
        linkedTaskId: request.body.taskId,
      });
      return reply.code(200).send({ item: message });
    }
  );
}
