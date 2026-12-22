import {
  BusinessResourceRefSchema,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { MessageApiConfig } from '../config/env.js';
import { requireProviderAuth } from './internal-collab.js';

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

export function registerInternalCollabSearchRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 1. Internal collaboration search (conversations & messages scoped to actor membership)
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

  // 2. Internal collaboration resolve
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
        const res = await pool.query<{
          id: string;
          conversation_id: string;
          body: string;
          sender_display_name: string;
        }>(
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
