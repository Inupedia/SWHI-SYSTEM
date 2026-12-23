import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { messageCsrfToken, sha256Hex } from './auth/session.js';
import type { MessageApiConfig } from './config/env.js';

const ORIGIN = 'http://127.0.0.1:5179';
const SESSION_TOKEN = 'message-api-session-token-0123456789abcdef';
const TOKEN_HASH = sha256Hex(SESSION_TOKEN);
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
  fileApi: {
    internalUrl: 'http://file-api:3003',
    providerToken: 'file-provider-token-0123456789abcdef',
  },
};
const CSRF_TOKEN = messageCsrfToken(SESSION_TOKEN, TEST_CONFIG);
const USER_ID = '11111111-1111-4111-8111-111111111111';
const PEER_ID = '22222222-2222-4222-8222-222222222222';
const CONV_ID = '33333333-3333-4333-8333-333333333333';
const DIRECT_CONV_ID = '33333333-3333-4333-8333-333333333334';
const MSG_ID = '44444444-4444-4444-8444-444444444444';
const TASK_ID = '55555555-5555-4555-8555-555555555555';
const FILE_ID = '66666666-6666-4666-8666-666666666666';

function makeConfig(): MessageApiConfig {
  return { ...TEST_CONFIG };
}

function makeMockPlatformClient(): PlatformAuthClient {
  return {
    redeemLaunchTicket: vi.fn(async (ticket: string) =>
      ticket === 'valid-launch-ticket-0123456789'
        ? {
            businessSessionId: '77777777-7777-4777-8777-777777777777',
            sessionExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
            grantedCapabilities: ['theme:read', 'session:summary', 'files:pick', 'files:preview'],
            user: {
              id: USER_ID,
              login: 'hydraulic_lead',
              displayName: '水工设总',
              roles: ['employee'],
              status: 'active',
            },
          }
        : null
    ),
    checkBusinessSessionStatus: vi.fn(async () => ({
      status: 'active' as const,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    })),
    resolveCollaborationResources: vi.fn(async (_actor, refs) =>
      refs.map((ref) => ({
        ref: { ...ref, label: ref.id === PEER_ID ? '李工' : '水工设总' },
        title: ref.id === PEER_ID ? '李工' : '水工设总',
        status: 'available' as const,
        actions: [],
        metadata:
          ref.id === PEER_ID
            ? { avatar: { kind: 'waterline', version: 1, portrait: 'spring' } }
            : {},
      }))
    ),
    createCollaborationTask: vi.fn(async (_actor, input) => ({
      id: TASK_ID,
      title: input.title,
      description: input.description ?? '',
      status: 'open',
      priority: input.priority ?? 'normal',
      projectId: input.projectId ?? null,
      assigneeUserId: null,
      assigneeDisplayName: null,
      creatorUserId: USER_ID,
      dueAt: null,
      sourceRef: input.sourceRef ?? null,
      linkedResources: input.linkedResources ?? [],
      createdAt: '2026-12-20T09:05:00.000Z',
      updatedAt: '2026-12-20T09:05:00.000Z',
    })),
  };
}

function makeMockPool() {
  const sessions: Array<Record<string, unknown>> = [
    {
      id: 'sess-1',
      token_hash: TOKEN_HASH,
      platform_business_session_id: '77777777-7777-4777-8777-777777777777',
      user_id: USER_ID,
      user_login: 'hydraulic_lead',
      user_display_name: '水工设总',
      user_roles: ['employee'],
      expires_at: new Date(Date.now() + 3600_000),
      last_verified_at: new Date(),
    },
  ];
  const conversations: Array<Record<string, unknown>> = [];
  const members: Array<{ conversation_id: string; user_id: string; role: string }> = [];
  const messages: Array<Record<string, unknown>> = [];
  const mentions: Array<Record<string, unknown>> = [];
  const outbox: Array<Record<string, unknown>> = [];

  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('INSERT INTO msg_business_sessions')) {
        sessions.push({
          id: params[0],
          token_hash: params[1],
          platform_business_session_id: params[2],
          user_id: params[3],
          user_login: params[4],
          user_display_name: params[5],
          user_roles: JSON.parse(String(params[6])),
          expires_at: params[7],
          last_verified_at: new Date(),
        });
        return { rows: [] };
      }
      if (sql.includes('FROM msg_business_sessions')) {
        const found = sessions.find((s) => s.token_hash === params[0]);
        return { rows: found ? [found] : [] };
      }
      if (sql.includes('SELECT * FROM msg_conversations WHERE direct_pair_key = $1')) {
        const found = conversations.find((c) => c.direct_pair_key === params[0]);
        return { rows: found ? [found] : [] };
      }
      if (sql.includes('INSERT INTO msg_conversations')) {
        const row = {
          id: params[0] === 'direct' ? DIRECT_CONV_ID : CONV_ID,
          kind: params[0],
          title: params[1],
          project_id: params[2],
          created_by_user_id: params[3],
          direct_pair_key: params[4],
          created_at: new Date('2026-12-20T09:00:00.000Z'),
          updated_at: new Date('2026-12-20T09:00:00.000Z'),
        };
        conversations.push(row);
        return { rows: [row] };
      }
      if (sql.includes('INSERT INTO msg_conversation_members')) {
        const exists = members.some(
          (m) => m.conversation_id === params[0] && m.user_id === params[1]
        );
        if (!exists) {
          members.push({
            conversation_id: String(params[0]),
            user_id: String(params[1]),
            role: String(params[2] ?? 'member'),
          });
          return { rows: [{ user_id: params[1] }] };
        }
        return { rows: [] };
      }
      if (sql.includes('SELECT c.project_id')) {
        const isMember = members.some(
          (m) => m.conversation_id === params[0] && m.user_id === params[1]
        );
        return { rows: isMember ? [{ project_id: 'proj-ydjm' }] : [] };
      }
      if (sql.includes('FROM msg_messages m') && sql.includes('INNER JOIN msg_conversations c')) {
        const found = messages.find((m) => m.id === params[0]);
        if (!found) return { rows: [] };
        return {
          rows: [
            {
              ...found,
              project_id: 'proj-ydjm',
            },
          ],
        };
      }
      if (sql.includes('WHERE conversation_id = $1 AND sender_user_id = $2 AND client_message_id = $3')) {
        const found = messages.find(
          (m) => m.conversation_id === params[0] && m.client_message_id === params[2]
        );
        return { rows: found ? [found] : [] };
      }
      if (sql.includes('SELECT user_id, visible_from_seq FROM msg_conversation_members')) {
        return {
          rows: members
            .filter((m) => m.conversation_id === params[0])
            .map((m) => ({ user_id: m.user_id, visible_from_seq: 0 })),
        };
      }
      if (sql.includes("nextval(pg_get_serial_sequence('msg_messages', 'seq'))")) {
        return { rows: [{ seq: String(messages.length + 1) }] };
      }
      if (sql.includes('INSERT INTO msg_messages')) {
        const hasExplicitId = sql.includes('(id, seq, conversation_id,');
        const id =
          messages.length === 0
            ? MSG_ID
            : hasExplicitId
              ? String(params[0])
              : `44444444-4444-4444-8444-${String(messages.length + 1).padStart(12, '0')}`;
        const seq = hasExplicitId ? Number(params[1]) : messages.length + 1;
        const offset = hasExplicitId ? 2 : 0;
        const row = {
          id,
          seq,
          conversation_id: params[offset + 0],
          sender_user_id: params[offset + 1],
          sender_display_name: params[offset + 2],
          body: params[offset + 3],
          segments: params[offset + 4] ? JSON.parse(String(params[offset + 4])) : null,
          mentions: JSON.parse(String(params[offset + 5])),
          attachments: JSON.parse(String(params[offset + 6])),
          reply_to_message_id: params[offset + 7] ?? null,
          linked_task_id: null,
          client_message_id: params[offset + 8],
          created_at: new Date('2026-12-20T09:01:00.000Z'),
        };
        messages.push(row);
        return { rows: [row] };
      }
      if (sql.includes('INSERT INTO msg_message_mentions')) {
        mentions.push({ message_id: params[0], resource_type: params[3], resource_id: params[4] });
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO msg_event_outbox')) {
        const seq = outbox.length + 1;
        outbox.push({
          seq,
          event_type: params[0],
          conversation_id: params[1],
          project_id: params[3],
        });
        return { rows: [{ seq }] };
      }
      if (sql.includes('UPDATE msg_messages') && sql.includes('COALESCE(linked_task_id, $2)')) {
        const found = messages.find((m) => m.id === params[0]);
        if (!found) return { rows: [] };
        found.linked_task_id = found.linked_task_id ?? params[1];
        return { rows: [{ id: found.id, linked_task_id: found.linked_task_id }] };
      }
      return { rows: [] };
    }),
  } as unknown as Pool;

  return { pool, conversations, messages, mentions, outbox };
}

describe('@swhi/message-api', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('redeems a valid Launch Ticket, issues HttpOnly cookie + CSRF, and authenticates /auth/me', async () => {
    const { pool } = makeMockPool();
    const platformClient = makeMockPlatformClient();
    const app = await buildApp({
      pool,
      config: makeConfig(),
      platformClient,
      logger: false,
    });
    try {
      const redeem = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/redeem-ticket',
        headers: { origin: ORIGIN },
        payload: { ticket: 'valid-launch-ticket-0123456789' },
      });
      expect(redeem.statusCode).toBe(200);
      const body = redeem.json() as { authenticated: boolean; csrfToken: string };
      expect(body.authenticated).toBe(true);
      expect(body.csrfToken.length).toBeGreaterThan(16);
      const setCookie = redeem.headers['set-cookie'];
      expect(String(setCookie)).toContain('swhi_message_session=');
      expect(String(setCookie)).toContain('HttpOnly');

      // Immediately after redeem (well within 60s statusRevalidateMs), platform revokes the session (user logout).
      // GET /api/v1/auth/me MUST force-verify against platform-api and return 401 so a switched user never inherits the old cookie.
      const cookieHeader = String(setCookie).split(';')[0]!;
      vi.mocked(platformClient.checkBusinessSessionStatus).mockResolvedValueOnce({
        status: 'inactive',
      });
      const meAfterLogout = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { cookie: cookieHeader },
      });
      expect(meAfterLogout.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('deduplicates direct chats, enforces clientMessageId conflict, supports attachment-only messages, and creates tasks idempotently via BFF', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string | URL, init?: RequestInit) => {
        const body =
          init?.body && typeof init.body === 'string'
            ? (JSON.parse(init.body) as { attachments?: Array<{ resourceId: string }> })
            : {};
        return new Response(
          JSON.stringify({
            grantIds: ['88888888-8888-4888-8888-888888888881'],
            pinnedAttachments: (body.attachments ?? []).map((att) => ({
              v: 1,
              resourceId: att.resourceId,
              revision: { mode: 'pinned', versionId: '99999999-9999-4999-8999-999999999991' },
            })),
          }),
          { status: 201, headers: { 'content-type': 'application/json' } }
        );
      })
    );
    const { pool, mentions, outbox } = makeMockPool();
    const platformClient = makeMockPlatformClient();
    const app = await buildApp({ pool, config: makeConfig(), platformClient, logger: false });
    const headers = {
      origin: ORIGIN,
      cookie: `swhi_message_session=${SESSION_TOKEN}`,
      'x-csrf-token': CSRF_TOKEN,
    };

    try {
      // Direct chat with self only -> 400
      const selfDirect = await app.inject({
        method: 'POST',
        url: '/api/v1/conversations',
        headers,
        payload: { kind: 'direct', title: 'Self', memberUserIds: [USER_ID] },
      });
      expect(selfDirect.statusCode).toBe(400);

      // Direct chat with PEER_ID -> 201, second call -> 200 same ID
      const d1 = await app.inject({
        method: 'POST',
        url: '/api/v1/conversations',
        headers,
        payload: { kind: 'direct', title: '与李工私聊', memberUserIds: [PEER_ID] },
      });
      expect(d1.statusCode).toBe(201);
      const d2 = await app.inject({
        method: 'POST',
        url: '/api/v1/conversations',
        headers,
        payload: { kind: 'direct', title: '与李工私聊', memberUserIds: [PEER_ID] },
      });
      expect(d2.statusCode).toBe(200);
      const d1Item = (d1.json() as { item: { id: string; title: string; peerUserId?: string; peerAvatar?: unknown } }).item;
      const d2Item = (d2.json() as { item: { id: string; title: string; peerUserId?: string; peerAvatar?: unknown } }).item;
      expect(d2Item.id).toBe(d1Item.id);
      expect(d1Item.peerUserId).toBe(PEER_ID);
      expect(d1Item.title).toBe('李工');
      expect(d1Item.peerAvatar).toEqual({ kind: 'waterline', version: 1, portrait: 'spring' });
      expect(d2Item.peerUserId).toBe(PEER_ID);
      expect(d2Item.peerAvatar).toEqual({ kind: 'waterline', version: 1, portrait: 'spring' });

      // Send message with mentions + attachment
      const sendPayload = {
        body: '@地质专业李工 请提供3号隧洞最新设计条件',
        clientMessageId: 'cli-msg-001',
        mentions: [
          { v: 1, type: 'user', id: PEER_ID, provider: 'system.platform', label: '地质专业李工' },
        ],
        attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
      };
      const msgRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${DIRECT_CONV_ID}/messages`,
        headers,
        payload: sendPayload,
      });
      expect(msgRes.statusCode).toBe(201);
      expect(mentions).toHaveLength(1);
      expect(outbox.filter((e) => e.event_type === 'message.sent')).toHaveLength(1);

      // Same clientMessageId + different body -> 409 conflict
      const conflictRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${DIRECT_CONV_ID}/messages`,
        headers,
        payload: { ...sendPayload, body: 'Tampered content' },
      });
      expect(conflictRes.statusCode).toBe(409);

      // Attachment-only message (empty body) -> 201
      const attachOnly = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${DIRECT_CONV_ID}/messages`,
        headers,
        payload: {
          body: '',
          attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
        },
      });
      expect(attachOnly.statusCode).toBe(201);

      // Atomic Message-to-Task BFF: first creates task, second returns alreadyLinked without calling platform again
      const t1 = await app.inject({
        method: 'POST',
        url: `/api/v1/messages/${MSG_ID}/create-task`,
        headers,
        payload: { title: '3号隧洞设计条件复核', priority: 'high' },
      });
      expect(t1.statusCode).toBe(201);
      expect((t1.json() as { taskId: string }).taskId).toBe(TASK_ID);
      expect(platformClient.createCollaborationTask).toHaveBeenCalledTimes(1);

      const t2 = await app.inject({
        method: 'POST',
        url: `/api/v1/messages/${MSG_ID}/create-task`,
        headers,
        payload: { title: '3号隧洞设计条件复核', priority: 'high' },
      });
      expect(t2.statusCode).toBe(200);
      expect((t2.json() as { alreadyLinked: boolean }).alreadyLinked).toBe(true);
      expect(platformClient.createCollaborationTask).toHaveBeenCalledTimes(1);

      // Upstream platform-api error returns structured 502 COLLABORATION_UNAVAILABLE (never unhandled 500)
      const longMsgRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${DIRECT_CONV_ID}/messages`,
        headers,
        payload: { body: 'x'.repeat(4500), attachments: [] },
      });
      expect(longMsgRes.statusCode).toBe(201);
      const longMsgId = (longMsgRes.json() as { item: { id: string } }).item.id;
      vi.mocked(platformClient.createCollaborationTask!).mockRejectedValueOnce(
        new Error('Collaboration task creation failed (HTTP 500)')
      );
      const tErr = await app.inject({
        method: 'POST',
        url: `/api/v1/messages/${longMsgId}/create-task`,
        headers,
        payload: { title: '失败场景验证', priority: 'normal' },
      });
      expect(tErr.statusCode).toBe(502);
      expect((tErr.json() as { error: { code: string } }).error.code).toBe(
        'COLLABORATION_UNAVAILABLE'
      );
      const lastCallInput = vi.mocked(platformClient.createCollaborationTask!).mock.calls.at(-1)?.[1];
      expect(lastCallInput?.description?.length).toBe(4000);
    } finally {
      await app.close();
    }
  });
});
