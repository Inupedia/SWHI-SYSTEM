import type { TodoItem, WidgetListData, WidgetMetricData } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { MessageApiConfig } from '../config/env.js';
import { requireProviderAuth } from './internal-collab.js';
import { toIso } from './message-helpers.js';

const TodoProviderBodySchema = z.object({
  appId: z.string().max(64).optional(),
  providerId: z.string().max(64).optional(),
  userId: z.string().uuid(),
  status: z.enum(['open', 'all']).default('open'),
});

const WidgetProviderBodySchema = z.object({
  appId: z.string().max(64).optional(),
  providerId: z.string().max(64).optional(),
  widgetId: z.string().max(129).optional(),
  userId: z.string().uuid(),
});

interface MentionRow {
  id: string;
  seq: string | number;
  conversation_id: string;
  conv_title: string;
  sender_display_name: string;
  body: string;
  created_at: Date | string;
  last_read_seq: string | number;
  mention_id: string;
}

export function registerProviderRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 1. Remote Todo Provider: unread @me & @all mentions
  typedApp.post(
    '/api/v1/internal/providers/todos',
    { schema: { body: TodoProviderBodySchema } },
    async (request, reply) => {
      if (!requireProviderAuth(request, reply, config)) return;
      const { userId, status } = request.body;
      const providerId =
        typeof request.body.providerId === 'string' &&
        /^[a-z][a-z0-9._-]{1,63}$/.test(request.body.providerId)
          ? request.body.providerId
          : 'system.message.mentions';

      const unreadClause = status === 'open' ? 'AND m.seq > cm.last_read_seq' : '';
      const res = await pool.query<MentionRow>(
        `SELECT DISTINCT ON (m.id, m.created_at)
                m.id, m.seq, m.conversation_id, c.title AS conv_title,
                m.sender_display_name, m.body, m.created_at,
                cm.last_read_seq, mmn.resource_id AS mention_id
         FROM msg_message_mentions mmn
         INNER JOIN msg_messages m ON m.id = mmn.message_id
         INNER JOIN msg_conversations c ON c.id = m.conversation_id
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
         WHERE mmn.resource_type = 'user'
           AND (mmn.resource_id = $1::text OR (mmn.resource_id = 'all' AND m.sender_user_id <> $1))
           AND m.recalled_at IS NULL
           AND m.seq >= COALESCE(cm.visible_from_seq, 0)
           AND cm.archived_at IS NULL
           AND COALESCE(cm.notify_level, 'all') <> 'none'
           ${unreadClause}
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 50`,
        [userId]
      );

      const items: TodoItem[] = res.rows.map((row) => {
        const isUnread = Number(row.seq) > Number(row.last_read_seq);
        const tag = row.mention_id === 'all' ? '@所有人' : '提及了你';
        return {
          id: `${providerId}:${row.id}`,
          providerId,
          appId: 'system.message',
          externalId: row.id,
          title: `${row.sender_display_name} 在「${row.conv_title}」${tag}`.slice(0, 120),
          summary: row.body.replace(/\s+/g, ' ').slice(0, 200) || '[消息提及]',
          status: isUnread ? 'pending' : 'completed',
          priority: row.mention_id === 'all' ? 'normal' : 'high',
          dueAt: null,
          sourceLabel: row.conv_title.slice(0, 60),
          deepLink: {
            appId: 'system.message',
            route: `/conversations/${encodeURIComponent(row.conversation_id)}?msg=${encodeURIComponent(row.id)}`,
          },
          updatedAt: toIso(row.created_at),
        };
      });

      return reply.code(200).send(items);
    }
  );

  // 2. Remote Widget Provider: effective unread metric (also drives Dock unread badge)
  typedApp.post(
    '/api/v1/internal/providers/widget-unread',
    { schema: { body: WidgetProviderBodySchema } },
    async (request, reply) => {
      if (!requireProviderAuth(request, reply, config)) return;
      const { userId } = request.body;

      const res = await pool.query<{
        unread_count: string | number;
        mention_count: string | number;
        notify_level: 'all' | 'mentions' | 'none' | null;
      }>(
        `SELECT
           (SELECT count(*) FROM msg_messages mm
            WHERE mm.conversation_id = c.id AND mm.recalled_at IS NULL AND mm.seq > cm.last_read_seq AND mm.seq >= COALESCE(cm.visible_from_seq, 0)) AS unread_count,
           (SELECT count(DISTINCT mm.id) FROM msg_message_mentions mmn
            INNER JOIN msg_messages mm ON mm.id = mmn.message_id
            WHERE mmn.conversation_id = c.id
              AND mmn.resource_type = 'user'
              AND (mmn.resource_id = $1::text OR (mmn.resource_id = 'all' AND mm.sender_user_id <> $1))
              AND mm.recalled_at IS NULL
              AND mm.seq > cm.last_read_seq
              AND mm.seq >= COALESCE(cm.visible_from_seq, 0)) AS mention_count,
           cm.notify_level
         FROM msg_conversations c
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = $1
         WHERE cm.archived_at IS NULL`,
        [userId]
      );

      let effectiveUnread = 0;
      let mentionUnread = 0;
      let unreadConvCount = 0;

      for (const row of res.rows) {
        const level = row.notify_level ?? 'all';
        if (level === 'none') continue;
        const unread = Number(row.unread_count ?? 0);
        const mentions = Number(row.mention_count ?? 0);
        mentionUnread += mentions;
        if (unread <= 0) continue;
        if (level === 'mentions' && mentions <= 0) continue;
        effectiveUnread += level === 'mentions' ? mentions : unread;
        unreadConvCount += 1;
      }

      const data: WidgetMetricData = {
        kind: 'metric',
        headline: '即时通讯未读',
        value: String(effectiveUnread),
        unit: '条未读',
        delta:
          mentionUnread > 0
            ? `${mentionUnread} 条 @我 待处理 · ${unreadConvCount} 个会话`
            : effectiveUnread > 0
              ? `分布在 ${unreadConvCount} 个活跃会话`
              : '全部会话已读',
        status: mentionUnread > 0 ? 'warning' : effectiveUnread > 0 ? 'neutral' : 'positive',
        secondaryMetrics: [
          {
            label: '未读 @我',
            value: `${mentionUnread} 条`,
            tone: mentionUnread > 0 ? 'warning' : 'positive',
          },
          {
            label: '待读会话',
            value: `${unreadConvCount} 个`,
            tone: unreadConvCount > 0 ? 'neutral' : 'positive',
          },
        ],
        action: {
          appId: 'system.message',
          route: mentionUnread > 0 ? '/mentions' : effectiveUnread > 0 ? '/unread' : '/',
        },
        updatedAt: new Date().toISOString(),
      };

      return reply.code(200).send(data);
    }
  );

  // 3. Remote Widget Provider: recent unread @mentions list
  typedApp.post(
    '/api/v1/internal/providers/widget-mentions',
    { schema: { body: WidgetProviderBodySchema } },
    async (request, reply) => {
      if (!requireProviderAuth(request, reply, config)) return;
      const { userId } = request.body;

      const res = await pool.query<MentionRow>(
        `SELECT DISTINCT ON (m.id, m.created_at)
                m.id, m.seq, m.conversation_id, c.title AS conv_title,
                m.sender_display_name, m.body, m.created_at,
                cm.last_read_seq, mmn.resource_id AS mention_id
         FROM msg_message_mentions mmn
         INNER JOIN msg_messages m ON m.id = mmn.message_id
         INNER JOIN msg_conversations c ON c.id = m.conversation_id
         INNER JOIN msg_conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = $1
         WHERE mmn.resource_type = 'user'
           AND (mmn.resource_id = $1::text OR (mmn.resource_id = 'all' AND m.sender_user_id <> $1))
           AND m.recalled_at IS NULL
           AND m.seq >= COALESCE(cm.visible_from_seq, 0)
           AND cm.archived_at IS NULL
           AND COALESCE(cm.notify_level, 'all') <> 'none'
           AND m.seq > cm.last_read_seq
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 6`,
        [userId]
      );

      const data: WidgetListData = {
        kind: 'list',
        heading: '提及与待回复',
        totalCount: res.rows.length,
        summary: res.rows.length > 0 ? `${res.rows.length} 条未读提及待处理` : '暂无未读 @我 消息',
        emptyText: '全部 @我 消息均已读',
        primaryAction: { appId: 'system.message', route: '/mentions' },
        items: res.rows.map((r) => ({
          id: r.id,
          title: `${r.sender_display_name}：${r.body.replace(/\s+/g, ' ').slice(0, 52) || '[附件/引用]'}`,
          subtitle: r.conv_title.slice(0, 80),
          badge: r.mention_id === 'all' ? '@所有人' : '@我',
          tone: 'warning',
          action: {
            appId: 'system.message',
            route: `/conversations/${encodeURIComponent(r.conversation_id)}?msg=${encodeURIComponent(r.id)}`,
          },
        })),
        updatedAt: new Date().toISOString(),
      };

      return reply.code(200).send(data);
    }
  );
}
