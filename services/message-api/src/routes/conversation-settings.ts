import {
  EditMessageInputSchema,
  type FileRef,
  ForwardMessagesInputSchema,
  MENTION_ALL_USER_ID,
  UpdateConversationInfoInputSchema,
  UpdateConversationMemberSettingsInputSchema,
  type ConversationNotifyLevel,
  type MessageForwardOrigin,
  type MessageItem,
  type MessageSegment,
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
  deriveMessageContent,
  loadReactionsByMessageIds,
  mapConversationRow,
  mapMessageRow,
  runInTransaction,
  toIso,
  type ConversationRow,
  type MessageRow,
} from './message-helpers.js';
import { dispatchMessageNotifications } from './notification-dispatch.js';
import { insertForwardedMessageWithGrants } from './message-grants.js';

const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

function stripMentionAllFromSegments(segments: MessageSegment[] | null | undefined): MessageSegment[] | null {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  return segments.map((seg) =>
    seg.kind === 'resource' && seg.resource.type === 'user' && seg.resource.id === MENTION_ALL_USER_ID
      ? { kind: 'text', text: `@${seg.resource.label ?? '所有人'}` }
      : seg
  );
}

export function registerConversationSettingsRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 1. Update per-member conversation preferences (pin, mute/notifyLevel, archive)
  typedApp.patch(
    '/api/v1/conversations/:id/settings',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: UpdateConversationMemberSettingsInputSchema,
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const { pinned, archived, notifyLevel } = request.body;
      const res = await pool.query<{
        notify_level: ConversationNotifyLevel;
        pinned_at: Date | string | null;
        archived_at: Date | string | null;
      }>(
        `UPDATE msg_conversation_members
         SET pinned_at = CASE
               WHEN $3::boolean IS TRUE THEN COALESCE(pinned_at, now())
               WHEN $3::boolean IS FALSE THEN NULL
               ELSE pinned_at
             END,
             archived_at = CASE
               WHEN $4::boolean IS TRUE THEN COALESCE(archived_at, now())
               WHEN $4::boolean IS FALSE THEN NULL
               ELSE archived_at
             END,
             notify_level = COALESCE($5::text, notify_level)
         WHERE conversation_id = $1 AND user_id = $2
         RETURNING notify_level, pinned_at, archived_at`,
        [
          request.params.id,
          session.userId,
          pinned ?? null,
          archived ?? null,
          notifyLevel ?? null,
        ]
      );
      const updated = res.rows[0];
      if (!updated) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }

      return reply.code(200).send({
        ok: true,
        settings: {
          notifyLevel: updated.notify_level,
          pinnedAt: updated.pinned_at ? toIso(updated.pinned_at) : null,
          archivedAt: updated.archived_at ? toIso(updated.archived_at) : null,
        },
      });
    }
  );

  // 2. Update group conversation title & announcement (owner-only)
  typedApp.patch(
    '/api/v1/conversations/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: UpdateConversationInfoInputSchema,
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const memberRes = await pool.query<{ kind: string; role: string }>(
        `SELECT c.kind, cm.role
         FROM msg_conversations c
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id
         WHERE c.id = $1 AND cm.user_id = $2`,
        [request.params.id, session.userId]
      );
      const actor = memberRes.rows[0];
      if (!actor) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }
      if (actor.kind === 'direct') {
        return sendError(
          reply,
          400,
          'DIRECT_CHAT_IMMUTABLE',
          '单聊会话不支持设置群名称或群公告',
          request.id
        );
      }
      if (actor.role !== 'owner') {
        return sendError(
          reply,
          403,
          'OWNER_REQUIRED',
          '仅群主可修改群名称或发布群公告',
          request.id
        );
      }

      const { title, announcement } = request.body;
      const normalizedAnnouncement =
        announcement === undefined ? undefined : announcement?.trim() ? announcement.trim() : null;
      const updateAnnouncement = normalizedAnnouncement !== undefined;

      const upd = await pool.query<ConversationRow>(
        `UPDATE msg_conversations
         SET title = COALESCE($2::text, title),
             announcement = CASE WHEN $3::boolean THEN $4::text ELSE announcement END,
             announcement_updated_at = CASE
               WHEN $3::boolean AND $4::text IS NOT NULL THEN now()
               WHEN $3::boolean AND $4::text IS NULL THEN NULL
               ELSE announcement_updated_at
             END,
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [request.params.id, title ?? null, updateAnnouncement, normalizedAnnouncement ?? null]
      );
      const conv = upd.rows[0]!;
      const mapped = mapConversationRow(conv);

      eventBus.publish({
        type: 'conversation.updated',
        conversationId: conv.id,
        title: mapped.title,
        announcement: mapped.announcement ?? null,
        announcementUpdatedAt: mapped.announcementUpdatedAt ?? null,
      });

      return reply.code(200).send({ item: mapped });
    }
  );

  // 3. Edit own message within 24 hours
  typedApp.patch(
    '/api/v1/messages/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: EditMessageInputSchema,
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const { derivedSegments, effectiveBody, effectiveMentions, hasMentionAll, previewText } =
        deriveMessageContent({
          body: request.body.body,
          segments: request.body.segments,
          mentions: request.body.mentions,
        });

      const outcome = await runInTransaction(pool, async (db) => {
        const msgRes = await db.query<
          MessageRow & { conv_kind: string; conv_last_seq: string | number; member_role: string }
        >(
          `SELECT m.*, c.kind AS conv_kind, c.last_message_seq AS conv_last_seq, cm.role AS member_role
           FROM msg_messages m
           INNER JOIN msg_conversations c ON c.id = m.conversation_id
           INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = $2
           WHERE m.id = $1
           FOR UPDATE OF m`,
          [request.params.id, session.userId]
        );
        const existing = msgRes.rows[0];
        if (!existing) return { status: 'not_found' as const };
        if (existing.sender_user_id !== session.userId) return { status: 'not_sender' as const };
        if (existing.recalled_at) return { status: 'recalled' as const };
        if (existing.card || (existing.sender_kind && existing.sender_kind !== 'user')) {
          return { status: 'not_editable' as const };
        }
        const ageMs = Date.now() - new Date(existing.created_at).getTime();
        if (Number.isFinite(ageMs) && ageMs > EDIT_WINDOW_MS) {
          return { status: 'expired' as const };
        }
        if (hasMentionAll && (existing.conv_kind === 'direct' || existing.member_role !== 'owner')) {
          return { status: 'mention_all_forbidden' as const };
        }

        const upd = await db.query<MessageRow>(
          `UPDATE msg_messages
           SET body = $2,
               segments = $3::jsonb,
               mentions = $4::jsonb,
               edited_at = now()
           WHERE id = $1
           RETURNING *`,
          [
            existing.id,
            effectiveBody,
            derivedSegments ? JSON.stringify(derivedSegments) : null,
            JSON.stringify(effectiveMentions),
          ]
        );

        await db.query(`DELETE FROM msg_message_mentions WHERE message_id = $1`, [existing.id]);
        for (const mention of effectiveMentions) {
          await db.query(
            `INSERT INTO msg_message_mentions
               (message_id, conversation_id, resource_provider, resource_type, resource_id, resource_version_id, resource_label)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
              existing.id,
              existing.conversation_id,
              mention.provider,
              mention.type,
              mention.id,
              mention.versionId ?? null,
              mention.label ?? null,
            ]
          );
        }

        if (Number(existing.seq) >= Number(existing.conv_last_seq ?? 0)) {
          await db.query(
            `UPDATE msg_conversations SET last_message_preview = $2, updated_at = now() WHERE id = $1`,
            [existing.conversation_id, previewText]
          );
        }

        return { status: 'updated' as const, row: upd.rows[0]! };
      });

      if (outcome.status === 'not_found') {
        return sendError(reply, 404, 'NOT_FOUND', '消息不存在或无权访问', request.id);
      }
      if (outcome.status === 'not_sender') {
        return sendError(reply, 403, 'FORBIDDEN', '只能编辑自己发送的消息', request.id);
      }
      if (outcome.status === 'recalled') {
        return sendError(reply, 400, 'MESSAGE_RECALLED', '已撤回的消息不可编辑', request.id);
      }
      if (outcome.status === 'not_editable') {
        return sendError(reply, 400, 'MESSAGE_NOT_EDITABLE', '卡片或系统消息不可编辑', request.id);
      }
      if (outcome.status === 'expired') {
        return sendError(reply, 400, 'EDIT_WINDOW_EXPIRED', '发送超过 24 小时的消息不可编辑', request.id);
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

      const reactionsMap = await loadReactionsByMessageIds(pool, [outcome.row.id]);
      const mapped = mapMessageRow(outcome.row, reactionsMap.get(outcome.row.id));
      eventBus.publish({
        type: 'message.updated',
        conversationId: mapped.conversationId,
        message: mapped,
      });
      return reply.code(200).send({ item: mapped });
    }
  );

  // 4. Forward single or multiple messages across conversations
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
              card: src.card,
              origin,
            });
            if (!insRes.ok) {
              forwardGrantError = insRes;
              throw new Error('FORWARD_GRANT_DENIED');
            }
            const mapped = mapMessageRow(insRes.row);
            createdMessages.push(mapped);
            lastSeq = mapped.seq;
            lastPreview =
              `[转发] ${mapped.body.replace(/\s+/g, ' ').slice(0, 100)}`.trim() || '[转发消息]';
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
            await db.query(
              `UPDATE msg_conversation_members SET last_read_seq = GREATEST(last_read_seq, $3)
               WHERE conversation_id = $1 AND user_id = $2`,
              [target.conversation_id, session.userId, lastSeq]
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

      for (const msg of createdMessages) {
        eventBus.publish({
          type: 'message.created',
          conversationId: msg.conversationId,
          message: msg,
        });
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
