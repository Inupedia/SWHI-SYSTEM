import {
  ConversationAssetKindSchema,
  type AggregatedAssetItem,
  type BusinessResourceRef,
  type ConversationKind,
  type FileRef,
  type GlobalMessageSearchHit,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import { toIso } from './message-helpers.js';

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const HTTP_URL_RE =
  /https?:\/\/[^\s<>"'`()（）[\]【】{}，。、；：！？\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+/gi;

/**
 * Extracts normalized, strictly validated `http:` / `https:` URLs from message text.
 * Rejects malformed URLs and non-HTTP schemes (`javascript:`, `data:`, etc.).
 */
export function extractSafeHttpUrls(text: string): Array<{ url: string; host: string }> {
  if (!text) return [];
  const matches = text.match(HTTP_URL_RE);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: Array<{ url: string; host: string }> = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?。，；：！？]+$/, '');
    if (!cleaned || cleaned.length > 2048) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const normalized = parsed.toString();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      out.push({ url: normalized, host: parsed.host });
    } catch {
      // ignore invalid URL token
    }
  }
  return out;
}

interface GlobalSearchRow {
  id: string;
  seq: string | number;
  conversation_id: string;
  conversation_title: string;
  conversation_kind: ConversationKind;
  sender_user_id: string;
  sender_display_name: string;
  body: string;
  attachments: FileRef[] | null;
  linked_task_id: string | null;
  created_at: Date | string;
}

interface AssetMessageRow {
  id: string;
  seq: string | number;
  conversation_id: string;
  conversation_title: string;
  sender_display_name: string;
  body: string;
  attachments: FileRef[] | null;
  mentions: BusinessResourceRef[] | null;
  linked_task_id: string | null;
  created_at: Date | string;
}

function fileRefStableKey(att: FileRef): string {
  return att.revision.mode === 'pinned'
    ? `${att.resourceId}@${att.revision.versionId}`
    : `${att.resourceId}@latest`;
}

export function registerSearchAndAssetRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 1. Cross-conversation global full-text search (strictly scoped by membership & visible_from_seq)
  typedApp.get(
    '/api/v1/search/messages',
    {
      schema: {
        querystring: z.object({
          q: z.string().trim().min(1).max(120),
          conversationId: z.string().uuid().optional(),
          senderUserId: z.string().uuid().optional(),
          onlyWithAttachments: z
            .enum(['true', 'false', '1', '0'])
            .transform((v) => v === 'true' || v === '1')
            .optional(),
          limit: z.coerce.number().int().min(1).max(50).default(30),
        }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
      if (!session) return;

      const { q, conversationId, senderUserId, onlyWithAttachments, limit } = request.query;
      const like = `%${escapeLike(q)}%`;
      const params: unknown[] = [session.userId, like];
      const filters: string[] = [];

      if (conversationId) {
        params.push(conversationId);
        filters.push(`m.conversation_id = $${params.length}`);
      }
      if (senderUserId) {
        params.push(senderUserId);
        filters.push(`m.sender_user_id = $${params.length}`);
      }
      if (onlyWithAttachments) {
        filters.push(`jsonb_array_length(COALESCE(m.attachments, '[]'::jsonb)) > 0`);
      }

      params.push(limit + 1);
      const extraClause = filters.length > 0 ? `AND ${filters.join(' AND ')}` : '';
      const res = await pool.query<GlobalSearchRow>(
        `SELECT m.id, m.seq, m.conversation_id, c.title AS conversation_title,
                c.kind AS conversation_kind, m.sender_user_id, m.sender_display_name,
                m.body, m.attachments, m.linked_task_id, m.created_at
         FROM msg_messages m
         INNER JOIN msg_conversations c ON c.id = m.conversation_id
         INNER JOIN msg_conversation_members cm
           ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
         WHERE m.recalled_at IS NULL
           AND m.seq >= COALESCE(cm.visible_from_seq, 0)
           AND (
             m.body ILIKE $2 ESCAPE '\\'
             OR m.sender_display_name ILIKE $2 ESCAPE '\\'
             OR c.title ILIKE $2 ESCAPE '\\'
           )
           ${extraClause}
         ORDER BY m.created_at DESC, m.seq DESC
         LIMIT $${params.length}`,
        params
      );

      const hasMore = res.rows.length > limit;
      const sliced = hasMore ? res.rows.slice(0, limit) : res.rows;
      const items: GlobalMessageSearchHit[] = sliced.map((r) => ({
        messageId: r.id,
        seq: Number(r.seq),
        conversationId: r.conversation_id,
        conversationTitle: r.conversation_title,
        conversationKind: r.conversation_kind,
        senderUserId: r.sender_user_id,
        senderDisplayName: r.sender_display_name,
        body: r.body,
        hasAttachments: Array.isArray(r.attachments) && r.attachments.length > 0,
        linkedTaskId: r.linked_task_id ?? null,
        createdAt: toIso(r.created_at),
      }));

      return reply.code(200).send({ items, hasMore });
    }
  );

  // 2. Aggregated files / links / tasks view across authorized conversations
  typedApp.get(
    '/api/v1/assets',
    {
      schema: {
        querystring: z.object({
          kind: ConversationAssetKindSchema,
          conversationId: z.string().uuid().optional(),
          q: z.string().trim().max(120).optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
      if (!session) return;

      const { kind, conversationId, q, limit } = request.query;
      const qLower = q?.trim().toLowerCase() ?? '';
      const params: unknown[] = [session.userId];
      let convClause = '';
      if (conversationId) {
        params.push(conversationId);
        convClause = `AND m.conversation_id = $${params.length}`;
      }

      const kindPredicate =
        kind === 'files'
          ? `jsonb_array_length(COALESCE(m.attachments, '[]'::jsonb)) > 0`
          : kind === 'links'
            ? `m.body ~* 'https?://'`
            : `(m.linked_task_id IS NOT NULL OR EXISTS (
                 SELECT 1 FROM msg_message_mentions mmn
                 WHERE mmn.message_id = m.id AND mmn.resource_type = 'task'
               ))`;

      const fetchLimit = Math.min(200, Math.max(limit * 2, 60));
      params.push(fetchLimit);

      const res = await pool.query<AssetMessageRow>(
        `SELECT m.id, m.seq, m.conversation_id, c.title AS conversation_title,
                m.sender_display_name, m.body, m.attachments, m.mentions,
                m.linked_task_id, m.created_at
         FROM msg_messages m
         INNER JOIN msg_conversations c ON c.id = m.conversation_id
         INNER JOIN msg_conversation_members cm
           ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
         WHERE m.recalled_at IS NULL
           AND m.seq >= COALESCE(cm.visible_from_seq, 0)
           AND ${kindPredicate}
           ${convClause}
         ORDER BY m.created_at DESC, m.seq DESC
         LIMIT $${params.length}`,
        params
      );

      const items: AggregatedAssetItem[] = [];
      for (const row of res.rows) {
        if (items.length >= limit) break;
        const createdAt = toIso(row.created_at);
        const seq = Number(row.seq);
        const snippet = row.body.replace(/\s+/g, ' ').trim().slice(0, 200);

        if (kind === 'files') {
          const atts = Array.isArray(row.attachments) ? row.attachments : [];
          for (const att of atts) {
            if (items.length >= limit) break;
            if (qLower) {
              const hay = `${row.conversation_title} ${row.sender_display_name} ${snippet} ${att.resourceId}`.toLowerCase();
              if (!hay.includes(qLower)) continue;
            }
            items.push({
              kind: 'file',
              id: `${row.id}:${fileRefStableKey(att)}`,
              messageId: row.id,
              seq,
              conversationId: row.conversation_id,
              conversationTitle: row.conversation_title,
              senderDisplayName: row.sender_display_name,
              createdAt,
              file: att,
            });
          }
          continue;
        }

        if (kind === 'links') {
          const urls = extractSafeHttpUrls(row.body);
          for (const entry of urls) {
            if (items.length >= limit) break;
            if (qLower) {
              const hay = `${entry.url} ${entry.host} ${snippet} ${row.conversation_title} ${row.sender_display_name}`.toLowerCase();
              if (!hay.includes(qLower)) continue;
            }
            items.push({
              kind: 'link',
              id: `${row.id}:${entry.url.slice(0, 180)}`,
              messageId: row.id,
              seq,
              conversationId: row.conversation_id,
              conversationTitle: row.conversation_title,
              senderDisplayName: row.sender_display_name,
              createdAt,
              url: entry.url,
              host: entry.host,
              snippet: snippet || entry.url.slice(0, 120),
            });
          }
          continue;
        }

        // kind === 'tasks'
        const seenTaskIds = new Set<string>();
        const pushTask = (task: {
          taskId: string;
          provider: string;
          title: string;
          route?: string;
        }) => {
          if (items.length >= limit || seenTaskIds.has(task.taskId)) return;
          if (qLower) {
            const hay = `${task.title} ${snippet} ${row.conversation_title} ${row.sender_display_name} ${task.taskId}`.toLowerCase();
            if (!hay.includes(qLower)) return;
          }
          seenTaskIds.add(task.taskId);
          items.push({
            kind: 'task',
            id: `${row.id}:${task.taskId}`,
            messageId: row.id,
            seq,
            conversationId: row.conversation_id,
            conversationTitle: row.conversation_title,
            senderDisplayName: row.sender_display_name,
            createdAt,
            taskId: task.taskId,
            provider: task.provider,
            title: task.title.slice(0, 200),
            snippet: snippet || task.title.slice(0, 200),
            ...(task.route ? { route: task.route } : {}),
          });
        };

        if (row.linked_task_id) {
          pushTask({
            taskId: row.linked_task_id,
            provider: 'system.collaboration',
            title: snippet.slice(0, 80) || '消息转化协作任务',
          });
        }
        const mentions = Array.isArray(row.mentions) ? row.mentions : [];
        for (const m of mentions) {
          if (m.type !== 'task') continue;
          pushTask({
            taskId: m.id,
            provider: m.provider,
            title: m.label || `任务 ${m.id.slice(0, 8)}`,
            ...(m.route ? { route: m.route } : {}),
          });
        }
      }

      return reply.code(200).send({ items });
    }
  );
}
