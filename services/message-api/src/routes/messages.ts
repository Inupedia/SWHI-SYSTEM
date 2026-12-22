import { randomUUID } from 'node:crypto';
import { SendMessageInputSchema } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import { registerConversationRoutes } from './conversations.js';
import {
  authorizeAndGrantMessageAttachments,
  revokeMessageAttachmentGrants,
} from './message-grants.js';
import {
  loadReactionsByMessageIds,
  mapMessageRow,
  runInTransaction,
  type MessageRow,
} from './message-helpers.js';

export function registerMessageRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): void {
  registerConversationRoutes(app, pool, config, platformClient, eventBus);
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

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

      const memberCheck = await pool.query<{ visible_from_seq?: string | number | null }>(
        `SELECT visible_from_seq FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (memberCheck.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      const visibleFromSeq = Number(memberCheck.rows[0]?.visible_from_seq ?? 0);

      const fetchLimit = limit + 1;
      let rows: MessageRow[];
      let reversed = false;

      if (afterSeq !== undefined) {
        const floorSeq = Math.max(afterSeq, visibleFromSeq - 1);
        const res = await pool.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE conversation_id = $1 AND seq > $2 AND seq >= $3 ORDER BY seq ASC LIMIT $4`,
          [request.params.id, floorSeq, visibleFromSeq, fetchLimit]
        );
        rows = res.rows;
      } else if (beforeSeq !== undefined) {
        const res = await pool.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE conversation_id = $1 AND seq < $2 AND seq >= $3 ORDER BY seq DESC LIMIT $4`,
          [request.params.id, beforeSeq, visibleFromSeq, fetchLimit]
        );
        rows = res.rows;
        reversed = true;
      } else {
        const res = await pool.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE conversation_id = $1 AND seq >= $2 ORDER BY seq DESC LIMIT $3`,
          [request.params.id, visibleFromSeq, fetchLimit]
        );
        rows = res.rows;
        reversed = true;
      }

      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      if (reversed) sliced.reverse();

      if (visibleFromSeq > 0) {
        const replyIds = sliced
          .map((r) => r.reply_to_message_id)
          .filter((id): id is string => Boolean(id));
        if (replyIds.length > 0) {
          const allowedReplies = await pool.query<{ id: string }>(
            `SELECT id FROM msg_messages WHERE conversation_id = $1 AND id::text = ANY($2::text[]) AND seq >= $3`,
            [request.params.id, replyIds, visibleFromSeq]
          );
          const allowedSet = new Set(allowedReplies.rows.map((r) => r.id));
          for (const row of sliced) {
            if (row.reply_to_message_id && !allowedSet.has(row.reply_to_message_id)) {
              row.reply_to_message_id = null;
            }
          }
        }
      }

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
        const convRes = await db.query<{ project_id: string | null; visible_from_seq?: string | number | null }>(
          `SELECT c.project_id, cm.visible_from_seq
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
        const senderVisibleFromSeq = Number(convRes.rows[0]?.visible_from_seq ?? 0);

        if (body.replyToMessageId) {
          const parentMsg = await db.query<{ seq: string | number }>(
            `SELECT seq FROM msg_messages WHERE id = $1 AND conversation_id = $2`,
            [body.replyToMessageId, request.params.id]
          );
          if (!parentMsg.rows[0] || Number(parentMsg.rows[0].seq) < senderVisibleFromSeq) {
            return { status: 'reply_forbidden' as const };
          }
        }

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

        let effectiveAttachments = body.attachments;
        let rows: MessageRow[];
        if (config.fileApi && body.attachments.length > 0) {
          const allocatedId = randomUUID();
          const seqRes = await db.query<{ seq: string | number }>(
            `SELECT nextval(pg_get_serial_sequence('msg_messages', 'seq'))::text AS seq`
          );
          const allocatedSeq = Number(seqRes.rows[0]?.seq ?? 1);
          const grantRes = await authorizeAndGrantMessageAttachments({
            db,
            config,
            actor: { userId: session.userId, login: session.login, roles: session.roles },
            conversationId: request.params.id,
            projectId,
            messageId: allocatedId,
            messageSeq: allocatedSeq,
            attachments: body.attachments,
          });
          if (!grantRes.ok) {
            return {
              status: 'grant_denied' as const,
              statusCode: grantRes.statusCode,
              code: grantRes.code,
              errorMessage: grantRes.message,
            };
          }
          effectiveAttachments = grantRes.pinnedAttachments;
          try {
            const ins = await db.query<MessageRow>(
              `INSERT INTO msg_messages
                 (id, seq, conversation_id, sender_user_id, sender_display_name, body, segments, mentions, attachments, reply_to_message_id, client_message_id)
               VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11)
               RETURNING *`,
              [
                allocatedId,
                allocatedSeq,
                request.params.id,
                session.userId,
                session.displayName,
                effectiveBody,
                derivedSegments ? JSON.stringify(derivedSegments) : null,
                JSON.stringify(effectiveMentions),
                JSON.stringify(effectiveAttachments),
                body.replyToMessageId ?? null,
                body.clientMessageId ?? null,
              ]
            );
            rows = ins.rows;
          } catch (err) {
            await revokeMessageAttachmentGrants(config, session.userId, allocatedId);
            throw err;
          }
        } else {
          const ins = await db.query<MessageRow>(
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
              JSON.stringify(effectiveAttachments),
              body.replyToMessageId ?? null,
              body.clientMessageId ?? null,
            ]
          );
          rows = ins.rows;
        }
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
              attachmentsCount: effectiveAttachments.length,
            }),
          ]
        );

        return { status: 'created' as const, message };
      });

      if (outcome.status === 'forbidden') {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      if (outcome.status === 'reply_forbidden') {
        return sendError(reply, 403, 'FORBIDDEN', 'Cannot quote or reply to a pre-join message', request.id);
      }
      if (outcome.status === 'grant_denied') {
        return sendError(reply, outcome.statusCode, outcome.code, outcome.errorMessage, request.id);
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
         WHERE m.id = $1
           AND cm.conversation_id = m.conversation_id
           AND cm.user_id = $3
           AND m.seq >= COALESCE(cm.visible_from_seq, 0)
           AND m.recalled_at IS NULL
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
