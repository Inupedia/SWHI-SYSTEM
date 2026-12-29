import { randomUUID } from 'node:crypto';
import type { AiInternalClient } from '@swhi/service-kit';
import { SendMessageInputSchema } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import {
  buildConversationPatchSummary,
  incrementMemberUnreadCounters,
  insertOutboxStreamEvent,
} from '../events/outbox.js';
import { maybeTriggerConversationAgent } from './agent-runtime.js';
import type { TeamCardReconciler } from './agent-team-reconciler.js';
import { registerConversationRoutes } from './conversations.js';
import {
  bindMessageFileRefs,
  hasMessageFileRefs,
  revokeMessageAttachmentGrants,
} from './message-grants.js';
import {
  deriveMessageContent,
  loadReactionsByMessageIds,
  mapMessageRow,
  runInTransaction,
  type MessageRow,
} from './message-helpers.js';
import { dispatchMessageNotifications } from './notification-dispatch.js';

export function registerMessageRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus,
  aiClient?: AiInternalClient,
  reconciler?: TeamCardReconciler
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
      const { derivedSegments, effectiveBody, effectiveMentions, hasMentionAll, previewText } =
        deriveMessageContent({
          body: body.body,
          segments: body.segments,
          mentions: body.mentions,
          attachmentsCount: body.attachments.length,
        });

      const outcome = await runInTransaction(pool, async (db) => {
        const convRes = await db.query<{
          project_id: string | null;
          kind?: string;
          role?: string;
          visible_from_seq?: string | number | null;
        }>(
          `SELECT c.project_id, c.kind, cm.role, cm.visible_from_seq
           FROM msg_conversations c
           INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id
           WHERE c.id = $1 AND cm.user_id = $2
           FOR UPDATE OF c`,
          [request.params.id, session.userId]
        );
        const convRow = convRes.rows[0];
        if (!convRow) {
          return { status: 'forbidden' as const };
        }
        if (hasMentionAll && (convRow.kind === 'direct' || convRow.role !== 'owner')) {
          return { status: 'mention_all_forbidden' as const };
        }
        const projectId = convRow.project_id;
        const senderVisibleFromSeq = Number(convRow.visible_from_seq ?? 0);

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

        let boundAttachments = body.attachments;
        let boundSegments = derivedSegments;
        let boundMentions = effectiveMentions;
        let rows: MessageRow[];
        if (
          hasMessageFileRefs({
            attachments: body.attachments,
            segments: derivedSegments,
            mentions: effectiveMentions,
          })
        ) {
          const allocatedId = randomUUID();
          const seqRes = await db.query<{ seq: string | number }>(
            `SELECT nextval(pg_get_serial_sequence('msg_messages', 'seq'))::text AS seq`
          );
          const allocatedSeq = Number(seqRes.rows[0]?.seq ?? 1);
          const bound = await bindMessageFileRefs({
            db,
            config,
            actor: {
              userId: session.userId,
              login: session.login,
              displayName: session.displayName,
              roles: session.roles,
            },
            conversationId: request.params.id,
            conversationKind: convRow.kind ?? null,
            projectId,
            messageId: allocatedId,
            messageSeq: allocatedSeq,
            attachments: body.attachments,
            segments: derivedSegments,
            mentions: effectiveMentions,
            accessTier: body.attachmentAccessTier,
            expiresAt: body.attachmentExpiresAt,
          });
          if (!bound.ok) {
            return {
              status: 'grant_denied' as const,
              statusCode: bound.statusCode,
              code: bound.code,
              errorMessage: bound.message,
            };
          }
          boundAttachments = bound.attachments;
          boundSegments = bound.segments;
          boundMentions = bound.mentions;
          try {
            const ins = await db.query<MessageRow>(
              `INSERT INTO msg_messages
                 (id, seq, conversation_id, sender_user_id, sender_display_name, body, segments, mentions, attachments, reply_to_message_id, client_message_id, sender_kind, status)
               VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11, 'user', 'complete')
               RETURNING *`,
              [
                allocatedId,
                allocatedSeq,
                request.params.id,
                session.userId,
                session.displayName,
                effectiveBody,
                boundSegments ? JSON.stringify(boundSegments) : null,
                JSON.stringify(boundMentions),
                JSON.stringify(boundAttachments),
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
               (conversation_id, sender_user_id, sender_display_name, body, segments, mentions, attachments, reply_to_message_id, client_message_id, sender_kind, status)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, 'user', 'complete')
             RETURNING *`,
            [
              request.params.id,
              session.userId,
              session.displayName,
              effectiveBody,
              boundSegments ? JSON.stringify(boundSegments) : null,
              JSON.stringify(boundMentions),
              JSON.stringify(boundAttachments),
              body.replyToMessageId ?? null,
              body.clientMessageId ?? null,
            ]
          );
          rows = ins.rows;
        }
        const message = mapMessageRow(rows[0]!);

        for (const mention of boundMentions) {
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
        await incrementMemberUnreadCounters(db, {
          conversationId: request.params.id,
          senderUserId: session.userId,
          messageSeq: message.seq,
          mentions: boundMentions,
        });

        const summary = buildConversationPatchSummary({
          message,
          previewText,
          mentions: boundMentions,
        });
        const streamEvent = {
          type: 'message.created' as const,
          conversationId: request.params.id,
          message,
          summary,
        };
        const outboxSeq = await insertOutboxStreamEvent(db, {
          eventType: 'message.sent',
          conversationId: request.params.id,
          actorId: session.userId,
          projectId,
          resource: {
            v: 1,
            type: 'message',
            id: message.id,
            provider: 'system.message',
            ...(projectId ? { projectId } : {}),
            label: previewText.slice(0, 80),
          },
          payload: {
            conversationId: request.params.id,
            mentionsCount: boundMentions.length,
            attachmentsCount: boundAttachments.length,
          },
          streamEvent,
        });

        await db.query(
          `DELETE FROM msg_conversation_drafts WHERE conversation_id = $1 AND user_id = $2`,
          [request.params.id, session.userId]
        );

        return { status: 'created' as const, message, summary, outboxSeq };
      });

      if (outcome.status === 'forbidden') {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      if (outcome.status === 'mention_all_forbidden') {
        return sendError(
          reply,
          403,
          'MENTION_ALL_OWNER_ONLY',
          '仅群主可在群聊中提及 @所有人',
          request.id
        );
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

      eventBus.publish(
        {
          type: 'message.created',
          conversationId: request.params.id,
          message: outcome.message,
          summary: outcome.summary,
        },
        outcome.outboxSeq
      );
      eventBus.publishEphemeral({
        type: 'draft.updated',
        conversationId: request.params.id,
        userId: session.userId,
        draft: null,
      });

      void dispatchMessageNotifications({
        pool, platformClient, conversationId: request.params.id, messageId: outcome.message.id,
        senderUserId: session.userId, senderDisplayName: session.displayName, previewText, mentions: effectiveMentions,
      }).catch(() => {});
      void maybeTriggerConversationAgent({
        pool, config, eventBus, aiClient, reconciler, conversationId: request.params.id,
        actorUserId: session.userId, actorLogin: session.login, platformBusinessSessionId: session.platformBusinessSessionId,
        triggerMessage: outcome.message, activeContext: body.activeContext ?? null,
      }).catch((err) => {
        request.log.error(
          { err, conversationId: request.params.id, triggerMessageId: outcome.message.id },
          'maybeTriggerConversationAgent failed'
        );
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
         RETURNING m.*`,
        [request.params.id, request.body.taskId, session.userId]
      );
      if (rows.length === 0) {
        return sendError(reply, 404, 'NOT_FOUND', 'Message not found or access denied', request.id);
      }
      const message = mapMessageRow(rows[0]!);
      const streamEvent = {
        type: 'message.task_linked' as const,
        conversationId: message.conversationId,
        messageId: message.id,
        linkedTaskId: request.body.taskId,
      };
      const outboxSeq = await insertOutboxStreamEvent(pool, {
        eventType: 'message.task_linked',
        conversationId: message.conversationId,
        actorId: session.userId,
        resource: { v: 1, type: 'message', id: message.id, provider: 'system.message' },
        payload: { linkedTaskId: request.body.taskId },
        streamEvent,
      }).catch(() => undefined);
      eventBus.publish(streamEvent, outboxSeq);
      return reply.code(200).send({ item: message });
    }
  );
}
