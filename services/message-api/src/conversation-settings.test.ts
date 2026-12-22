import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { messageCsrfToken, sha256Hex } from './auth/session.js';
import type { MessageApiConfig } from './config/env.js';

const ORIGIN = 'http://127.0.0.1:5179';
const OWNER_TOKEN = 'owner-session-token-0123456789abcdef';
const MEMBER_TOKEN = 'member-session-token-0123456789abcdef';

const TEST_CONFIG: MessageApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3005,
  databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
  platformApiInternalUrl: 'http://platform-api:3001',
  serviceId: 'system.message',
  serviceSecret: 'dev-message-service-secret',
  providerToken: 'dev-message-service-secret',
  appId: 'system.message',
  audienceOrigin: ORIGIN,
  sessionCookieName: 'swhi_message_session',
  trustedOrigins: [ORIGIN],
  statusRevalidateMs: 60_000,
};

const OWNER_CSRF = messageCsrfToken(OWNER_TOKEN, TEST_CONFIG);
const MEMBER_CSRF = messageCsrfToken(MEMBER_TOKEN, TEST_CONFIG);

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';
const GROUP_CONV_ID = '33333333-3333-4333-8333-333333333333';
const TARGET_CONV_ID = '33333333-3333-4333-8333-333333333339';

function makePlatformClient(): PlatformAuthClient {
  return {
    redeemLaunchTicket: vi.fn(async () => null),
    checkBusinessSessionStatus: vi.fn(async () => ({
      status: 'active' as const,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    })),
  };
}

function makeStatefulPool() {
  const sessions = [
    {
      id: 'sess-owner',
      token_hash: sha256Hex(OWNER_TOKEN),
      platform_business_session_id: '77777777-7777-4777-8777-777777777771',
      user_id: OWNER_ID,
      user_login: 'owner_user',
      user_display_name: '水工设总',
      user_roles: ['employee'],
      expires_at: new Date(Date.now() + 3600_000),
      last_verified_at: new Date(),
    },
    {
      id: 'sess-member',
      token_hash: sha256Hex(MEMBER_TOKEN),
      platform_business_session_id: '77777777-7777-4777-8777-777777777772',
      user_id: MEMBER_ID,
      user_login: 'member_user',
      user_display_name: '结构李工',
      user_roles: ['employee'],
      expires_at: new Date(Date.now() + 3600_000),
      last_verified_at: new Date(),
    },
  ];

  const conversations: Array<Record<string, unknown>> = [
    {
      id: GROUP_CONV_ID,
      kind: 'project',
      title: '青溪水库协同群',
      project_id: 'QX-2026',
      announcement: null,
      announcement_updated_at: null,
      last_message_seq: 0,
      last_message_preview: null,
      created_at: new Date('2026-12-22T08:00:00.000Z'),
      updated_at: new Date('2026-12-22T08:00:00.000Z'),
    },
    {
      id: TARGET_CONV_ID,
      kind: 'group',
      title: '地质复核小组',
      project_id: null,
      announcement: null,
      announcement_updated_at: null,
      last_message_seq: 0,
      last_message_preview: null,
      created_at: new Date('2026-12-22T08:00:00.000Z'),
      updated_at: new Date('2026-12-22T08:00:00.000Z'),
    },
  ];

  const members: Array<{
    conversation_id: string;
    user_id: string;
    role: 'owner' | 'member';
    notify_level: 'all' | 'mentions' | 'none';
    pinned_at: Date | null;
    archived_at: Date | null;
  }> = [
    {
      conversation_id: GROUP_CONV_ID,
      user_id: OWNER_ID,
      role: 'owner',
      notify_level: 'all',
      pinned_at: null,
      archived_at: null,
    },
    {
      conversation_id: GROUP_CONV_ID,
      user_id: MEMBER_ID,
      role: 'member',
      notify_level: 'all',
      pinned_at: null,
      archived_at: null,
    },
    {
      conversation_id: TARGET_CONV_ID,
      user_id: OWNER_ID,
      role: 'owner',
      notify_level: 'all',
      pinned_at: null,
      archived_at: null,
    },
  ];

  const messages: Array<Record<string, unknown>> = [];

  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM msg_business_sessions')) {
        const found = sessions.find((s) => s.token_hash === params[0]);
        return { rows: found ? [found] : [] };
      }

      if (sql.includes('UPDATE msg_conversation_members') && sql.includes('RETURNING notify_level')) {
        const m = members.find(
          (x) => x.conversation_id === params[0] && x.user_id === params[1]
        );
        if (!m) return { rows: [] };
        if (params[2] === true) m.pinned_at = m.pinned_at ?? new Date();
        else if (params[2] === false) m.pinned_at = null;
        if (params[3] === true) m.archived_at = m.archived_at ?? new Date();
        else if (params[3] === false) m.archived_at = null;
        if (typeof params[4] === 'string') {
          m.notify_level = params[4] as 'all' | 'mentions' | 'none';
        }
        return { rows: [m] };
      }

      if (sql.includes('SELECT c.kind, cm.role')) {
        const c = conversations.find((x) => x.id === params[0]);
        const m = members.find((x) => x.conversation_id === params[0] && x.user_id === params[1]);
        if (!c || !m) return { rows: [] };
        return { rows: [{ kind: c.kind, role: m.role }] };
      }

      if (sql.includes('UPDATE msg_conversations') && sql.includes('announcement = CASE')) {
        const c = conversations.find((x) => x.id === params[0]);
        if (!c) return { rows: [] };
        if (typeof params[1] === 'string') c.title = params[1];
        if (params[2] === true) {
          c.announcement = params[3] ?? null;
          c.announcement_updated_at = params[3] ? new Date() : null;
        }
        c.updated_at = new Date();
        return { rows: [c] };
      }

      if (sql.includes('SELECT c.project_id, c.kind, cm.role')) {
        const c = conversations.find((x) => x.id === params[0]);
        const m = members.find((x) => x.conversation_id === params[0] && x.user_id === params[1]);
        if (!c || !m) return { rows: [] };
        return { rows: [{ project_id: c.project_id, kind: c.kind, role: m.role }] };
      }

      if (sql.includes('INSERT INTO msg_messages')) {
        const seq = messages.length + 1;
        const id = `44444444-4444-4444-8444-${String(seq).padStart(12, '0')}`;
        const hasForwardedFrom = sql.includes('forwarded_from');
        const row: Record<string, unknown> = hasForwardedFrom
          ? {
              id,
              seq,
              conversation_id: params[0],
              sender_user_id: params[1],
              sender_display_name: params[2],
              body: params[3],
              segments: params[4] ? JSON.parse(String(params[4])) : null,
              mentions: JSON.parse(String(params[5])),
              attachments: JSON.parse(String(params[6])),
              card: params[7] ? JSON.parse(String(params[7])) : null,
              forwarded_from: params[8] ? JSON.parse(String(params[8])) : null,
              sender_kind: 'user',
              status: 'complete',
              linked_task_id: null,
              client_message_id: null,
              created_at: new Date(),
            }
          : sql.includes('reply_to_message_id')
            ? {
                id,
                seq,
                conversation_id: params[0],
                sender_user_id: params[1],
                sender_display_name: params[2],
                body: params[3],
                segments: params[4] ? JSON.parse(String(params[4])) : null,
                mentions: JSON.parse(String(params[5])),
                attachments: JSON.parse(String(params[6])),
                reply_to_message_id: params[7] ?? null,
                client_message_id: params[8] ?? null,
                sender_kind: 'user',
                status: 'complete',
                linked_task_id: null,
                created_at: new Date(),
              }
            : {
                id,
                seq,
                conversation_id: params[0],
                sender_user_id: params[1],
                sender_display_name: params[2],
                body: params[3],
                segments: params[4] ? JSON.parse(String(params[4])) : null,
                mentions: [],
                attachments: [],
                sender_kind: 'user',
                status: 'complete',
                linked_task_id: null,
                client_message_id: null,
                created_at: new Date(),
              };
        messages.push(row);
        const conv = conversations.find((c) => c.id === row.conversation_id);
        if (conv) conv.last_message_seq = seq;
        return { rows: [row] };
      }

      if (sql.includes('SELECT m.*, c.kind AS conv_kind')) {
        const msg = messages.find((x) => x.id === params[0]);
        if (!msg) return { rows: [] };
        const conv = conversations.find((c) => c.id === msg.conversation_id);
        const mem = members.find(
          (m) => m.conversation_id === msg.conversation_id && m.user_id === params[1]
        );
        if (!conv || !mem) return { rows: [] };
        return {
          rows: [
            {
              ...msg,
              conv_kind: conv.kind,
              conv_last_seq: conv.last_message_seq,
              member_role: mem.role,
            },
          ],
        };
      }

      if (sql.includes('UPDATE msg_messages') && sql.includes('edited_at = now()')) {
        const msg = messages.find((x) => x.id === params[0]);
        if (!msg) return { rows: [] };
        msg.body = params[1];
        msg.segments = params[2] ? JSON.parse(String(params[2])) : null;
        msg.mentions = JSON.parse(String(params[3]));
        msg.edited_at = new Date();
        return { rows: [msg] };
      }

      if (sql.includes('SELECT m.*, c.title AS conv_title')) {
        const ids = params[1] as string[];
        const found = messages
          .filter((m) => ids.includes(String(m.id)))
          .filter((m) =>
            members.some(
              (mem) => mem.conversation_id === m.conversation_id && mem.user_id === params[0]
            )
          )
          .map((m) => ({
            ...m,
            conv_title:
              String(conversations.find((c) => c.id === m.conversation_id)?.title ?? ''),
          }));
        return { rows: found };
      }

      if (sql.includes('SELECT cm.conversation_id, c.project_id')) {
        const targetIds = params[1] as string[];
        const found = members
          .filter((m) => m.user_id === params[0] && targetIds.includes(m.conversation_id))
          .map((m) => ({
            conversation_id: m.conversation_id,
            project_id:
              (conversations.find((c) => c.id === m.conversation_id)?.project_id as string | null) ??
              null,
          }));
        return { rows: found };
      }

      return { rows: [] };
    }),
  } as unknown as Pool;

  return { pool, messages, conversations, members };
}

describe('Phase 1 IM maturity & ADR-030 agent slots API', () => {
  const ownerHeaders = {
    origin: ORIGIN,
    cookie: `swhi_message_session=${OWNER_TOKEN}`,
    'x-csrf-token': OWNER_CSRF,
  };
  const memberHeaders = {
    origin: ORIGIN,
    cookie: `swhi_message_session=${MEMBER_TOKEN}`,
    'x-csrf-token': MEMBER_CSRF,
  };

  it('updates member pin/mute/archive settings and restricts group announcement to conversation owner', async () => {
    const { pool } = makeStatefulPool();
    const app = await buildApp({
      pool,
      config: { ...TEST_CONFIG },
      platformClient: makePlatformClient(),
      logger: false,
    });

    try {
      const setRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/conversations/${GROUP_CONV_ID}/settings`,
        headers: memberHeaders,
        payload: { pinned: true, notifyLevel: 'mentions', archived: true },
      });
      expect(setRes.statusCode).toBe(200);
      const settings = (setRes.json() as {
        settings: { notifyLevel: string; pinnedAt: string | null; archivedAt: string | null };
      }).settings;
      expect(settings.notifyLevel).toBe('mentions');
      expect(settings.pinnedAt).toBeTruthy();
      expect(settings.archivedAt).toBeTruthy();

      // Non-owner cannot publish group announcement -> 403
      const forbiddenInfo = await app.inject({
        method: 'PATCH',
        url: `/api/v1/conversations/${GROUP_CONV_ID}`,
        headers: memberHeaders,
        payload: { announcement: '本周五提交溢洪道施工图' },
      });
      expect(forbiddenInfo.statusCode).toBe(403);

      // Owner publishes announcement -> 200
      const ownerInfo = await app.inject({
        method: 'PATCH',
        url: `/api/v1/conversations/${GROUP_CONV_ID}`,
        headers: ownerHeaders,
        payload: { title: '青溪水库施工图群', announcement: '本周五提交溢洪道施工图' },
      });
      expect(ownerInfo.statusCode).toBe(200);
      const updatedConv = (ownerInfo.json() as {
        item: { title: string; announcement: string | null };
      }).item;
      expect(updatedConv.title).toBe('青溪水库施工图群');
      expect(updatedConv.announcement).toBe('本周五提交溢洪道施工图');
    } finally {
      await app.close();
    }
  });

  it('enforces @所有人 owner-only guard, 24h message editing, and cross-conversation batch forwarding', async () => {
    const { pool, messages } = makeStatefulPool();
    const app = await buildApp({
      pool,
      config: { ...TEST_CONFIG },
      platformClient: makePlatformClient(),
      logger: false,
    });

    try {
      // Non-owner attempting @所有人 -> 403 MENTION_ALL_OWNER_ONLY
      const memberAll = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${GROUP_CONV_ID}/messages`,
        headers: memberHeaders,
        payload: {
          body: '@所有人 请查收',
          mentions: [{ v: 1, type: 'user', id: 'all', provider: 'system.message', label: '所有人' }],
        },
      });
      expect(memberAll.statusCode).toBe(403);

      // Owner sending @所有人 + code segment -> 201 with senderKind='user' & status='complete'
      const ownerSend = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${GROUP_CONV_ID}/messages`,
        headers: ownerHeaders,
        payload: {
          body: '',
          segments: [
            {
              kind: 'resource',
              resource: { v: 1, type: 'user', id: 'all', provider: 'system.message', label: '所有人' },
            },
            { kind: 'text', text: ' 复核流量脚本：' },
            { kind: 'code', language: 'sql', code: 'SELECT max(flow_m3s) FROM flood_peaks;' },
          ],
        },
      });
      expect(ownerSend.statusCode).toBe(201);
      const createdMsg = (ownerSend.json() as {
        item: { id: string; senderKind: string; status: string };
      }).item;
      expect(createdMsg.senderKind).toBe('user');
      expect(createdMsg.status).toBe('complete');

      // Other member cannot edit owner's message -> 403
      const wrongEditor = await app.inject({
        method: 'PATCH',
        url: `/api/v1/messages/${createdMsg.id}`,
        headers: memberHeaders,
        payload: { body: '篡改消息' },
      });
      expect(wrongEditor.statusCode).toBe(403);

      // Owner edits within 24h -> 200 with editedAt
      const editRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/messages/${createdMsg.id}`,
        headers: ownerHeaders,
        payload: { body: '已更新：请按 100 年一遇洪峰校核' },
      });
      expect(editRes.statusCode).toBe(200);
      const editedItem = (editRes.json() as { item: { body: string; editedAt?: string } }).item;
      expect(editedItem.body).toContain('100 年一遇洪峰');
      expect(editedItem.editedAt).toBeTruthy();

      // Expired >24h edit window -> 400 EDIT_WINDOW_EXPIRED
      messages[0]!.created_at = new Date(Date.now() - 26 * 3600_000);
      const expiredEdit = await app.inject({
        method: 'PATCH',
        url: `/api/v1/messages/${createdMsg.id}`,
        headers: ownerHeaders,
        payload: { body: '超时编辑' },
      });
      expect(expiredEdit.statusCode).toBe(400);

      // Forward message + comment to TARGET_CONV_ID (where owner is member; member is NOT member)
      const unauthorizedForward = await app.inject({
        method: 'POST',
        url: '/api/v1/messages/forward',
        headers: memberHeaders,
        payload: {
          messageIds: [createdMsg.id],
          targetConversationIds: [TARGET_CONV_ID],
        },
      });
      expect(unauthorizedForward.statusCode).toBe(403);

      const forwardRes = await app.inject({
        method: 'POST',
        url: '/api/v1/messages/forward',
        headers: ownerHeaders,
        payload: {
          messageIds: [createdMsg.id],
          targetConversationIds: [TARGET_CONV_ID],
          comment: '请地质组同步核对',
        },
      });
      expect(forwardRes.statusCode).toBe(201);
      const fwdBody = forwardRes.json() as {
        items: Array<{
          conversationId: string;
          body: string;
          forwardedFrom?: { senderDisplayName: string; conversationTitle?: string };
        }>;
        targetCount: number;
      };
      expect(fwdBody.targetCount).toBe(1);
      expect(fwdBody.items).toHaveLength(2);
      expect(fwdBody.items[0]!.forwardedFrom?.senderDisplayName).toBe('水工设总');
      expect(fwdBody.items[1]!.body).toBe('请地质组同步核对');
    } finally {
      await app.close();
    }
  });
});
