import { Readable } from 'node:stream';
import type { FileAttachmentItem } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import { insertOutboxStreamEvent, syncUnreadCountersAfterRecall } from '../events/outbox.js';
import {
  loadReactionsByMessageIds,
  mapMessageRow,
  type MessageRow,
} from './message-helpers.js';
import {
  enqueueMessageGrantRevocation,
  revokeOrFlushMessageGrantsPostCommit,
} from '../events/grant-sync-outbox.js';

export async function registerCollabActionRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 1. Persisted emoji reaction toggle
  typedApp.post(
    '/api/v1/messages/:id/reactions',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ emoji: z.string().trim().min(1).max(16) }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const msgRes = await pool.query<MessageRow>(
        `SELECT m.*
         FROM msg_messages m
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.id = $1 AND cm.user_id = $2 AND m.seq >= COALESCE(cm.visible_from_seq, 0)`,
        [request.params.id, session.userId]
      );
      const msg = msgRes.rows[0];
      if (!msg) return sendError(reply, 404, 'NOT_FOUND', 'Message not found', request.id);

      const deleted = await pool.query(
        `DELETE FROM msg_message_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`,
        [msg.id, session.userId, request.body.emoji]
      );
      if ((deleted.rowCount ?? 0) === 0) {
        await pool.query(
          `INSERT INTO msg_message_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [msg.id, session.userId, request.body.emoji]
        );
      }

      const reactionsMap = await loadReactionsByMessageIds(pool, [msg.id]);
      const reactions = reactionsMap.get(msg.id) ?? {};
      const mapped = mapMessageRow(msg, reactions);
      const streamEvent = {
        type: 'message.updated' as const,
        conversationId: msg.conversation_id,
        message: mapped,
      };
      const outboxSeq = await insertOutboxStreamEvent(pool, {
        eventType: 'message.reaction_toggled',
        conversationId: msg.conversation_id,
        actorId: session.userId,
        resource: { v: 1, type: 'message', id: msg.id, provider: 'system.message' },
        payload: { emoji: request.body.emoji },
        streamEvent,
      }).catch(() => undefined);
      eventBus.publish(streamEvent, outboxSeq);
      return reply.code(200).send({ message: mapped, reactions });
    }
  );

  // 2. Recall own message
  typedApp.post(
    '/api/v1/messages/:id/recall',
    { schema: { params: z.object({ id: z.string().uuid() }) } },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const recallClient = await pool.connect();
      let recalledOutcome: {
        mapped: ReturnType<typeof mapMessageRow>;
        streamEvent: {
          type: 'message.updated';
          conversationId: string;
          message: ReturnType<typeof mapMessageRow>;
          summary?: {
            lastMessagePreview: string;
            lastMessageSeq: number;
            lastMessageAt: string;
            updatedAt: string;
            senderUserId: string;
          };
        };
        outboxSeq?: number;
        enqueuedInTx: boolean;
      } | null = null;

      try {
        await recallClient.query('BEGIN');
        const upd = await recallClient.query<MessageRow>(
          `UPDATE msg_messages
           SET recalled_at = COALESCE(recalled_at, now())
           WHERE id = $1 AND sender_user_id = $2
           RETURNING *`,
          [request.params.id, session.userId]
        );
        const row = upd.rows[0];
        if (!row) {
          await recallClient.query('ROLLBACK');
          return sendError(reply, 404, 'NOT_FOUND', 'Message not found or not sender', request.id);
        }

        const enqueuedInTx = await enqueueMessageGrantRevocation(recallClient, session.userId, row.id);
        const convUpd = await recallClient.query<{ last_message_seq?: string | number }>(
          `UPDATE msg_conversations
           SET last_message_preview = CASE WHEN last_message_seq = $2 THEN '此消息已撤回' ELSE last_message_preview END,
               updated_at = now()
           WHERE id = $1
           RETURNING last_message_seq`,
          [row.conversation_id, row.seq]
        );
        await syncUnreadCountersAfterRecall(recallClient, {
          conversationId: row.conversation_id,
          recalledSeq: Number(row.seq),
        });

        const mapped = mapMessageRow(row);
        const wasLatest = Number(convUpd.rows[0]?.last_message_seq ?? 0) === mapped.seq;
        const streamEvent = {
          type: 'message.updated' as const,
          conversationId: row.conversation_id,
          message: mapped,
          ...(wasLatest
            ? {
                summary: {
                  lastMessagePreview: '此消息已撤回',
                  lastMessageSeq: mapped.seq,
                  lastMessageAt: mapped.createdAt,
                  updatedAt: mapped.recalledAt ?? mapped.createdAt,
                  senderUserId: mapped.senderUserId,
                },
              }
            : {}),
        };
        const outboxSeq = await insertOutboxStreamEvent(recallClient, {
          eventType: 'message.recalled',
          conversationId: row.conversation_id,
          actorId: session.userId,
          resource: { v: 1, type: 'message', id: row.id, provider: 'system.message' },
          payload: { messageId: row.id },
          streamEvent,
        });
        await recallClient.query('COMMIT');
        recalledOutcome = { mapped, streamEvent, outboxSeq, enqueuedInTx };
      } catch (err) {
        await recallClient.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        recallClient.release();
      }

      await revokeOrFlushMessageGrantsPostCommit({
        pool,
        config,
        enqueuedInTx: recalledOutcome.enqueuedInTx,
        actorUserId: session.userId,
        messageId: recalledOutcome.mapped.id,
        onWarn: (err) => request.log.warn({ err }, 'message recall grant revocation deferred to retry worker'),
      });
      eventBus.publish(recalledOutcome.streamEvent, recalledOutcome.outboxSeq);
      return reply.code(200).send({ message: recalledOutcome.mapped });
    }
  );

  // 3. Server-side search inside a conversation
  typedApp.get(
    '/api/v1/conversations/:id/messages/search',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        querystring: z.object({
          q: z.string().trim().min(1).max(120),
          limit: z.coerce.number().int().min(1).max(50).default(30),
        }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
      if (!session) return;

      const memberCheck = await pool.query<{ visible_from_seq?: string | number | null }>(
        `SELECT visible_from_seq FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (memberCheck.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      const visibleFromSeq = Number(memberCheck.rows[0]?.visible_from_seq ?? 0);

      const like = `%${request.query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const res = await pool.query<MessageRow>(
        `SELECT * FROM msg_messages
         WHERE conversation_id = $1
           AND recalled_at IS NULL
           AND seq >= $4
           AND (body ILIKE $2 ESCAPE '\\' OR sender_display_name ILIKE $2 ESCAPE '\\')
         ORDER BY seq DESC
         LIMIT $3`,
        [request.params.id, like, request.query.limit, visibleFromSeq]
      );
      const reactionsMap = await loadReactionsByMessageIds(
        pool,
        res.rows.map((r) => r.id)
      );
      return reply.code(200).send({
        items: res.rows.map((r) => mapMessageRow(r, reactionsMap.get(r.id))),
      });
    }
  );

  // 4. Paste/drag-drop attachment upload directly into unified file-api
  await app.register(async (uploadPlugin) => {
    uploadPlugin.addContentTypeParser('multipart/form-data', (_req, payload, done) => {
      done(null, payload);
    });

    uploadPlugin.withTypeProvider<ZodTypeProvider>().post(
      '/api/v1/messages/upload-attachment',
      {
        schema: {
          querystring: z.object({
            conversationId: z.string().uuid(),
            fileName: z.string().trim().max(255).optional(),
          }),
        },
      },
      async (request, reply) => {
        const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
        if (!session) return;
        if (!config.fileApi) {
          return sendError(
            reply,
            503,
            'FILE_SERVICE_NOT_CONFIGURED',
            '文件中心上传桥接未配置（缺少 FILE_API_PROVIDER_TOKEN）',
            request.id
          );
        }

        const convRes = await pool.query<{ project_id: string | null }>(
          `SELECT c.project_id
           FROM msg_conversations c
           INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id
           WHERE c.id = $1 AND cm.user_id = $2`,
          [request.query.conversationId, session.userId]
        );
        if (convRes.rows.length === 0) {
          return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
        }

        const contentType = request.headers['content-type'];
        if (!contentType || !contentType.toLowerCase().startsWith('multipart/form-data')) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'multipart/form-data payload is required', request.id);
        }
        if (!(request.body instanceof Readable)) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Readable upload stream is required', request.id);
        }

        // Chat direct uploads land in the controlled, non-browsable Chat Attachment Zone (`space.chat`),
        // owned by the sender and authorized to conversation members via `fs_grants` when sent.
        const qs = new URLSearchParams({
          actorUserId: session.userId,
          actorLogin: session.login,
          locationId: 'space.chat',
          purpose: 'reference',
        });
        if (request.query.fileName) qs.set('fileName', request.query.fileName);

        const fetchInit: RequestInit & { duplex: 'half' } = {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.fileApi.providerToken}`,
            'Content-Type': contentType,
            ...(typeof request.headers['content-length'] === 'string'
              ? { 'Content-Length': request.headers['content-length'] }
              : {}),
          },
          body: Readable.toWeb(request.body) as unknown as RequestInit['body'],
          duplex: 'half',
        };
        const upRes = await fetch(`${config.fileApi.internalUrl}/api/v1/internal/files/upload?${qs.toString()}`, fetchInit);
        const text = await upRes.text();
        let parsed: unknown = null;
        try {
          parsed = text ? JSON.parse(text) : null;
        } catch {
          parsed = null;
        }
        if (!upRes.ok) {
          return sendError(reply, upRes.status, 'UPLOAD_FAILED', '上传附件至文件中心失败', request.id);
        }
        const data = parsed as { item: FileAttachmentItem };
        return reply.code(201).send({ item: data.item });
      }
    );
  });
}
