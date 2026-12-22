import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { messageCsrfToken, sha256Hex } from './auth/session.js';
import type { MessageApiConfig } from './config/env.js';
import { extractSafeHttpUrls } from './routes/search-and-assets.js';

const ORIGIN = 'http://127.0.0.1:5179';
const OWNER_TOKEN = 'phase4-owner-token-0123456789abcdef';
const LATE_TOKEN = 'phase4-late-token-0123456789abcdef0';
const STRANGER_TOKEN = 'phase4-stranger-token-0123456789abc';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const LATE_ID = '22222222-2222-4222-8222-222222222222';
const STRANGER_ID = '99999999-9999-4999-8999-999999999999';
const CONV_ID = '33333333-3333-4333-8333-333333333333';
const FILE_ID = '66666666-6666-4666-8666-666666666666';
const TASK_LINKED_ID = '77777777-7777-4777-8777-777777777777';
const TASK_MENTION_ID = '88888888-8888-4888-8888-888888888888';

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

function authHeaders(token: string) {
  return {
    origin: ORIGIN,
    cookie: `swhi_message_session=${token}`,
    'x-csrf-token': messageCsrfToken(token, TEST_CONFIG),
  };
}

function makePhase4Pool() {
  const sessions = new Map([
    [
      sha256Hex(OWNER_TOKEN),
      {
        id: 'sess-owner',
        token_hash: sha256Hex(OWNER_TOKEN),
        platform_business_session_id: 'pbs-owner',
        user_id: OWNER_ID,
        user_login: 'lead',
        user_display_name: '水工设总',
        user_roles: ['employee'],
        expires_at: new Date(Date.now() + 3600_000),
        last_verified_at: new Date(),
      },
    ],
    [
      sha256Hex(LATE_TOKEN),
      {
        id: 'sess-late',
        token_hash: sha256Hex(LATE_TOKEN),
        platform_business_session_id: 'pbs-late',
        user_id: LATE_ID,
        user_login: 'late_eng',
        user_display_name: '新入群水工',
        user_roles: ['employee'],
        expires_at: new Date(Date.now() + 3600_000),
        last_verified_at: new Date(),
      },
    ],
    [
      sha256Hex(STRANGER_TOKEN),
      {
        id: 'sess-stranger',
        token_hash: sha256Hex(STRANGER_TOKEN),
        platform_business_session_id: 'pbs-stranger',
        user_id: STRANGER_ID,
        user_login: 'outsider',
        user_display_name: '非成员',
        user_roles: ['employee'],
        expires_at: new Date(Date.now() + 3600_000),
        last_verified_at: new Date(),
      },
    ],
  ]);

  const members = new Map<string, { conversation_id: string; user_id: string; visible_from_seq: number }>([
    [`${CONV_ID}:${OWNER_ID}`, { conversation_id: CONV_ID, user_id: OWNER_ID, visible_from_seq: 0 }],
    [`${CONV_ID}:${LATE_ID}`, { conversation_id: CONV_ID, user_id: LATE_ID, visible_from_seq: 2 }],
  ]);

  const messages = [
    {
      id: '44444444-4444-4444-8444-000000000001',
      seq: 1,
      conversation_id: CONV_ID,
      conversation_title: '青溪水库施工图群',
      conversation_kind: 'project',
      sender_user_id: OWNER_ID,
      sender_display_name: '水工设总',
      body: '入群前机密：溢洪道底板设计参数见 https://docs.example.com/prejoin.pdf',
      attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
      mentions: [],
      linked_task_id: null,
      recalled_at: null,
      created_at: new Date('2026-12-22T08:00:00.000Z'),
    },
    {
      id: '44444444-4444-4444-8444-000000000002',
      seq: 2,
      conversation_id: CONV_ID,
      conversation_title: '青溪水库施工图群',
      conversation_kind: 'project',
      sender_user_id: OWNER_ID,
      sender_display_name: '水工设总',
      body: '请查阅溢洪道规范 https://spec.swhi.local/sl253?ver=2026，禁止 javascript:alert(1)',
      attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
      mentions: [
        {
          v: 1,
          type: 'task',
          id: TASK_MENTION_ID,
          provider: 'production.management',
          label: '溢洪道水力学复核',
          route: '/projects/QX-2026',
        },
      ],
      linked_task_id: TASK_LINKED_ID,
      recalled_at: null,
      created_at: new Date('2026-12-22T09:00:00.000Z'),
    },
  ];

  const drafts = new Map<
    string,
    {
      conversation_id: string;
      user_id: string;
      segments: unknown[];
      attachments: unknown[];
      reply_to_message_id: string | null;
      updated_at: Date;
    }
  >();

  const pool = {
    query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
      const sql = rawSql.replace(/\s+/g, ' ').trim();
      if (sql.includes('FROM msg_business_sessions')) {
        const s = sessions.get(String(params[0]));
        return { rows: s ? [s] : [] };
      }

      if (sql.includes('SELECT visible_from_seq FROM msg_conversation_members')) {
        const m = members.get(`${params[0]}:${params[1]}`);
        return { rows: m ? [{ visible_from_seq: m.visible_from_seq }] : [] };
      }

      // Global search query
      if (sql.includes('c.kind AS conversation_kind') && sql.includes('FROM msg_messages m')) {
        const uid = String(params[0]);
        const needle = String(params[1]).replace(/^%|%$/g, '').toLowerCase();
        const onlyAtt = sql.includes('jsonb_array_length');
        const rows = messages
          .filter((msg) => {
            const mem = members.get(`${msg.conversation_id}:${uid}`);
            if (!mem || msg.recalled_at || msg.seq < mem.visible_from_seq) return false;
            if (onlyAtt && msg.attachments.length === 0) return false;
            return (
              msg.body.toLowerCase().includes(needle) ||
              msg.sender_display_name.toLowerCase().includes(needle) ||
              msg.conversation_title.toLowerCase().includes(needle)
            );
          })
          .sort((a, b) => b.seq - a.seq);
        return { rows };
      }

      // Aggregated assets query
      if (sql.includes('m.mentions, m.linked_task_id, m.created_at FROM msg_messages m')) {
        const uid = String(params[0]);
        const isFiles = sql.includes('jsonb_array_length');
        const isLinks = sql.includes("~* 'https?://'");
        const rows = messages
          .filter((msg) => {
            const mem = members.get(`${msg.conversation_id}:${uid}`);
            if (!mem || msg.recalled_at || msg.seq < mem.visible_from_seq) return false;
            if (isFiles) return msg.attachments.length > 0;
            if (isLinks) return /https?:\/\//i.test(msg.body);
            return Boolean(msg.linked_task_id || msg.mentions.some((m) => m.type === 'task'));
          })
          .sort((a, b) => b.seq - a.seq);
        return { rows };
      }

      // Drafts list
      if (sql.includes('FROM msg_conversation_drafts d')) {
        const uid = String(params[0]);
        const rows = [...drafts.values()].filter(
          (d) => d.user_id === uid && members.has(`${d.conversation_id}:${uid}`)
        );
        return { rows };
      }

      // Draft delete
      if (sql.startsWith('DELETE FROM msg_conversation_drafts')) {
        drafts.delete(`${params[0]}:${params[1]}`);
        return { rows: [] };
      }

      // Draft upsert
      if (sql.startsWith('INSERT INTO msg_conversation_drafts')) {
        const row = {
          conversation_id: String(params[0]),
          user_id: String(params[1]),
          segments: JSON.parse(String(params[2])) as unknown[],
          attachments: JSON.parse(String(params[3])) as unknown[],
          reply_to_message_id: (params[4] as string | null) ?? null,
          updated_at: new Date('2026-12-22T10:30:00.000Z'),
        };
        drafts.set(`${row.conversation_id}:${row.user_id}`, row);
        return { rows: [row] };
      }

      return { rows: [] };
    }),
  } as unknown as Pool;

  return { pool, drafts };
}

function makePlatformClient(): PlatformAuthClient {
  return {
    redeemLaunchTicket: vi.fn(async () => null),
    checkBusinessSessionStatus: vi.fn(async () => ({
      status: 'active' as const,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    })),
  };
}

describe('Phase 4 Global search, aggregated assets & cross-device drafts API', () => {
  it('extracts only valid http/https URLs and rejects javascript/data schemes', () => {
    const urls = extractSafeHttpUrls(
      '参考 https://spec.swhi.local/sl253?a=1，以及 http://127.0.0.1:3080/。忽略 javascript:alert(1) data:text/html,hi'
    );
    expect(urls).toEqual([
      { url: 'https://spec.swhi.local/sl253?a=1', host: 'spec.swhi.local' },
      { url: 'http://127.0.0.1:3080/', host: '127.0.0.1:3080' },
    ]);
  });

  it('enforces membership and visible_from_seq truncation across global search and files/links/tasks aggregation', async () => {
    const { pool } = makePhase4Pool();
    const app = await buildApp({
      pool,
      config: TEST_CONFIG,
      platformClient: makePlatformClient(),
      logger: false,
    });

    try {
      // Owner sees both seq=1 & seq=2
      const ownerSearch = await app.inject({
        method: 'GET',
        url: '/api/v1/search/messages?q=%E6%BA%A2%E6%B4%AA%E9%81%93',
        headers: { cookie: `swhi_message_session=${OWNER_TOKEN}` },
      });
      expect(ownerSearch.statusCode).toBe(200);
      expect(ownerSearch.json().items).toHaveLength(2);

      // Late joiner (visible_from_seq=2) sees ONLY seq=2 (pre-join seq=1 hidden!)
      const lateSearch = await app.inject({
        method: 'GET',
        url: '/api/v1/search/messages?q=%E6%BA%A2%E6%B4%AA%E9%81%93&onlyWithAttachments=true',
        headers: { cookie: `swhi_message_session=${LATE_TOKEN}` },
      });
      expect(lateSearch.statusCode).toBe(200);
      expect(lateSearch.json().items).toHaveLength(1);
      expect(lateSearch.json().items[0].seq).toBe(2);

      // Stranger sees 0 results
      const strangerSearch = await app.inject({
        method: 'GET',
        url: '/api/v1/search/messages?q=%E6%BA%A2%E6%B4%AA%E9%81%93',
        headers: { cookie: `swhi_message_session=${STRANGER_TOKEN}` },
      });
      expect(strangerSearch.statusCode).toBe(200);
      expect(strangerSearch.json().items).toHaveLength(0);

      // Aggregated assets for late joiner: 1 file, 1 safe link (no javascript:), 2 tasks (linked + mentioned)
      const filesRes = await app.inject({
        method: 'GET',
        url: '/api/v1/assets?kind=files',
        headers: { cookie: `swhi_message_session=${LATE_TOKEN}` },
      });
      expect(filesRes.statusCode).toBe(200);
      expect(filesRes.json().items).toHaveLength(1);
      expect(filesRes.json().items[0]).toMatchObject({ kind: 'file', seq: 2 });

      const linksRes = await app.inject({
        method: 'GET',
        url: '/api/v1/assets?kind=links',
        headers: { cookie: `swhi_message_session=${LATE_TOKEN}` },
      });
      expect(linksRes.statusCode).toBe(200);
      expect(linksRes.json().items).toHaveLength(1);
      expect(linksRes.json().items[0]).toMatchObject({
        kind: 'link',
        host: 'spec.swhi.local',
        url: 'https://spec.swhi.local/sl253?ver=2026',
      });

      const tasksRes = await app.inject({
        method: 'GET',
        url: '/api/v1/assets?kind=tasks',
        headers: { cookie: `swhi_message_session=${LATE_TOKEN}` },
      });
      expect(tasksRes.statusCode).toBe(200);
      expect(tasksRes.json().items).toHaveLength(2);
      expect(tasksRes.json().items.map((x: { taskId: string }) => x.taskId)).toEqual([
        TASK_LINKED_ID,
        TASK_MENTION_ID,
      ]);
    } finally {
      await app.close();
    }
  });

  it('persists per-user drafts across devices, enforces membership, and clears on empty payload', async () => {
    const { pool } = makePhase4Pool();
    const app = await buildApp({
      pool,
      config: TEST_CONFIG,
      platformClient: makePlatformClient(),
      logger: false,
    });

    try {
      // Stranger cannot write draft -> 403
      const forbiddenPut = await app.inject({
        method: 'PUT',
        url: `/api/v1/conversations/${CONV_ID}/draft`,
        headers: authHeaders(STRANGER_TOKEN),
        payload: { segments: [{ kind: 'text', text: '越权草稿' }], attachments: [] },
      });
      expect(forbiddenPut.statusCode).toBe(403);

      // Owner saves draft -> persisted & isolated from late joiner
      const saveRes = await app.inject({
        method: 'PUT',
        url: `/api/v1/conversations/${CONV_ID}/draft`,
        headers: authHeaders(OWNER_TOKEN),
        payload: {
          segments: [{ kind: 'text', text: '明早核对泄洪闸门配筋' }],
          attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
        },
      });
      expect(saveRes.statusCode).toBe(200);
      expect(saveRes.json().item).toMatchObject({
        conversationId: CONV_ID,
        segments: [{ kind: 'text', text: '明早核对泄洪闸门配筋' }],
      });

      const ownerList = await app.inject({
        method: 'GET',
        url: '/api/v1/drafts',
        headers: { cookie: `swhi_message_session=${OWNER_TOKEN}` },
      });
      expect(ownerList.statusCode).toBe(200);
      expect(ownerList.json().items).toHaveLength(1);

      // Other member cannot see owner's draft
      const lateList = await app.inject({
        method: 'GET',
        url: '/api/v1/drafts',
        headers: { cookie: `swhi_message_session=${LATE_TOKEN}` },
      });
      expect(lateList.statusCode).toBe(200);
      expect(lateList.json().items).toHaveLength(0);

      // Saving empty draft deletes it cleanly
      const clearRes = await app.inject({
        method: 'PUT',
        url: `/api/v1/conversations/${CONV_ID}/draft`,
        headers: authHeaders(OWNER_TOKEN),
        payload: { segments: [{ kind: 'text', text: '   ' }], attachments: [] },
      });
      expect(clearRes.statusCode).toBe(200);
      expect(clearRes.json().item).toBeNull();

      const afterClear = await app.inject({
        method: 'GET',
        url: '/api/v1/drafts',
        headers: { cookie: `swhi_message_session=${OWNER_TOKEN}` },
      });
      expect(afterClear.json().items).toHaveLength(0);
    } finally {
      await app.close();
    }
  });
});
