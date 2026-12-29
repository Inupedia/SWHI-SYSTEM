import { randomUUID, timingSafeEqual } from 'node:crypto';
import {
  BusinessResourceRefSchema,
  FileAccessTierSchema,
  FileRefSchema,
  MessageCardSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import {
  buildConversationPatchSummary,
  incrementMemberUnreadCounters,
  insertOutboxStreamEvent,
} from '../events/outbox.js';
import {
  enqueueMemberGrantSync,
  syncOrFlushMemberGrantsPostCommit,
} from '../events/grant-sync-outbox.js';
import { registerInternalCollabSearchRoutes } from './internal-collab-search.js';
import {
  bindMessageFileRefs,
  hasMessageFileRefs,
  resolveNextJoinVisibleSeq,
  revokeMessageAttachmentGrants,
} from './message-grants.js';
import {
  mapMessageRow,
  runInTransaction,
  type ConversationRow,
  type MessageRow,
} from './message-helpers.js';

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function requireProviderAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  config: MessageApiConfig
): boolean {
  const auth = request.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Missing Bearer provider token', request.id);
    return false;
  }
  const token = auth.slice('Bearer '.length).trim();
  if (
    !timingSafeMatch(token, config.providerToken) &&
    !timingSafeMatch(token, config.serviceSecret)
  ) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Invalid Bearer provider token', request.id);
    return false;
  }
  return true;
}

const EnsureProjectConvBodySchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1).max(160),
  actorUserId: z.string().uuid(),
  memberUserIds: z.array(z.string().uuid()).max(200).default([]),
});

const PublishCardBodySchema = z.object({
  conversationId: z.string().uuid(),
  senderUserId: z.string().uuid(),
  senderLogin: z.string().trim().min(1).max(120).optional(),
  senderRoles: z.array(z.string().trim().min(1).max(80)).max(16).optional(),
  senderDisplayName: z.string().trim().min(1).max(120),
  cardKey: z.string().trim().min(1).max(160),
  body: z.string().max(4000),
  card: MessageCardSchema,
  attachments: z.array(FileRefSchema).max(20).default([]),
  mentions: z.array(BusinessResourceRefSchema).max(30).default([]),
  attachmentAccessTier: FileAccessTierSchema.optional(),
});

export function registerInternalCollabRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  eventBus: MessageEventBus
): void {
  registerInternalCollabSearchRoutes(app, pool, config);
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 1. Idempotently ensure a canonical project collaboration group exists & sync members
  typedApp.post(
    '/api/v1/internal/conversations/ensure-project',
    { schema: { body: EnsureProjectConvBodySchema } },
    async (request, reply) => {
      if (!requireProviderAuth(request, reply, config)) return;
      const { projectId, title, actorUserId, memberUserIds } = request.body;
      const allMembers = Array.from(new Set([actorUserId, ...memberUserIds]));

      const result = await runInTransaction(pool, async (db) => {
        await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`msg:project:${projectId}`]).catch(() => {});
        const existing = await db.query<ConversationRow>(
          `SELECT * FROM msg_conversations WHERE kind = 'project' AND project_id = $1 ORDER BY created_at ASC LIMIT 1`,
          [projectId]
        );
        let conv = existing.rows[0];
        let created = false;
        if (!conv) {
          const inserted = await db.query<ConversationRow>(
            `INSERT INTO msg_conversations (kind, title, project_id, created_by_user_id)
             VALUES ('project', $1, $2, $3)
             RETURNING *`,
            [title, projectId, actorUserId]
          );
          conv = inserted.rows[0]!;
          created = true;
        }
        const joinVisibleSeq = created ? 0 : await resolveNextJoinVisibleSeq(db, conv.id);
        const addedUsers: string[] = [];
        for (const uid of allMembers) {
          const ins = await db.query(
            `INSERT INTO msg_conversation_members (conversation_id, user_id, role, last_read_seq, visible_from_seq)
             VALUES ($1, $2, $3, GREATEST($4 - 1, 0), $4)
             ON CONFLICT (conversation_id, user_id) DO NOTHING
             RETURNING user_id`,
            [conv.id, uid, uid === actorUserId && created ? 'owner' : 'member', joinVisibleSeq]
          );
          if (ins.rows.length > 0) addedUsers.push(uid);
        }
        const enqueuedInTx =
          addedUsers.length > 0
            ? await enqueueMemberGrantSync(
                db,
                conv.id,
                addedUsers.map((userId) => ({
                  userId,
                  visibleFromSeq: joinVisibleSeq,
                  active: true,
                }))
              )
            : false;
        return { conversationId: conv.id, created, addedUsers, joinVisibleSeq, enqueuedInTx };
      });

      if (result.addedUsers.length > 0) {
        await syncOrFlushMemberGrantsPostCommit({
          pool,
          config,
          enqueuedInTx: result.enqueuedInTx,
          conversationId: result.conversationId,
          records: result.addedUsers.map((userId) => ({
            userId,
            visibleFromSeq: result.joinVisibleSeq,
            active: true,
          })),
          onWarn: (err) => request.log.warn({ err }, 'internal collab member grant sync deferred'),
        });
      }

      for (const uid of result.addedUsers) {
        const streamEvent = {
          type: 'member.added' as const,
          conversationId: result.conversationId,
          userId: uid,
        };
        const outboxSeq = await insertOutboxStreamEvent(pool, {
          eventType: 'member.added',
          conversationId: result.conversationId,
          actorId: actorUserId,
          projectId,
          resource: { v: 1, type: 'conversation', id: result.conversationId, provider: 'system.message' },
          payload: { userId: uid },
          streamEvent,
        }).catch(() => undefined);
        eventBus.publish(streamEvent, outboxSeq);
      }
      return reply.code(result.created ? 201 : 200).send({
        conversationId: result.conversationId,
        created: result.created,
      });
    }
  );

  // 2. Idempotently post or update-in-place a structured workflow card in a conversation
  typedApp.post(
    '/api/v1/internal/messages/card',
    { schema: { body: PublishCardBodySchema } },
    async (request, reply) => {
      if (!requireProviderAuth(request, reply, config)) return;
      const b = request.body;
      const preview = b.body.trim().slice(0, 120) || `[${b.card.title}]`;

      const outcome = await runInTransaction(pool, async (db) => {
        const convRes = await db.query<{ id: string; project_id: string | null }>(
          `SELECT id, project_id FROM msg_conversations WHERE id = $1 FOR UPDATE`,
          [b.conversationId]
        );
        if (convRes.rows.length === 0) return { found: false as const };
        const convProjectId = convRes.rows[0]!.project_id;

        const cardActor = {
          userId: b.senderUserId,
          ...(b.senderLogin ? { login: b.senderLogin } : {}),
          ...(b.senderRoles ? { roles: b.senderRoles } : {}),
        };

        const existing = await db.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE conversation_id = $1 AND card_key = $2`,
          [b.conversationId, b.cardKey]
        );
        if (existing.rows[0]) {
          let mergedAttachments =
            b.attachments.length > 0
              ? b.attachments
              : Array.isArray(existing.rows[0].attachments)
                ? existing.rows[0].attachments
                : [];
          let boundCard = b.card;
          let boundMentions = b.mentions;
          if (hasMessageFileRefs({ attachments: mergedAttachments, mentions: b.mentions, card: b.card })) {
            const bound = await bindMessageFileRefs({
              db,
              config,
              actor: cardActor,
              conversationId: b.conversationId,
              projectId: convProjectId,
              messageId: existing.rows[0].id,
              messageSeq: Number(existing.rows[0].seq),
              attachments: mergedAttachments,
              mentions: b.mentions,
              card: b.card,
              accessTier: b.attachmentAccessTier,
            });
            if (!bound.ok) {
              return { found: true as const, grantDenied: bound };
            }
            mergedAttachments = bound.attachments;
            boundCard = bound.card ?? b.card;
            boundMentions = bound.mentions;
          }
          const upd = await db.query<MessageRow>(
            `UPDATE msg_messages
             SET body = $2, card = $3::jsonb, attachments = $4::jsonb, mentions = $5::jsonb
             WHERE id = $1
             RETURNING *`,
            [
              existing.rows[0].id,
              b.body,
              JSON.stringify(boundCard),
              JSON.stringify(mergedAttachments),
              JSON.stringify(boundMentions),
            ]
          );
          await db.query(
            `UPDATE msg_conversations SET last_message_preview = $2, updated_at = now() WHERE id = $1`,
            [b.conversationId, preview]
          );
          const mapped = mapMessageRow(upd.rows[0]!);
          const summary = buildConversationPatchSummary({
            message: mapped,
            previewText: preview,
            mentions: boundMentions,
          });
          const streamEvent = {
            type: 'message.updated' as const,
            conversationId: b.conversationId,
            message: mapped,
            summary,
          };
          const outboxSeq = await insertOutboxStreamEvent(db, {
            eventType: 'message.card_updated',
            conversationId: b.conversationId,
            actorId: b.senderUserId,
            projectId: convProjectId,
            resource: { v: 1, type: 'message', id: mapped.id, provider: 'system.message' },
            payload: { cardKey: b.cardKey },
            streamEvent,
          });
          return { found: true as const, updated: true, message: mapped, streamEvent, outboxSeq };
        }

        let boundAttachments = b.attachments;
        let boundMentions = b.mentions;
        let boundCard = b.card;
        let msg: MessageRow;
        if (hasMessageFileRefs({ attachments: b.attachments, mentions: b.mentions, card: b.card })) {
          const allocatedId = randomUUID();
          const seqRes = await db.query<{ seq: string | number }>(
            `SELECT nextval(pg_get_serial_sequence('msg_messages', 'seq'))::text AS seq`
          );
          const allocatedSeq = Number(seqRes.rows[0]?.seq ?? 1);
          const bound = await bindMessageFileRefs({
            db,
            config,
            actor: cardActor,
            conversationId: b.conversationId,
            projectId: convProjectId,
            messageId: allocatedId,
            messageSeq: allocatedSeq,
            attachments: b.attachments,
            mentions: b.mentions,
            card: b.card,
            accessTier: b.attachmentAccessTier,
          });
          if (!bound.ok) {
            return { found: true as const, grantDenied: bound };
          }
          boundAttachments = bound.attachments;
          boundMentions = bound.mentions;
          boundCard = bound.card ?? b.card;
          try {
            const ins = await db.query<MessageRow>(
              `INSERT INTO msg_messages
                 (id, seq, conversation_id, sender_user_id, sender_display_name, body, mentions, attachments, card, card_key)
               VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10)
               RETURNING *`,
              [
                allocatedId,
                allocatedSeq,
                b.conversationId,
                b.senderUserId,
                b.senderDisplayName,
                b.body,
                JSON.stringify(boundMentions),
                JSON.stringify(boundAttachments),
                JSON.stringify(boundCard),
                b.cardKey,
              ]
            );
            msg = ins.rows[0]!;
          } catch (err) {
            await revokeMessageAttachmentGrants(config, b.senderUserId, allocatedId);
            throw err;
          }
        } else {
          const ins = await db.query<MessageRow>(
            `INSERT INTO msg_messages
               (conversation_id, sender_user_id, sender_display_name, body, mentions, attachments, card, card_key)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8)
             RETURNING *`,
            [
              b.conversationId,
              b.senderUserId,
              b.senderDisplayName,
              b.body,
              JSON.stringify(boundMentions),
              JSON.stringify(boundAttachments),
              JSON.stringify(boundCard),
              b.cardKey,
            ]
          );
          msg = ins.rows[0]!;
        }
        for (const m of boundMentions) {
          await db.query(
            `INSERT INTO msg_message_mentions
               (message_id, conversation_id, resource_provider, resource_type, resource_id, resource_version_id, resource_label)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [msg.id, b.conversationId, m.provider, m.type, m.id, m.versionId ?? null, m.label ?? null]
          );
        }
        await db.query(
          `UPDATE msg_conversations
           SET last_message_preview = $2, last_message_seq = $3, last_message_at = $4, updated_at = now()
           WHERE id = $1`,
          [b.conversationId, preview, msg.seq, msg.created_at]
        );
        const mapped = mapMessageRow(msg);
        await incrementMemberUnreadCounters(db, {
          conversationId: b.conversationId,
          senderUserId: b.senderUserId,
          messageSeq: mapped.seq,
          mentions: boundMentions,
        });
        const summary = buildConversationPatchSummary({
          message: mapped,
          previewText: preview,
          mentions: boundMentions,
        });
        const streamEvent = {
          type: 'message.created' as const,
          conversationId: b.conversationId,
          message: mapped,
          summary,
        };
        const outboxSeq = await insertOutboxStreamEvent(db, {
          eventType: 'message.card_created',
          conversationId: b.conversationId,
          actorId: b.senderUserId,
          projectId: convProjectId,
          resource: { v: 1, type: 'message', id: mapped.id, provider: 'system.message' },
          payload: { cardKey: b.cardKey },
          streamEvent,
        });
        return { found: true as const, updated: false, message: mapped, streamEvent, outboxSeq };
      });

      if (!outcome.found) {
        return sendError(reply, 404, 'NOT_FOUND', 'Conversation not found', request.id);
      }
      if ('grantDenied' in outcome && outcome.grantDenied) {
        return sendError(
          reply,
          outcome.grantDenied.statusCode,
          outcome.grantDenied.code,
          outcome.grantDenied.message,
          request.id
        );
      }
      eventBus.publish(outcome.streamEvent, outcome.outboxSeq);
      return reply.code(outcome.updated ? 200 : 201).send({
        messageId: outcome.message.id,
        updated: outcome.updated,
      });
    }
  );
}
