import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { SessionStatusRevalidator } from './auth/session-revalidator.js';
import { messageCsrfToken, sha256Hex } from './auth/session.js';
import type { MessageApiConfig } from './config/env.js';
import { MessageEventBus, type MessageStreamEnvelope, type MessageStreamEvent } from './events/bus.js';

const ORIGIN = 'http://127.0.0.1:5179';
const TOKEN_A = 'phase3-token-user-a-0123456789abcdef';
const TOKEN_B = 'phase3-token-user-b-0123456789abcdef';
const TOKEN_STRANGER = 'phase3-token-stranger-0123456789abcdef';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const STRANGER_ID = '99999999-9999-4999-8999-999999999999';
const CONV_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_CONV_ID = '44444444-4444-4444-8444-444444444444';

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

describe('Phase 3 Multi-instance Outbox + PG NOTIFY bus & Last-Event-ID replay', () => {
  it('relays durable outbox events across instances without self-duplication and fans out ephemeral events', async () => {
    const outboxRows: Array<{
      seq: number;
      conversation_id: string;
      stream_event: MessageStreamEvent;
    }> = [];

    const sharedPool = {
      query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
        const sql = rawSql.replace(/\s+/g, ' ').trim();
        if (sql.includes('SELECT COALESCE(max(seq), 0)::text AS max_seq')) {
          const max = outboxRows.reduce((acc, r) => Math.max(acc, r.seq), 0);
          return { rows: [{ max_seq: String(max) }] };
        }
        if (sql.includes('FROM msg_event_outbox WHERE seq > $1 AND stream_event IS NOT NULL ORDER BY seq ASC')) {
          const after = Number(params[0] ?? 0);
          return {
            rows: outboxRows
              .filter((r) => r.seq > after)
              .map((r) => ({ seq: r.seq, stream_event: r.stream_event })),
          };
        }
        if (sql.includes('FROM msg_event_outbox WHERE seq > $1 AND stream_event IS NOT NULL AND')) {
          const after = Number(params[0] ?? 0);
          const convList = (params[1] as string[]) ?? [];
          const uid = String(params[2] ?? '');
          const limit = Number(params[3] ?? 201);
          const filtered = outboxRows
            .filter((r) => r.seq > after)
            .filter(
              (r) =>
                convList.includes(r.conversation_id) ||
                ('userId' in r.stream_event && r.stream_event.userId === uid)
            )
            .slice(0, limit);
          return { rows: filtered.map((r) => ({ seq: r.seq, stream_event: r.stream_event })) };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const busA = new MessageEventBus(sharedPool);
    const busB = new MessageEventBus(sharedPool);
    await busB.pollPeerOutboxOnce(); // initialize busB cursor at 0

    const receivedA: MessageStreamEnvelope[] = [];
    const receivedB: MessageStreamEnvelope[] = [];
    busA.subscribe((env) => receivedA.push(env));
    busB.subscribe((env) => receivedB.push(env));

    const msgEvent: MessageStreamEvent = {
      type: 'message.created',
      conversationId: CONV_ID,
      message: {
        id: '55555555-5555-4555-8555-555555555555',
        seq: 1,
        conversationId: CONV_ID,
        senderUserId: USER_A,
        senderDisplayName: '水工设总',
        body: '跨实例消息同步测试',
        mentions: [],
        attachments: [],
        linkedTaskId: null,
        createdAt: '2026-12-22T10:00:00.000Z',
      },
    };
    outboxRows.push({ seq: 1, conversation_id: CONV_ID, stream_event: msgEvent });
    busA.publish(msgEvent, 1);

    // Self-notification on busA must NOT duplicate
    await busA.handlePgNotification(
      JSON.stringify({ kind: 'outbox', seq: 1, instanceId: busA.instanceId })
    );
    expect(receivedA).toHaveLength(1);
    expect(receivedA[0]?.outboxSeq).toBe(1);

    // Peer notification on busB pulls seq=1 from outbox
    await busB.handlePgNotification(
      JSON.stringify({ kind: 'outbox', seq: 1, instanceId: busA.instanceId })
    );
    expect(receivedB).toHaveLength(1);
    expect(receivedB[0]?.outboxSeq).toBe(1);
    expect(receivedB[0]?.event.type).toBe('message.created');

    // Ephemeral typing event fans out to busB without writing outbox rows
    const typingEvent: MessageStreamEvent = {
      type: 'typing.updated',
      conversationId: CONV_ID,
      userId: USER_A,
      displayName: '水工设总',
      isTyping: true,
    };
    await busA.handlePgNotification(
      JSON.stringify({ kind: 'ephemeral', instanceId: busA.instanceId, event: typingEvent })
    );
    expect(receivedA).toHaveLength(1); // ignored own instanceId

    await busB.handlePgNotification(
      JSON.stringify({ kind: 'ephemeral', instanceId: busA.instanceId, event: typingEvent })
    );
    expect(receivedB).toHaveLength(2);
    expect(receivedB[1]?.event.type).toBe('typing.updated');
    expect(receivedB[1]?.outboxSeq).toBeUndefined();

    // Scoped Last-Event-ID replay: excludes OTHER_CONV_ID and flags fullSyncRequired when exceeding window
    outboxRows.push({
      seq: 2,
      conversation_id: OTHER_CONV_ID,
      stream_event: { ...msgEvent, conversationId: OTHER_CONV_ID },
    });
    outboxRows.push({
      seq: 3,
      conversation_id: CONV_ID,
      stream_event: {
        type: 'conversation.updated',
        conversationId: CONV_ID,
        title: '更新后的群名',
      },
    });

    const replayOk = await busB.replaySince({
      afterSeq: 0,
      userId: USER_B,
      allowedConversationIds: new Set([CONV_ID]),
      maxReplay: 5,
    });
    expect(replayOk.fullSyncRequired).toBe(false);
    expect(replayOk.envelopes.map((e) => e.outboxSeq)).toEqual([1, 3]);

    const replayOverflow = await busB.replaySince({
      afterSeq: 0,
      userId: USER_B,
      allowedConversationIds: new Set([CONV_ID]),
      maxReplay: 1,
    });
    expect(replayOverflow.fullSyncRequired).toBe(true);
    expect(replayOverflow.envelopes).toHaveLength(0);

    await busA.close();
    await busB.close();
  });
});

describe('Phase 3 Batched & TTL-cached SessionStatusRevalidator', () => {
  it('batches N SSE subscribers into 1 DB query and 1 cached platform status check, and closes locked sessions', async () => {
    const dbSelectSpy = vi.fn(async () => ({
      rows: [
        { id: 'sess-1', expires_at: new Date(Date.now() + 3600_000) },
        { id: 'sess-2', expires_at: new Date(Date.now() + 3600_000) },
      ],
    }));
    const pool = { query: dbSelectSpy } as unknown as Pool;

    let currentStatus: 'active' | 'locked' = 'active';
    const checkSpy = vi.fn(async () => ({
      status: currentStatus,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    }));
    const platformClient: PlatformAuthClient = {
      redeemLaunchTicket: vi.fn(async () => null),
      checkBusinessSessionStatus: checkSpy,
    };

    const revalidator = new SessionStatusRevalidator(pool, platformClient, {
      tickIntervalMs: 60_000,
      cacheTtlMs: 15_000,
    });

    let aliveCount = 0;
    let lockedCount = 0;
    const unsubs = [1, 2, 3, 4].map((idx) =>
      revalidator.register({
        sessionId: idx <= 2 ? 'sess-1' : 'sess-2',
        platformBusinessSessionId: 'shared-pbs-1',
        onAlive: () => {
          aliveCount += 1;
        },
        onExpired: () => {},
        onLocked: () => {
          lockedCount += 1;
        },
      })
    );

    await revalidator.runTick();
    expect(dbSelectSpy).toHaveBeenCalledTimes(1);
    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(aliveCount).toBe(4);

    // Second tick within TTL reuses cached platform session status (0 extra HTTP calls!)
    await revalidator.runTick();
    expect(dbSelectSpy).toHaveBeenCalledTimes(2);
    expect(checkSpy).toHaveBeenCalledTimes(1);
    expect(aliveCount).toBe(8);

    // After expiring cache -> desktop lock propagates to SSE subscribers
    const expiredRevalidator = new SessionStatusRevalidator(pool, platformClient, {
      tickIntervalMs: 60_000,
      cacheTtlMs: 0,
    });
    currentStatus = 'locked';
    for (const u of unsubs) u();
    expiredRevalidator.register({
      sessionId: 'sess-1',
      platformBusinessSessionId: 'shared-pbs-1',
      onAlive: () => {},
      onExpired: () => {},
      onLocked: () => {
        lockedCount += 1;
      },
    });
    await expiredRevalidator.runTick();
    expect(lockedCount).toBe(1);

    revalidator.close();
    expiredRevalidator.close();
  });
});

describe('Phase 3 Denormalized unread counters, /typing, and /read routes', () => {
  it('increments denormalized unread/mention counters on send, resets on /read with conversation.read event, and enforces membership on /typing', async () => {
    const sessions = new Map([
      [
        sha256Hex(TOKEN_A),
        {
          id: 's-a',
          token_hash: sha256Hex(TOKEN_A),
          platform_business_session_id: 'pbs-a',
          user_id: USER_A,
          user_login: 'lead_a',
          user_display_name: '水工设总',
          user_roles: ['employee'],
          expires_at: new Date(Date.now() + 3600_000),
          last_verified_at: new Date(),
        },
      ],
      [
        sha256Hex(TOKEN_B),
        {
          id: 's-b',
          token_hash: sha256Hex(TOKEN_B),
          platform_business_session_id: 'pbs-b',
          user_id: USER_B,
          user_login: 'eng_b',
          user_display_name: '林知夏',
          user_roles: ['employee'],
          expires_at: new Date(Date.now() + 3600_000),
          last_verified_at: new Date(),
        },
      ],
      [
        sha256Hex(TOKEN_STRANGER),
        {
          id: 's-x',
          token_hash: sha256Hex(TOKEN_STRANGER),
          platform_business_session_id: 'pbs-x',
          user_id: STRANGER_ID,
          user_login: 'stranger',
          user_display_name: '外部人员',
          user_roles: ['employee'],
          expires_at: new Date(Date.now() + 3600_000),
          last_verified_at: new Date(),
        },
      ],
    ]);

    const memberState = new Map([
      [
        USER_A,
        { user_id: USER_A, role: 'owner', last_read_seq: 0, unread_count: 0, unread_mention_count: 0 },
      ],
      [
        USER_B,
        { user_id: USER_B, role: 'member', last_read_seq: 0, unread_count: 0, unread_mention_count: 0 },
      ],
    ]);
    let outboxSeq = 0;

    const pool = {
      query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
        const sql = rawSql.replace(/\s+/g, ' ').trim();
        if (sql.includes('FROM msg_business_sessions')) {
          const found = sessions.get(String(params[0]));
          return { rows: found ? [found] : [] };
        }
        if (sql.startsWith('SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2')) {
          const isMember = params[0] === CONV_ID && memberState.has(String(params[1]));
          return { rows: isMember ? [{ '?column?': 1 }] : [] };
        }
        if (sql.includes('SELECT c.project_id, c.kind, cm.role, cm.visible_from_seq')) {
          const m = params[0] === CONV_ID ? memberState.get(String(params[1])) : undefined;
          return {
            rows: m ? [{ project_id: 'QX-2026', kind: 'project', role: m.role, visible_from_seq: 0 }] : [],
          };
        }
        if (sql.startsWith('INSERT INTO msg_messages')) {
          return {
            rows: [
              {
                id: '66666666-6666-4666-8666-666666666666',
                seq: 1,
                conversation_id: CONV_ID,
                sender_user_id: params[1],
                sender_display_name: params[2],
                body: params[3],
                segments: params[4] ? JSON.parse(String(params[4])) : null,
                mentions: JSON.parse(String(params[5])),
                attachments: [],
                sender_kind: 'user',
                status: 'complete',
                linked_task_id: null,
                created_at: new Date('2026-12-22T10:05:00.000Z'),
              },
            ],
          };
        }
        if (sql.includes('SET last_read_seq = CASE') && sql.includes('unread_mention_count = CASE')) {
          const senderId = String(params[1]);
          const seq = Number(params[2]);
          const mentionedIds = (params[3] as string[]) ?? [];
          const hasAll = Boolean(params[4]);
          for (const m of memberState.values()) {
            if (m.user_id === senderId) {
              m.last_read_seq = Math.max(m.last_read_seq, seq);
              m.unread_count = 0;
              m.unread_mention_count = 0;
            } else {
              m.unread_count += 1;
              if (hasAll || mentionedIds.includes(m.user_id)) m.unread_mention_count += 1;
            }
          }
          return { rows: [] };
        }
        if (sql.startsWith('INSERT INTO msg_event_outbox')) {
          outboxSeq += 1;
          return { rows: [{ seq: outboxSeq }] };
        }
        if (sql.includes('COALESCE(cm.unread_count, 0) AS unread_count')) {
          const m = memberState.get(String(params[0]));
          if (!m) return { rows: [] };
          return {
            rows: [
              {
                id: CONV_ID,
                kind: 'project',
                title: '青溪水库设计群',
                project_id: 'QX-2026',
                created_at: new Date('2026-12-22T09:00:00.000Z'),
                updated_at: new Date('2026-12-22T10:05:00.000Z'),
                notify_level: 'all',
                pinned_at: null,
                archived_at: null,
                last_message_preview: '@林知夏 请确认泄洪洞衬砌厚度',
                last_message_at: new Date('2026-12-22T10:05:00.000Z'),
                member_count: 2,
                unread_count: m.unread_count,
                has_unread_mention_me: m.unread_mention_count > 0,
              },
            ],
          };
        }
        if (sql.startsWith('WITH prev AS (')) {
          const m = params[0] === CONV_ID ? memberState.get(String(params[1])) : undefined;
          if (!m) return { rows: [] };
          const prevSeq = m.last_read_seq;
          const nextSeq = Math.max(prevSeq, Number(params[2]));
          m.last_read_seq = nextSeq;
          if (nextSeq >= 1) {
            m.unread_count = 0;
            m.unread_mention_count = 0;
          }
          return { rows: [{ prev_seq: prevSeq, last_read_seq: nextSeq }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const platformClient: PlatformAuthClient = {
      redeemLaunchTicket: vi.fn(async () => null),
      checkBusinessSessionStatus: vi.fn(async () => ({
        status: 'active' as const,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      })),
    };

    const app = await buildApp({ pool, config: TEST_CONFIG, platformClient, logger: false });
    try {
      // Stranger cannot post typing status -> 403
      const strangerTyping = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/typing`,
        headers: authHeaders(TOKEN_STRANGER),
        payload: { isTyping: true },
      });
      expect(strangerTyping.statusCode).toBe(403);

      // Member posts typing status -> 200
      const memberTyping = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/typing`,
        headers: authHeaders(TOKEN_A),
        payload: { isTyping: true },
      });
      expect(memberTyping.statusCode).toBe(200);
      expect(memberTyping.json()).toEqual({ ok: true });

      // User A sends a message mentioning User B -> increments B's denormalized counters
      const sendRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers: authHeaders(TOKEN_A),
        payload: {
          body: '@林知夏 请确认泄洪洞衬砌厚度',
          mentions: [{ v: 1, type: 'user', id: USER_B, provider: 'system.platform', label: '林知夏' }],
        },
      });
      expect(sendRes.statusCode).toBe(201);

      const listBeforeRead = await app.inject({
        method: 'GET',
        url: '/api/v1/conversations',
        headers: { cookie: `swhi_message_session=${TOKEN_B}` },
      });
      expect(listBeforeRead.statusCode).toBe(200);
      expect(listBeforeRead.json().items[0]).toMatchObject({
        id: CONV_ID,
        unreadCount: 1,
        hasUnreadMentionMe: true,
      });

      // User B marks seq=1 read -> resets unread & mention counters
      const readRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/read`,
        headers: authHeaders(TOKEN_B),
        payload: { lastReadSeq: 1 },
      });
      expect(readRes.statusCode).toBe(200);
      expect(readRes.json()).toEqual({ ok: true, lastReadSeq: 1 });

      const listAfterRead = await app.inject({
        method: 'GET',
        url: '/api/v1/conversations',
        headers: { cookie: `swhi_message_session=${TOKEN_B}` },
      });
      expect(listAfterRead.json().items[0]).toMatchObject({
        id: CONV_ID,
        unreadCount: 0,
        hasUnreadMentionMe: false,
      });
    } finally {
      await app.close();
    }
  });
});
