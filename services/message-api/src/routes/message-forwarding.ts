import {
  ForwardMessagesInputSchema,
  MENTION_ALL_USER_ID,
  type FileRef,
  type MessageForwardOrigin,
  type MessageItem,
  type MessageSegment,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus, MessageStreamEnvelope } from '../events/bus.js';
import {
  buildConversationPatchSummary,
  incrementMemberUnreadCounters,
  insertOutboxStreamEvent,
} from '../events/outbox.js';
import { insertForwardedMessageWithGrants } from './message-grants.js';
import {
  mapMessageRow,
  runInTransaction,
  toIso,
  type MessageRow,
} from './message-helpers.js';
import { dispatchMessageNotifications } from './notification-dispatch.js';

function stripMentionAllFromSegments(
  segments: MessageSegment[] | null | undefined
): MessageSegment[] | null {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  return segments.map((seg) =>
    seg.kind === 'resource' && seg.resource.type === 'user' && seg.resource.id === MENTION_ALL_USER_ID
      ? { kind: 'text', text: `@${seg.resource.label ?? '所有人'}` }
      : seg
  );
}

export function registerMessageForwardingRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/messages/forward',
    { schema: { body: ForwardMessagesInputSchema } },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const uniqueMsgIds = Array.from(new Set(request.body.messageIds));
      const uniqueTargetIds = Array.from(new Set(request.body.targetConversationIds));
      const commentText = request.body.comment?.trim() ?? '';

      const srcRes = await pool.query<MessageRow & { conv_title: string }>(
        `SELECT m.*, c.title AS conv_title
         FROM msg_messages m
         INNER JOIN msg_conversations c ON c.id = m.conversation_id
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
         WHERE m.id = ANY($2::uuid[])
           AND m.seq >= COALESCE(cm.visible_from_seq, 0)
         ORDER BY m.created_at ASC, m.seq ASC`,
        [session.userId, uniqueMsgIds]
      );
      if (srcRes.rows.length !== uniqueMsgIds.length) {
        return sendError(reply, 403, 'FORBIDDEN', '部分所选消息不存在或无权访问', request.id);
      }
      if (srcRes.rows.some((r) => Boolean(r.recalled_at))) {
        return sendError(reply, 400, 'CANNOT_FORWARD_RECALLED', '已撤回的消息不可转发', request.id);
      }

      const targetRes = await pool.query<{ conversation_id: string; project_id: string | null }>(
        `SELECT cm.conversation_id, c.project_id
         FROM msg_conversation_members cm
         INNER JOIN msg_conversations c ON c.id = cm.conversation_id
         WHERE cm.user_id = $1 AND cm.conversation_id = ANY($2::uuid[])`,
        [session.userId, uniqueTargetIds]
      );
      if (targetRes.rows.length !== uniqueTargetIds.length) {
        return sendError(reply, 403, 'FORBIDDEN', '非目标会话成员，无法转发', request.id);
      }

      const createdMessages: MessageItem[] = [];
      const outboxEnvelopes: MessageStreamEnvelope[] = [];
      let forwardGrantError: { statusCode: number; code: string; message: string } | null = null;

      await runInTransaction(pool, async (db) => {
        for (const target of targetRes.rows) {
          let lastPreview = '';
          let lastSeq = 0;

          for (const src of srcRes.rows) {
            const origin: MessageForwardOrigin = {
              messageId: src.id,
              conversationId: src.conversation_id,
              conversationTitle: src.conv_title,
              senderDisplayName: src.sender_display_name,
              createdAt: toIso(src.created_at),
            };
            const safeSegments = stripMentionAllFromSegments(src.segments);
            const safeMentions = (Array.isArray(src.mentions) ? src.mentions : []).filter(
              (m) => !(m.type === 'user' && m.id === MENTION_ALL_USER_ID)
            );
            const attachments = (Array.isArray(src.attachments) ? src.attachments : []) as FileRef[];
            const insRes = await insertForwardedMessageWithGrants({
              db,
              config,
              actor: {
                userId: session.userId,
                login: session.login,
                displayName: session.displayName,
                roles: session.roles,
              },
              targetConversationId: target.conversation_id,
              targetProjectId: target.project_id,
              body: src.body,
              safeSegments,
              safeMentions,
              attachments,
              card: src.card ?? null,
              origin,
              accessTier: request.body.attachmentAccessTier,
              expiresAt: request.body.attachmentExpiresAt,
            });
            if (!insRes.ok) {
              forwardGrantError = insRes;
              throw new Error('FORWARD_GRANT_DENIED');
            }
            const mapped = mapMessageRow(insRes.row);
            for (const mention of insRes.mentions) {
              await db.query(
                `INSERT INTO msg_message_mentions
                   (message_id, conversation_id, resource_provider, resource_type, resource_id, resource_version_id, resource_label)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [
                  mapped.id,
                  target.conversation_id,
                  mention.provider,
                  mention.type,
                  mention.id,
                  mention.versionId ?? null,
                  mention.label ?? null,
                ]
              );
            }
            createdMessages.push(mapped);
            lastSeq = mapped.seq;
            lastPreview =
              `[转发] ${mapped.body.replace(/\s+/g, ' ').slice(0, 100)}`.trim() || '[转发消息]';

            await incrementMemberUnreadCounters(db, {
              conversationId: target.conversation_id,
              senderUserId: session.userId,
              messageSeq: mapped.seq,
              mentions: insRes.mentions,
            });
            const summary = buildConversationPatchSummary({
              message: mapped,
              previewText: lastPreview,
              mentions: insRes.mentions,
            });
            const streamEvent = {
              type: 'message.created' as const,
              conversationId: mapped.conversationId,
              message: mapped,
              summary,
            };
            const outboxSeq = await insertOutboxStreamEvent(db, {
              eventType: 'message.forwarded',
              conversationId: mapped.conversationId,
              actorId: session.userId,
              projectId: target.project_id,
              resource: { v: 1, type: 'message', id: mapped.id, provider: 'system.message' },
              payload: { sourceMessageId: src.id },
              streamEvent,
            });
            outboxEnvelopes.push({ event: streamEvent, outboxSeq });
          }

          if (commentText) {
            const commentSegments: MessageSegment[] = [{ kind: 'text', text: commentText }];
            const commentIns = await db.query<MessageRow>(
              `INSERT INTO msg_messages
                 (conversation_id, sender_user_id, sender_display_name, body, segments, mentions, attachments, sender_kind, status)
               VALUES ($1, $2, $3, $4, $5::jsonb, '[]'::jsonb, '[]'::jsonb, 'user', 'complete')
               RETURNING *`,
              [
                target.conversation_id,
                session.userId,
                session.displayName,
                commentText,
                JSON.stringify(commentSegments),
              ]
            );
            const mappedComment = mapMessageRow(commentIns.rows[0]!);
            createdMessages.push(mappedComment);
            lastSeq = mappedComment.seq;
            lastPreview = commentText.slice(0, 120);

            await incrementMemberUnreadCounters(db, {
              conversationId: target.conversation_id,
              senderUserId: session.userId,
              messageSeq: mappedComment.seq,
              mentions: [],
            });
            const summary = buildConversationPatchSummary({
              message: mappedComment,
              previewText: lastPreview,
              mentions: [],
            });
            const streamEvent = {
              type: 'message.created' as const,
              conversationId: mappedComment.conversationId,
              message: mappedComment,
              summary,
            };
            const outboxSeq = await insertOutboxStreamEvent(db, {
              eventType: 'message.sent',
              conversationId: mappedComment.conversationId,
              actorId: session.userId,
              projectId: target.project_id,
              resource: { v: 1, type: 'message', id: mappedComment.id, provider: 'system.message' },
              payload: { forwardComment: true },
              streamEvent,
            });
            outboxEnvelopes.push({ event: streamEvent, outboxSeq });
          }

          if (lastSeq > 0) {
            await db.query(
              `UPDATE msg_conversations
               SET last_message_preview = $2,
                   last_message_seq = GREATEST(last_message_seq, $3),
                   last_message_at = now(),
                   updated_at = now()
               WHERE id = $1`,
              [target.conversation_id, lastPreview, lastSeq]
            );
          }
        }
      }).catch((err: unknown) => {
        if (!forwardGrantError) throw err;
      });

      if (forwardGrantError) {
        const gErr: { statusCode: number; code: string; message: string } = forwardGrantError;
        return sendError(reply, gErr.statusCode, gErr.code, gErr.message, request.id);
      }

      for (const env of outboxEnvelopes) {
        eventBus.publish(env.event, env.outboxSeq);
      }

      const latestByConv = new Map<string, MessageItem>();
      for (const msg of createdMessages) {
        latestByConv.set(msg.conversationId, msg);
      }
      for (const [convId, lastMsg] of latestByConv) {
        void dispatchMessageNotifications({
          pool,
          platformClient,
          conversationId: convId,
          messageId: lastMsg.id,
          senderUserId: session.userId,
          senderDisplayName: session.displayName,
          previewText: lastMsg.body.slice(0, 120) || '[转发消息]',
          mentions: lastMsg.mentions,
        }).catch(() => {});
      }

      return reply.code(201).send({
        items: createdMessages,
        targetCount: uniqueTargetIds.length,
      });
    }
  );
}
