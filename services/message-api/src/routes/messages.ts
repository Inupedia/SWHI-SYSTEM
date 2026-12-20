import {
  CreateConversationInputSchema,
  SendMessageInputSchema,
  type BusinessResourceRef,
  type ConversationSummary,
  type FileRef,
  type MessageItem,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';

interface ConversationRow {
  id: string;
  kind: ConversationSummary['kind'];
  title: string;
  project_id: string | null;
  member_count?: string | number;
  unread_count?: string | number;
  last_message_preview?: string | null;
  last_message_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface MessageRow {
  id: string;
  seq: string | number;
  conversation_id: string;
  sender_user_id: string;
  sender_display_name: string;
  body: string;
  mentions: BusinessResourceRef[] | null;
  attachments: FileRef[] | null;
  linked_task_id: string | null;
  client_message_id: string | null;
  created_at: Date;
}

function toIso(d: Date | string): string {
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function mapConversationRow(row: ConversationRow): ConversationSummary {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    projectId: row.project_id,
    memberCount: Number(row.member_count ?? 1),
    unreadCount: Number(row.unread_count ?? 0),
    lastMessagePreview: row.last_message_preview ?? null,
    lastMessageAt: row.last_message_at ? toIso(row.last_message_at) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapMessageRow(row: MessageRow): MessageItem {
  return {
    id: row.id,
    seq: Number(row.seq),
    conversationId: row.conversation_id,
    senderUserId: row.sender_user_id,
    senderDisplayName: row.sender_display_name,
    body: row.body,
    mentions: Array.isArray(row.mentions) ? row.mentions : [],
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    linkedTaskId: row.linked_task_id,
    clientMessageId: row.client_message_id,
    createdAt: toIso(row.created_at),
  };
}

export function registerMessageRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  eventBus: MessageEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get('/api/v1/conversations', async (request, reply) => {
    const session = await requireMessageSession(request, reply, pool, config, false);
    if (!session) return;

    const { rows } = await pool.query<ConversationRow>(
      `SELECT c.id, c.kind, c.title, c.project_id, c.created_at, c.updated_at,
              (SELECT count(*) FROM msg_conversation_members cm2 WHERE cm2.conversation_id = c.id) AS member_count,
              (SELECT count(*) FROM msg_messages mm WHERE mm.conversation_id = c.id AND mm.seq > cm.last_read_seq) AS unread_count,
              (SELECT left(mm.body, 120) FROM msg_messages mm WHERE mm.conversation_id = c.id ORDER BY mm.seq DESC LIMIT 1) AS last_message_preview,
              (SELECT mm.created_at FROM msg_messages mm WHERE mm.conversation_id = c.id ORDER BY mm.seq DESC LIMIT 1) AS last_message_at
       FROM msg_conversations c
       INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $1
       ORDER BY c.updated_at DESC
       LIMIT 100`,
      [session.userId]
    );
    return reply.code(200).send({ items: rows.map(mapConversationRow) });
  });

  typedApp.post(
    '/api/v1/conversations',
    { schema: { body: CreateConversationInputSchema } },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true);
      if (!session) return;

      const body = request.body;
      const { rows } = await pool.query<ConversationRow>(
        `INSERT INTO msg_conversations (kind, title, project_id, created_by_user_id)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [body.kind, body.title, body.projectId ?? null, session.userId]
      );
      const conv = rows[0]!;
      const memberIds = Array.from(new Set([session.userId, ...body.memberUserIds]));
      for (const uid of memberIds) {
        await pool.query(
          `INSERT INTO msg_conversation_members (conversation_id, user_id, role)
           VALUES ($1, $2, $3)
           ON CONFLICT (conversation_id, user_id) DO NOTHING`,
          [conv.id, uid, uid === session.userId ? 'owner' : 'member']
        );
      }

      return reply.code(201).send({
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
          afterSeq: z.coerce.number().int().nonnegative().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false);
      if (!session) return;

      const memberCheck = await pool.query(
        `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (memberCheck.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }

      const { afterSeq, limit } = request.query;
      const { rows } = await pool.query<MessageRow>(
        afterSeq !== undefined
          ? `SELECT * FROM msg_messages WHERE conversation_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3`
          : `SELECT * FROM msg_messages WHERE conversation_id = $1 ORDER BY seq ASC LIMIT $2`,
        afterSeq !== undefined ? [request.params.id, afterSeq, limit] : [request.params.id, limit]
      );
      return reply.code(200).send({ items: rows.map(mapMessageRow) });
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
      const session = await requireMessageSession(request, reply, pool, config, true);
      if (!session) return;

      const convRes = await pool.query<{ project_id: string | null }>(
        `SELECT c.project_id
         FROM msg_conversations c
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id
         WHERE c.id = $1 AND cm.user_id = $2`,
        [request.params.id, session.userId]
      );
      if (convRes.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      const projectId = convRes.rows[0]!.project_id;
      const body = request.body;

      if (body.clientMessageId) {
        const dup = await pool.query<MessageRow>(
          `SELECT * FROM msg_messages
           WHERE conversation_id = $1 AND sender_user_id = $2 AND client_message_id = $3`,
          [request.params.id, session.userId, body.clientMessageId]
        );
        if (dup.rows[0]) {
          return reply.code(200).send({ item: mapMessageRow(dup.rows[0]) });
        }
      }

      const { rows } = await pool.query<MessageRow>(
        `INSERT INTO msg_messages
           (conversation_id, sender_user_id, sender_display_name, body, mentions, attachments, client_message_id)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
         RETURNING *`,
        [
          request.params.id,
          session.userId,
          session.displayName,
          body.body,
          JSON.stringify(body.mentions),
          JSON.stringify(body.attachments),
          body.clientMessageId ?? null,
        ]
      );
      const message = mapMessageRow(rows[0]!);

      for (const mention of body.mentions) {
        await pool.query(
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

      await pool.query(`UPDATE msg_conversations SET updated_at = now() WHERE id = $1`, [request.params.id]);
      await pool.query(
        `UPDATE msg_conversation_members SET last_read_seq = GREATEST(last_read_seq, $3)
         WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId, message.seq]
      );

      await pool.query(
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
            label: message.body.slice(0, 80),
          }),
          JSON.stringify({
            conversationId: request.params.id,
            mentionsCount: body.mentions.length,
            attachmentsCount: body.attachments.length,
          }),
        ]
      );

      eventBus.publish({
        type: 'message.created',
        conversationId: request.params.id,
        message,
      });

      return reply.code(201).send({ item: message });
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
      const session = await requireMessageSession(request, reply, pool, config, true);
      if (!session) return;

      await pool.query(
        `UPDATE msg_conversation_members
         SET last_read_seq = GREATEST(last_read_seq, $3)
         WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId, request.body.lastReadSeq]
      );
      return reply.code(200).send({ ok: true });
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
      const session = await requireMessageSession(request, reply, pool, config, true);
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

  typedApp.get('/api/v1/stream', async (request, reply) => {
    const session = await requireMessageSession(request, reply, pool, config, false);
    if (!session) return;

    const { rows } = await pool.query<{ conversation_id: string }>(
      `SELECT conversation_id FROM msg_conversation_members WHERE user_id = $1`,
      [session.userId]
    );
    const allowedConversations = new Set(rows.map((r) => r.conversation_id));

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ userId: session.userId })}\n\n`);

    const unsubscribe = eventBus.subscribe((event) => {
      if (!allowedConversations.has(event.conversationId)) return;
      reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    });

    const keepalive = setInterval(() => {
      reply.raw.write(': keepalive\n\n');
    }, 25_000).unref();

    request.raw.on('close', () => {
      clearInterval(keepalive);
      unsubscribe();
    });
  });
}
