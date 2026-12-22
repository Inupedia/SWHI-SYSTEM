import { timingSafeEqual } from 'node:crypto';
import {
  BusinessResourceRefSchema,
  FileRefSchema,
  MessageCardSchema,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import {
  authorizeAndGrantMessageAttachments,
  resolveNextJoinVisibleSeq,
  syncConversationMembersToFileApi,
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
  senderDisplayName: z.string().trim().min(1).max(120),
  cardKey: z.string().trim().min(1).max(160),
  body: z.string().max(4000),
  card: MessageCardSchema,
  attachments: z.array(FileRefSchema).max(20).default([]),
  mentions: z.array(BusinessResourceRefSchema).max(30).default([]),
});

const InternalActorSchema = z.object({
  userId: z.string().uuid(),
  login: z.string().trim().max(120).optional(),
  roles: z.array(z.string().trim().max(80)).max(16).optional(),
});

const InternalSearchBodySchema = z.object({
  actor: InternalActorSchema,
  query: z.string().max(200).default(''),
  projectId: z.string().trim().max(128).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

const InternalResolveBodySchema = z.object({
  actor: InternalActorSchema,
  refs: z.array(BusinessResourceRefSchema).max(100),
});

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function registerInternalCollabRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  eventBus: MessageEventBus
): void {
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
        return { conversationId: conv.id, created, addedUsers, joinVisibleSeq };
      });

      if (result.addedUsers.length > 0) {
        await syncConversationMembersToFileApi(
          config,
          result.conversationId,
          result.addedUsers.map((userId) => ({
            userId,
            visibleFromSeq: result.joinVisibleSeq,
            active: true,
          }))
        );
      }

      for (const uid of result.addedUsers) {
        eventBus.publish({ type: 'member.added', conversationId: result.conversationId, userId: uid });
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
          if (b.attachments.length > 0 && config.fileApi) {
            const granted = await authorizeAndGrantMessageAttachments({
              db,
              config,
              actor: { userId: b.senderUserId, login: b.senderDisplayName },
              conversationId: b.conversationId,
              projectId: convProjectId,
              messageId: existing.rows[0].id,
              messageSeq: Number(existing.rows[0].seq),
              attachments: b.attachments,
            });
            if (granted.ok) mergedAttachments = granted.pinnedAttachments;
          }
          const upd = await db.query<MessageRow>(
            `UPDATE msg_messages
             SET body = $2, card = $3::jsonb, attachments = $4::jsonb
             WHERE id = $1
             RETURNING *`,
            [existing.rows[0].id, b.body, JSON.stringify(b.card), JSON.stringify(mergedAttachments)]
          );
          await db.query(
            `UPDATE msg_conversations SET last_message_preview = $2, updated_at = now() WHERE id = $1`,
            [b.conversationId, preview]
          );
          return { found: true as const, updated: true, message: mapMessageRow(upd.rows[0]!) };
        }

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
            JSON.stringify(b.mentions),
            JSON.stringify(b.attachments),
            JSON.stringify(b.card),
            b.cardKey,
          ]
        );
        const msg = ins.rows[0]!;
        if (b.attachments.length > 0 && config.fileApi) {
          await authorizeAndGrantMessageAttachments({
            db,
            config,
            actor: { userId: b.senderUserId, login: b.senderDisplayName },
            conversationId: b.conversationId,
            projectId: convProjectId,
            messageId: msg.id,
            messageSeq: Number(msg.seq),
            attachments: b.attachments,
          });
        }
        for (const m of b.mentions) {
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
        return { found: true as const, updated: false, message: mapMessageRow(msg) };
      });

      if (!outcome.found) {
        return sendError(reply, 404, 'NOT_FOUND', 'Conversation not found', request.id);
      }
      eventBus.publish({
        type: outcome.updated ? 'message.updated' : 'message.created',
        conversationId: b.conversationId,
        message: outcome.message,
      });
      return reply.code(outcome.updated ? 200 : 201).send({
        messageId: outcome.message.id,
        updated: outcome.updated,
      });
    }
  );

  // 3. Internal collaboration search (conversations & messages scoped to actor membership)
  typedApp.post(
    '/api/v1/internal/collaboration/search',
    { schema: { body: InternalSearchBodySchema } },
    async (request, reply) => {
      if (!requireProviderAuth(request, reply, config)) return;
      const { actor, query, projectId, limit } = request.body;
      const q = query.trim();
      const likePattern = q ? `%${escapeLike(q)}%` : '%';
      const items: ResolvedBusinessResource[] = [];

      const convParams: unknown[] = [actor.userId, likePattern];
      let convProjectClause = '';
      if (projectId) {
        convParams.push(projectId);
        convProjectClause = `AND c.project_id = $${convParams.length}`;
      }
      convParams.push(limit);
      const convRes = await pool.query<{
        id: string;
        kind: string;
        title: string;
        project_id: string | null;
        updated_at: Date;
      }>(
        `SELECT c.id, c.kind, c.title, c.project_id, c.updated_at
         FROM msg_conversations c
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $1
         WHERE (c.title ILIKE $2 ESCAPE '\\' OR COALESCE(c.project_id, '') ILIKE $2 ESCAPE '\\')
           ${convProjectClause}
         ORDER BY c.updated_at DESC
         LIMIT $${convParams.length}`,
        convParams
      );
      for (const c of convRes.rows) {
        items.push({
          ref: {
            v: 1,
            type: 'conversation',
            id: c.id,
            provider: 'system.message',
            ...(c.project_id ? { projectId: c.project_id } : {}),
            label: c.title,
            route: `/conversations/${encodeURIComponent(c.id)}`,
          },
          title: c.title,
          subtitle: c.project_id ? `项目群 · ${c.project_id}` : `会话 · ${c.kind}`,
          status: 'available',
          icon: 'icon:message',
          updatedAt: c.updated_at.toISOString(),
          actions: [{ id: 'open', label: '打开会话', kind: 'open' }],
        });
      }

      if (q && items.length < limit) {
        const msgParams: unknown[] = [actor.userId, likePattern, limit - items.length];
        const msgRes = await pool.query<{
          id: string;
          conversation_id: string;
          conv_title: string;
          sender_display_name: string;
          body: string;
          created_at: Date;
        }>(
          `SELECT m.id, m.conversation_id, c.title AS conv_title, m.sender_display_name, m.body, m.created_at
           FROM msg_messages m
           INNER JOIN msg_conversations c ON c.id = m.conversation_id
           INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
           WHERE m.recalled_at IS NULL
             AND m.seq >= COALESCE(cm.visible_from_seq, 0)
             AND m.body ILIKE $2 ESCAPE '\\'
           ORDER BY m.created_at DESC
           LIMIT $3`,
          msgParams
        );
        for (const m of msgRes.rows) {
          items.push({
            ref: {
              v: 1,
              type: 'message',
              id: m.id,
              provider: 'system.message',
              label: m.body.slice(0, 60),
              route: `/conversations/${encodeURIComponent(m.conversation_id)}?msg=${encodeURIComponent(m.id)}`,
            },
            title: m.body.slice(0, 80) || '消息',
            subtitle: `${m.conv_title} · ${m.sender_display_name}`,
            status: 'available',
            icon: 'icon:message',
            updatedAt: m.created_at.toISOString(),
            actions: [{ id: 'open', label: '定位消息', kind: 'open' }],
          });
        }
      }

      return reply.code(200).send({ items: items.slice(0, limit) });
    }
  );

  // 4. Internal collaboration resolve
  typedApp.post(
    '/api/v1/internal/collaboration/resolve',
    { schema: { body: InternalResolveBodySchema } },
    async (request, reply) => {
      if (!requireProviderAuth(request, reply, config)) return;
      const { actor, refs } = request.body;
      const convIds = refs.filter((r) => r.type === 'conversation').map((r) => r.id);
      const msgIds = refs.filter((r) => r.type === 'message').map((r) => r.id);

      const convMap = new Map<string, ResolvedBusinessResource>();
      if (convIds.length > 0) {
        const res = await pool.query<{ id: string; title: string; project_id: string | null }>(
          `SELECT c.id, c.title, c.project_id
           FROM msg_conversations c
           INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $1
           WHERE c.id::text = ANY($2::text[])`,
          [actor.userId, convIds]
        );
        for (const c of res.rows) {
          convMap.set(c.id, {
            ref: {
              v: 1,
              type: 'conversation',
              id: c.id,
              provider: 'system.message',
              ...(c.project_id ? { projectId: c.project_id } : {}),
              label: c.title,
              route: `/conversations/${encodeURIComponent(c.id)}`,
            },
            title: c.title,
            subtitle: c.project_id ? `项目群 · ${c.project_id}` : '会话',
            status: 'available',
            icon: 'icon:message',
            actions: [{ id: 'open', label: '打开会话', kind: 'open' }],
          });
        }
      }

      const msgMap = new Map<string, ResolvedBusinessResource>();
      if (msgIds.length > 0) {
        const res = await pool.query<{ id: string; conversation_id: string; body: string; sender_display_name: string }>(
          `SELECT m.id, m.conversation_id, m.body, m.sender_display_name
           FROM msg_messages m
           INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
           WHERE m.id::text = ANY($2::text[])
             AND m.recalled_at IS NULL
             AND m.seq >= COALESCE(cm.visible_from_seq, 0)`,
          [actor.userId, msgIds]
        );
        for (const m of res.rows) {
          msgMap.set(m.id, {
            ref: {
              v: 1,
              type: 'message',
              id: m.id,
              provider: 'system.message',
              label: m.body.slice(0, 60),
              route: `/conversations/${encodeURIComponent(m.conversation_id)}?msg=${encodeURIComponent(m.id)}`,
            },
            title: m.body.slice(0, 80) || '消息',
            subtitle: m.sender_display_name,
            status: 'available',
            icon: 'icon:message',
            actions: [{ id: 'open', label: '定位消息', kind: 'open' }],
          });
        }
      }

      const items = refs.map((ref) => {
        if (ref.type === 'conversation' && convMap.has(ref.id)) return convMap.get(ref.id)!;
        if (ref.type === 'message' && msgMap.has(ref.id)) return msgMap.get(ref.id)!;
        return {
          ref,
          title: ref.label || `${ref.type}:${ref.id}`,
          subtitle: 'system.message',
          status: 'not_found' as const,
          actions: [],
        };
      });
      return reply.code(200).send({ items });
    }
  );
}
