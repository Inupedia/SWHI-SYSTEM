import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { messageCsrfToken, sha256Hex } from './auth/session.js';
import type { MessageApiConfig } from './config/env.js';
import { runMessageFileGrantsBackfill } from './scripts/backfill-file-grants.js';

const ORIGIN = 'http://127.0.0.1:5179';
const OWNER_TOKEN = 'owner-msg-session-token-0123456789abcdef';
const LATE_TOKEN = 'late-msg-session-token-0123456789abcdef0';
const OWNER_HASH = sha256Hex(OWNER_TOKEN);
const LATE_HASH = sha256Hex(LATE_TOKEN);

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const LATE_USER_ID = '22222222-2222-4222-8222-222222222222';
const CONV_ID = '33333333-3333-4333-8333-333333333333';
const FILE_ID = '66666666-6666-4666-8666-666666666666';
const PINNED_VER_ID = '77777777-7777-4777-8777-777777777777';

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
    providerToken: 'file-provider-token-123456',
  },
};

function makePlatformClient(): PlatformAuthClient {
  return {
    redeemLaunchTicket: vi.fn(async () => null),
    checkBusinessSessionStatus: vi.fn(async () => ({
      status: 'active' as const,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    })),
    createCollaborationTask: vi.fn(async (_actor, input) => ({
      id: '88888888-8888-4888-8888-888888888888',
      title: input.title,
      description: input.description ?? '',
      status: 'open',
      priority: input.priority ?? 'normal',
      projectId: input.projectId ?? null,
      assigneeUserId: null,
      assigneeDisplayName: null,
      creatorUserId: OWNER_ID,
      dueAt: null,
      sourceRef: input.sourceRef ?? null,
      linkedResources: input.linkedResources ?? [],
      createdAt: '2026-12-22T09:00:00.000Z',
      updatedAt: '2026-12-22T09:00:00.000Z',
    })),
  };
}

function makeStatefulMessagePool() {
  const sessions = new Map([
    [
      OWNER_HASH,
      {
        id: 'sess-owner',
        token_hash: OWNER_HASH,
        platform_business_session_id: 'pbs-owner',
        user_id: OWNER_ID,
        user_login: 'func_sender',
        user_display_name: '综合办张主任',
        user_roles: ['employee'],
        expires_at: new Date(Date.now() + 3600_000),
        last_verified_at: new Date(),
      },
    ],
    [
      LATE_HASH,
      {
        id: 'sess-late',
        token_hash: LATE_HASH,
        platform_business_session_id: 'pbs-late',
        user_id: LATE_USER_ID,
        user_login: 'late_engineer',
        user_display_name: '新入群水工',
        user_roles: ['employee'],
        expires_at: new Date(Date.now() + 3600_000),
        last_verified_at: new Date(),
      },
    ],
  ]);

  const conversations = new Map<string, Record<string, unknown>>([
    [
      CONV_ID,
      {
        id: CONV_ID,
        kind: 'project',
        title: '引大济岷协调群',
        project_id: 'proj-ydjm',
        created_by_user_id: OWNER_ID,
        direct_pair_key: null,
        last_message_seq: 0,
        last_message_preview: '',
        created_at: new Date('2026-12-22T08:00:00.000Z'),
        updated_at: new Date('2026-12-22T08:00:00.000Z'),
      },
    ],
  ]);

  const members = new Map<
    string,
    {
      conversation_id: string;
      user_id: string;
      role: 'owner' | 'member';
      last_read_seq: number;
      visible_from_seq: number;
      joined_at: Date;
    }
  >([
    [
      `${CONV_ID}:${OWNER_ID}`,
      {
        conversation_id: CONV_ID,
        user_id: OWNER_ID,
        role: 'owner',
        last_read_seq: 0,
        visible_from_seq: 0,
        joined_at: new Date('2026-12-22T08:00:00.000Z'),
      },
    ],
  ]);

  const messages: Array<Record<string, unknown>> = [];
  const grantSyncOutbox: Array<{
    id: number;
    task_kind: 'principal_sync' | 'revoke_message_grants';
    dedupe_key: string;
    payload: Record<string, unknown>;
    attempt_count: number;
    dispatched_at: Date | null;
  }> = [];
  let outboxIdSeq = 0;
  let seqCounter = 0;

  const pool: { query: ReturnType<typeof vi.fn>; connect?: ReturnType<typeof vi.fn> } = {
    query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
      const sql = rawSql.replace(/\s+/g, ' ').trim();
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rows: [], rowCount: 0 };
      }
      if (sql.startsWith('INSERT INTO msg_file_grant_outbox')) {
        const taskKind: 'principal_sync' | 'revoke_message_grants' = sql.includes("'principal_sync'")
          ? 'principal_sync'
          : 'revoke_message_grants';
        const dedupeKey = String(params[0]);
        const payload = JSON.parse(String(params[1])) as Record<string, unknown>;
        const existing = grantSyncOutbox.find(
          (row) => row.task_kind === taskKind && row.dedupe_key === dedupeKey && row.dispatched_at === null
        );
        if (existing) {
          existing.payload = payload;
          return { rows: [{ id: String(existing.id) }], rowCount: 1 };
        }
        const id = ++outboxIdSeq;
        grantSyncOutbox.push({
          id,
          task_kind: taskKind,
          dedupe_key: dedupeKey,
          payload,
          attempt_count: 0,
          dispatched_at: null,
        });
        return { rows: [{ id: String(id) }], rowCount: 1 };
      }
      if (sql.includes('FROM msg_file_grant_outbox') && sql.includes('WHERE dispatched_at IS NULL')) {
        const pending = grantSyncOutbox
          .filter((row) => row.dispatched_at === null)
          .slice(0, Number(params[0] ?? 40))
          .map((row) => ({ ...row, id: String(row.id) }));
        return { rows: pending, rowCount: pending.length };
      }
      if (sql.startsWith('UPDATE msg_file_grant_outbox SET dispatched_at = now()')) {
        const found = grantSyncOutbox.find((row) => String(row.id) === String(params[0]));
        if (found) found.dispatched_at = new Date();
        return { rows: [], rowCount: found ? 1 : 0 };
      }

      if (sql.includes('FROM msg_business_sessions')) {
        const s = sessions.get(String(params[0]));
        return { rows: s ? [s] : [] };
      }

      // Max seq lookup for resolveCurrentMaxSeq / resolveNextJoinVisibleSeq
      if (sql.includes('MAX(m.seq)') && sql.includes('FROM msg_conversations c')) {
        const conv = conversations.get(String(params[0]));
        const maxMsgSeq = messages
          .filter((m) => m.conversation_id === String(params[0]))
          .reduce((acc, m) => Math.max(acc, Number(m.seq)), 0);
        const maxSeq = Math.max(Number(conv?.last_message_seq ?? 0), maxMsgSeq);
        return { rows: [{ max_seq: String(maxSeq), next_seq: String(maxSeq + 1) }] };
      }

      // Member checks with c.kind / c.project_id / role / visible_from_seq
      if (sql.includes('SELECT c.kind, cm.role FROM msg_conversations c')) {
        const conv = conversations.get(String(params[0]));
        const mem = members.get(`${params[0]}:${params[1]}`);
        return { rows: conv && mem ? [{ kind: conv.kind, role: mem.role }] : [] };
      }
      if (
        sql.includes('SELECT c.project_id') &&
        sql.includes('cm.visible_from_seq') &&
        sql.includes('FROM msg_conversations c')
      ) {
        const conv = conversations.get(String(params[0]));
        const mem = members.get(`${params[0]}:${params[1]}`);
        return {
          rows: conv && mem
            ? [{ project_id: conv.project_id, kind: conv.kind, role: mem.role, visible_from_seq: mem.visible_from_seq }]
            : [],
        };
      }
      if (sql.includes('SELECT c.project_id FROM msg_conversations c')) {
        const conv = conversations.get(String(params[0]));
        const mem = members.get(`${params[0]}:${params[1]}`);
        return { rows: conv && mem ? [{ project_id: conv.project_id }] : [] };
      }
      if (sql.includes('SELECT visible_from_seq FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2')) {
        const mem = members.get(`${params[0]}:${params[1]}`);
        return { rows: mem ? [{ visible_from_seq: mem.visible_from_seq }] : [] };
      }
      if (sql.includes('SELECT role FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2')) {
        const mem = members.get(`${params[0]}:${params[1]}`);
        return { rows: mem ? [{ role: mem.role }] : [] };
      }
      if (
        sql.includes('SELECT user_id, visible_from_seq FROM msg_conversation_members') ||
        sql.includes('SELECT user_id, COALESCE(visible_from_seq, 0) AS visible_from_seq FROM msg_conversation_members')
      ) {
        const list = [...members.values()]
          .filter((m) => m.conversation_id === String(params[0]))
          .map((m) => ({ user_id: m.user_id, visible_from_seq: m.visible_from_seq }));
        return { rows: list };
      }
      if (sql.includes('SELECT id, project_id FROM msg_conversations WHERE id = $1')) {
        const conv = conversations.get(String(params[0]));
        return { rows: conv ? [{ id: conv.id, project_id: conv.project_id }] : [] };
      }
      if (sql.includes('SELECT * FROM msg_messages WHERE conversation_id = $1 AND card_key = $2')) {
        const found = messages.find((m) => m.conversation_id === params[0] && m.card_key === params[1]);
        return { rows: found ? [found] : [] };
      }
      if (sql.includes('SELECT m.*, c.kind AS conv_kind, c.project_id AS conv_project_id')) {
        const found = messages.find((m) => m.id === params[0]);
        const mem = found ? members.get(`${found.conversation_id}:${params[1]}`) : undefined;
        const conv = found ? conversations.get(String(found.conversation_id)) : undefined;
        return {
          rows:
            found && mem && conv
              ? [
                  {
                    ...found,
                    conv_kind: conv.kind,
                    conv_project_id: conv.project_id,
                    conv_last_seq: conv.last_message_seq,
                    member_role: mem.role,
                  },
                ]
              : [],
        };
      }
      if (sql.startsWith('UPDATE msg_messages SET body = $2, segments = $3::jsonb')) {
        const found = messages.find((m) => m.id === params[0]);
        if (!found) return { rows: [] };
        found.body = params[1];
        found.segments = params[2] ? JSON.parse(String(params[2])) : null;
        found.mentions = JSON.parse(String(params[3]));
        found.edited_at = new Date();
        return { rows: [found] };
      }

      // Add / remove member
      if (sql.startsWith('INSERT INTO msg_conversation_members')) {
        const convId = String(params[0]);
        const userId = String(params[1]);
        const key = `${convId}:${userId}`;
        if (members.has(key)) return { rows: [] };
        const visibleFrom = params[2] !== undefined && typeof params[2] === 'number' ? Number(params[2]) : Number(params[3] ?? 0);
        members.set(key, {
          conversation_id: convId,
          user_id: userId,
          role: 'member',
          last_read_seq: Math.max(visibleFrom - 1, 0),
          visible_from_seq: visibleFrom,
          joined_at: new Date(),
        });
        return { rows: [{ user_id: userId }] };
      }
      if (sql.startsWith('DELETE FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2')) {
        const key = `${params[0]}:${params[1]}`;
        const prev = members.get(key);
        members.delete(key);
        return { rows: prev ? [{ role: prev.role }] : [] };
      }

      // Sequence allocation for attachment messages
      if (sql.includes("nextval(pg_get_serial_sequence('msg_messages', 'seq'))")) {
        seqCounter += 1;
        return { rows: [{ seq: String(seqCounter) }] };
      }

      // Reply-to visibility check
      if (sql.includes('SELECT seq FROM msg_messages WHERE id = $1 AND conversation_id = $2')) {
        const found = messages.find((m) => m.id === params[0] && m.conversation_id === params[1]);
        return { rows: found ? [{ seq: found.seq }] : [] };
      }

      // Idempotency check
      if (sql.includes('WHERE conversation_id = $1 AND sender_user_id = $2 AND client_message_id = $3')) {
        const found = messages.find(
          (m) => m.conversation_id === params[0] && m.sender_user_id === params[1] && m.client_message_id === params[2]
        );
        return { rows: found ? [found] : [] };
      }

      // Insert message / update attachments
      if (sql.startsWith('INSERT INTO msg_messages')) {
        const hasPreallocatedIdAndSeq = sql.includes('(id, seq, conversation_id,');
        const isCardInsert = sql.includes('card_key');
        const id = hasPreallocatedIdAndSeq
          ? String(params[0])
          : `44444444-4444-4444-8444-${String(++seqCounter).padStart(12, '0')}`;
        const seq = hasPreallocatedIdAndSeq ? Number(params[1]) : seqCounter;
        const offset = hasPreallocatedIdAndSeq ? 2 : 0;
        const row: Record<string, unknown> = isCardInsert
          ? {
              id,
              seq,
              conversation_id: params[offset + 0],
              sender_user_id: params[offset + 1],
              sender_display_name: params[offset + 2],
              body: params[offset + 3],
              segments: null,
              mentions: JSON.parse(String(params[offset + 4] ?? '[]')),
              attachments: JSON.parse(String(params[offset + 5] ?? '[]')),
              card: JSON.parse(String(params[offset + 6] ?? 'null')),
              card_key: params[offset + 7],
              reply_to_message_id: null,
              linked_task_id: null,
              client_message_id: null,
              recalled_at: null,
              created_at: new Date(),
            }
          : {
              id,
              seq,
              conversation_id: params[offset + 0],
              sender_user_id: params[offset + 1],
              sender_display_name: params[offset + 2],
              body: params[offset + 3],
              segments: params[offset + 4] ? JSON.parse(String(params[offset + 4])) : null,
              mentions: JSON.parse(String(params[offset + 5] ?? '[]')),
              attachments: JSON.parse(String(params[offset + 6] ?? '[]')),
              reply_to_message_id: params[offset + 7] ?? null,
              linked_task_id: null,
              client_message_id: params[offset + 8],
              recalled_at: null,
              created_at: new Date(),
            };
        messages.push(row);
        const conv = conversations.get(String(params[offset + 0]));
        if (conv) conv.last_message_seq = Math.max(Number(conv.last_message_seq ?? 0), seq);
        return { rows: [row] };
      }
      if (sql.startsWith('DELETE FROM msg_messages WHERE id = $1')) {
        const idx = messages.findIndex((m) => m.id === params[0]);
        if (idx >= 0) messages.splice(idx, 1);
        return { rows: [] };
      }
      if (sql.startsWith('UPDATE msg_messages SET attachments = $2::jsonb WHERE id = $1')) {
        const found = messages.find((m) => m.id === params[0]);
        if (found) found.attachments = JSON.parse(String(params[1]));
        return { rows: found ? [found] : [] };
      }

      // Fetch message history (enforces seq >= visibleFromSeq)
      if (sql.startsWith('SELECT * FROM msg_messages WHERE conversation_id = $1 AND seq')) {
        const convId = String(params[0]);
        const hasBefore = sql.includes('seq < $2');
        const beforeSeq = hasBefore ? Number(params[1]) : Infinity;
        const visibleFrom = Number(params[hasBefore ? 2 : 1]);
        const limit = Number(params[hasBefore ? 3 : 2]);
        const list = messages
          .filter((m) => m.conversation_id === convId && Number(m.seq) < beforeSeq && Number(m.seq) >= visibleFrom)
          .sort((a, b) => Number(b.seq) - Number(a.seq))
          .slice(0, limit);
        return { rows: list };
      }

      // Search messages inside conversation (enforces seq >= visibleFromSeq)
      if (sql.includes('FROM msg_messages') && sql.includes('AND seq >= $4') && sql.includes('ILIKE')) {
        const convId = String(params[0]);
        const needle = String(params[1]).replace(/^%|%$/g, '').toLowerCase();
        const visibleFrom = Number(params[3]);
        const list = messages.filter(
          (m) =>
            m.conversation_id === convId &&
            !m.recalled_at &&
            Number(m.seq) >= visibleFrom &&
            String(m.body).toLowerCase().includes(needle)
        );
        return { rows: list };
      }

      // Reaction / Task lookup with visible_from_seq guard
      if (sql.includes('FROM msg_messages m') && sql.includes('m.seq >= COALESCE(cm.visible_from_seq, 0)')) {
        const msgId = String(params[0]);
        const convOrUser = String(params[1]);
        const maybeUser = params[2] ? String(params[2]) : convOrUser;
        const msg = messages.find((m) => m.id === msgId);
        if (!msg) return { rows: [] };
        if (params[2] && msg.conversation_id !== convOrUser) return { rows: [] };
        const mem = members.get(`${msg.conversation_id}:${maybeUser}`);
        if (!mem || Number(msg.seq) < mem.visible_from_seq) return { rows: [] };
        return { rows: [{ ...msg, project_id: 'proj-ydjm' }] };
      }

      // Recall message
      if (sql.startsWith('UPDATE msg_messages SET recalled_at = COALESCE(recalled_at, now())')) {
        const msg = messages.find((m) => m.id === params[0] && m.sender_user_id === params[1]);
        if (!msg) return { rows: [] };
        msg.recalled_at = new Date();
        return { rows: [msg] };
      }

      return { rows: [], rowCount: 0 };
    }),
  };
  pool.connect = vi.fn(async () => ({
    query: pool.query,
    release: vi.fn(),
  }));

  return { pool: pool as unknown as Pool, members, messages };
}

function authHeaders(token: string) {
  return {
    origin: ORIGIN,
    cookie: `swhi_message_session=${token}`,
    'x-csrf-token': messageCsrfToken(token, TEST_CONFIG),
  };
}

describe('@swhi/message-api Decision #1 visible_from_seq truncation & chat file grants', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides pre-join history, search, reactions, replies, and task creation from late joiners, resets truncation on leave+rejoin, and syncs file grants', async () => {
    const fetchCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    let rejectNextAttachmentGrant = false;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        const body = init?.body && typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
        fetchCalls.push({ url, body });

        if (url.endsWith('/api/v1/internal/grants/message')) {
          if (rejectNextAttachmentGrant) {
            return new Response(
              JSON.stringify({
                error: { code: 'EXTERNAL_SHARE_FORBIDDEN', message: '该受控文件禁止外发' },
              }),
              { status: 403, headers: { 'content-type': 'application/json' } }
            );
          }
          const attachments = (body.attachments as Array<Record<string, unknown>>) ?? [];
          return new Response(
            JSON.stringify({
              ok: true,
              grantsCreated: 1,
              pinnedAttachments: attachments.map((att) => ({
                ...att,
                revision: { mode: 'pinned', versionId: PINNED_VER_ID },
              })),
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }

        return new Response(JSON.stringify({ ok: true, revokedCount: 1 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      })
    );

    const { pool, messages } = makeStatefulMessagePool();
    const app = await buildApp({
      pool,
      config: TEST_CONFIG,
      platformClient: makePlatformClient(),
      logger: false,
    });

    try {
      // 1. Owner sends seq=1 (with file attachment) & seq=2 BEFORE late joiner enters group
      const send1 = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: authHeaders(OWNER_TOKEN),
        payload: {
          body: '入群前历史机密纪要与附件',
          attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
          clientMessageId: 'pre-join-1',
        },
      });
      expect(send1.statusCode, send1.body).toBe(201);
      const msg1Id = send1.json().item.id as string;
      // Attachment revision was automatically pinned to PINNED_VER_ID by file-api grant endpoint!
      expect(send1.json().item.attachments[0].revision).toEqual({
        mode: 'pinned',
        versionId: PINNED_VER_ID,
      });

      const send2 = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: authHeaders(OWNER_TOKEN),
        payload: { body: '入群前第二条讨论', clientMessageId: 'pre-join-2' },
      });
      expect(send2.statusCode).toBe(201);

      // 2. Invite late_engineer -> gets visibleFromSeq = 3 and syncs conversation membership to file-api
      const addRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/members`,
        headers: authHeaders(OWNER_TOKEN),
        payload: { userIds: [LATE_USER_ID] },
      });
      expect(addRes.statusCode, addRes.body).toBe(200);
      expect(addRes.json()).toEqual({ addedUserIds: [LATE_USER_ID], visibleFromSeq: 3 });
      expect(
        fetchCalls.some(
          (c) =>
            c.url.endsWith('/api/v1/internal/principals/sync') &&
            JSON.stringify(c.body).includes(`"visibleFromSeq":3`)
        )
      ).toBe(true);

      // 3. Late joiner fetches history & searches pre-join keyword -> sees ZERO pre-join messages!
      const lateHistoryBefore = await app.inject({
        method: 'GET',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: { cookie: `swhi_message_session=${LATE_TOKEN}` },
      });
      expect(lateHistoryBefore.statusCode).toBe(200);
      expect(lateHistoryBefore.json().items).toEqual([]);

      const lateSearch = await app.inject({
        method: 'GET',
        url: `/api/v1/conversations/${CONV_ID}/messages/search?q=机密纪要`,
        headers: { cookie: `swhi_message_session=${LATE_TOKEN}` },
      });
      expect(lateSearch.statusCode).toBe(200);
      expect(lateSearch.json().items).toEqual([]);

      // 4. Late joiner probing pre-join msg1 via reaction, reply, or task creation -> blocked (404)!
      const lateReact = await app.inject({
        method: 'POST',
        url: `/api/v1/messages/${msg1Id}/reactions`,
        headers: authHeaders(LATE_TOKEN),
        payload: { emoji: '👍' },
      });
      expect(lateReact.statusCode).toBe(404);

      const lateReply = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: authHeaders(LATE_TOKEN),
        payload: {
          body: '尝试引用入群前消息',
          replyToMessageId: msg1Id,
          clientMessageId: 'illegal-reply-1',
        },
      });
      expect(lateReply.statusCode).toBe(403);

      const lateTask = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages/${msg1Id}/tasks`,
        headers: authHeaders(LATE_TOKEN),
        payload: { title: '尝试转任务' },
      });
      expect(lateTask.statusCode).toBe(404);

      // 5. Owner sends seq=3 AFTER late joiner joined -> late joiner sees ONLY seq=3!
      const send3 = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: authHeaders(OWNER_TOKEN),
        payload: { body: '入群后最新通知', clientMessageId: 'post-join-3' },
      });
      expect(send3.statusCode).toBe(201);

      const lateHistoryAfter = await app.inject({
        method: 'GET',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: { cookie: `swhi_message_session=${LATE_TOKEN}` },
      });
      expect(lateHistoryAfter.json().items).toHaveLength(1);
      expect(lateHistoryAfter.json().items[0].seq).toBe(3);

      // 6. Leave records visibleUntilSeq so historical tenure files remain accessible, and Re-join resets visible_from_seq to 4
      const leaveRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/conversations/${CONV_ID}/members/${LATE_USER_ID}`,
        headers: authHeaders(LATE_TOKEN),
      });
      expect(leaveRes.statusCode).toBe(200);
      expect(
        fetchCalls.some(
          (c) =>
            c.url.endsWith('/api/v1/internal/principals/sync') &&
            JSON.stringify(c.body).includes(`"active":false`) &&
            JSON.stringify(c.body).includes(`"visibleUntilSeq":3`)
        )
      ).toBe(true);

      const rejoinRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/members`,
        headers: authHeaders(OWNER_TOKEN),
        payload: { userIds: [LATE_USER_ID] },
      });
      expect(rejoinRes.json().visibleFromSeq).toBe(4);

      // 7. Forbidden attachment send (e.g. noExternalShare violation) aborts message persistence cleanly
      rejectNextAttachmentGrant = true;
      const countBeforeReject = messages.length;
      const rejectedSend = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: authHeaders(OWNER_TOKEN),
        payload: {
          body: '违规外发受控附件',
          attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
          clientMessageId: 'blocked-attach-4',
        },
      });
      expect(rejectedSend.statusCode).toBe(403);
      expect(rejectedSend.json().error.code).toBe('EXTERNAL_SHARE_FORBIDDEN');
      expect(messages.length).toBe(countBeforeReject);

      // 8. Recalling msg1 revokes its message grants in file-api
      const recallRes = await app.inject({
        method: 'POST',
        url: `/api/v1/messages/${msg1Id}/recall`,
        headers: authHeaders(OWNER_TOKEN),
      });
      expect(recallRes.statusCode).toBe(200);
      expect(
        fetchCalls.some(
          (c) =>
            c.url.endsWith('/api/v1/internal/grants/revoke-by-source') &&
            c.body.sourceType === 'message' &&
            c.body.sourceId === msg1Id
        )
      ).toBe(true);
    } finally {
      await app.close();
    }
  });

  it('authorizes and pins inline file mentions, edited file mentions, and workflow cards through the unified grant gate, and fails closed when fileApi is missing', async () => {
    const grantPayloads: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        const body =
          init?.body && typeof init.body === 'string'
            ? (JSON.parse(init.body) as Record<string, unknown>)
            : {};
        if (url.endsWith('/api/v1/internal/grants/message')) {
          grantPayloads.push(body);
          const attachments = (body.attachments as Array<{ resourceId: string }>) ?? [];
          return new Response(
            JSON.stringify({
              grantIds: attachments.map(() => '99999999-9999-4999-8999-999999999991'),
              pinnedAttachments: attachments.map((att) => ({
                v: 1,
                resourceId: att.resourceId,
                revision: { mode: 'pinned', versionId: PINNED_VER_ID },
              })),
            }),
            { status: 201, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    const { pool } = makeStatefulMessagePool();
    const app = await buildApp({
      pool,
      config: TEST_CONFIG,
      platformClient: makePlatformClient(),
      logger: false,
    });

    try {
      // 1. Inline file mention in segments/mentions (no attachments array) triggers grant + pins versionId + forwards accessTier
      const mentionSend = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: authHeaders(OWNER_TOKEN),
        payload: {
          body: '请审阅大坝渗流计算书',
          segments: [
            { kind: 'text', text: '请审阅 ' },
            {
              kind: 'resource',
              resource: {
                v: 1,
                type: 'file',
                id: FILE_ID,
                provider: 'files.workspace',
                label: '大坝渗流计算书.pdf',
              },
            },
          ],
          mentions: [],
          attachments: [],
          attachmentAccessTier: 'preview_only',
          clientMessageId: 'inline-mention-1',
        },
      });
      expect(mentionSend.statusCode, mentionSend.body).toBe(201);
      const created = mentionSend.json().item;
      expect(created.mentions[0].versionId).toBe(PINNED_VER_ID);
      expect(created.segments[1].resource.versionId).toBe(PINNED_VER_ID);
      expect(grantPayloads[0]).toMatchObject({
        accessTier: 'preview_only',
        attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
      });

      // 2. Editing a message to add a file reference also goes through bindMessageFileRefs & pins versionId
      const editRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/messages/${created.id}`,
        headers: authHeaders(OWNER_TOKEN),
        payload: {
          body: '补充图纸引用',
          segments: [
            {
              kind: 'resource',
              resource: {
                v: 1,
                type: 'drawing',
                id: FILE_ID,
                provider: 'files.workspace',
                label: '断面图.dwg',
              },
            },
          ],
          mentions: [],
          attachmentAccessTier: 'full',
        },
      });
      expect(editRes.statusCode, editRes.body).toBe(200);
      expect(editRes.json().item.mentions[0].versionId).toBe(PINNED_VER_ID);
      expect(grantPayloads[1]).toMatchObject({ accessTier: 'full' });

      // 3. Workflow card with card.actions[].fileRef grants & pins without sending displayName as actorLogin
      const cardRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/messages/card',
        headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
        payload: {
          conversationId: CONV_ID,
          senderUserId: OWNER_ID,
          senderDisplayName: '综合办张主任',
          cardKey: 'pm:handoff:test-1',
          body: '提资单已发布',
          attachments: [],
          mentions: [],
          card: {
            kind: 'handoff_updated',
            title: '跨专业提资',
            actions: [
              {
                id: 'preview-1',
                label: '预览图纸',
                kind: 'preview_file',
                fileRef: { v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } },
              },
            ],
          },
        },
      });
      expect(cardRes.statusCode, cardRes.body).toBe(201);
      expect(grantPayloads[2]?.actorLogin).toBeUndefined();
      expect(grantPayloads[2]?.attachments).toEqual([
        { v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } },
      ]);
    } finally {
      await app.close();
    }

    // 4. Missing config.fileApi MUST fail closed (503) when sending any file or file mention
    const { pool: noFilePool } = makeStatefulMessagePool();
    const noFileApp = await buildApp({
      pool: noFilePool,
      config: { ...TEST_CONFIG, fileApi: null },
      platformClient: makePlatformClient(),
      logger: false,
    });
    try {
      const failRes = await noFileApp.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: authHeaders(OWNER_TOKEN),
        payload: {
          body: '尝试在缺少 fileApi 配置时发送文件',
          attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
          clientMessageId: 'fail-closed-1',
        },
      });
      expect(failRes.statusCode).toBe(503);
      expect(failRes.json().error.code).toBe('FILE_SERVICE_NOT_CONFIGURED');
    } finally {
      await noFileApp.close();
    }
  });

  it('backfills pre-ReBAC historical messages with file attachments/mentions and records failures cleanly', async () => {
    const updatedRows: Array<{ id: string; attachments: string }> = [];
    const mockPool = {
      query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
        const sql = rawSql.replace(/\s+/g, ' ').trim();
        if (sql.includes('FROM msg_messages m INNER JOIN msg_conversations c')) {
          return {
            rows: [
              {
                id: '44444444-4444-4444-8444-000000000001',
                seq: 1,
                conversation_id: CONV_ID,
                project_id: 'proj-ydjm',
                sender_user_id: OWNER_ID,
                sender_login: 'func_sender',
                segments: null,
                mentions: [],
                attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
                card: null,
              },
              {
                id: '44444444-4444-4444-8444-000000000002',
                seq: 2,
                conversation_id: CONV_ID,
                project_id: 'proj-ydjm',
                sender_user_id: LATE_USER_ID,
                sender_login: null,
                segments: null,
                mentions: [{ v: 1, type: 'file', id: '99999999-9999-4999-8999-999999999999', provider: 'files.workspace' }],
                attachments: [],
                card: null,
              },
            ],
          };
        }
        if (sql.includes('SELECT user_id, visible_from_seq FROM msg_conversation_members')) {
          return { rows: [{ user_id: OWNER_ID, visible_from_seq: 0 }] };
        }
        if (sql.startsWith('UPDATE msg_messages SET attachments = $2::jsonb')) {
          updatedRows.push({ id: String(params[0]), attachments: String(params[1]) });
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as { messageId: string; attachments: Array<{ resourceId: string }> };
        if (body.messageId.endsWith('0002')) {
          return new Response(
            JSON.stringify({ error: { code: 'FORBIDDEN', message: '原发送人已无权限' } }),
            { status: 403 }
          );
        }
        return new Response(
          JSON.stringify({
            grantIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'],
            pinnedAttachments: body.attachments.map((a) => ({
              v: 1,
              resourceId: a.resourceId,
              revision: { mode: 'pinned', versionId: PINNED_VER_ID },
            })),
          }),
          { status: 201 }
        );
      })
    );

    const dry = await runMessageFileGrantsBackfill(mockPool, TEST_CONFIG, { apply: false });
    expect(dry).toMatchObject({ scanned: 2, withFileRefs: 2, granted: 0, dryRun: true });

    const applied = await runMessageFileGrantsBackfill(mockPool, TEST_CONFIG, { apply: true });
    expect(applied.granted).toBe(1);
    expect(applied.updatedMessages).toBe(1);
    expect(applied.failed).toHaveLength(1);
    expect(applied.failed[0]?.code).toBe('FORBIDDEN');
    expect(updatedRows[0]?.attachments).toContain(PINNED_VER_ID);
  });
});
