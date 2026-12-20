import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import { messageCsrfToken, sha256Hex } from './auth/session.js';
import type { MessageApiConfig } from './config/env.js';

const ORIGIN = 'http://127.0.0.1:5179';
const SESSION_TOKEN = 'message-api-session-token-0123456789abcdef';
const TOKEN_HASH = sha256Hex(SESSION_TOKEN);
const CSRF_TOKEN = messageCsrfToken(SESSION_TOKEN);
const USER_ID = '11111111-1111-4111-8111-111111111111';
const PEER_ID = '22222222-2222-4222-8222-222222222222';
const CONV_ID = '33333333-3333-4333-8333-333333333333';
const MSG_ID = '44444444-4444-4444-8444-444444444444';
const TASK_ID = '55555555-5555-4555-8555-555555555555';
const FILE_ID = '66666666-6666-4666-8666-666666666666';

function makeConfig(): MessageApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3004,
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
    platformApiInternalUrl: 'http://platform-api:3001',
    serviceId: 'system.message',
    serviceSecret: 'dev-message-service-secret',
    appId: 'system.message',
    audienceOrigin: ORIGIN,
    sessionCookieName: 'swhi_message_session',
    trustedOrigins: [ORIGIN],
  };
}

function makeMockPool() {
  const conversations: Array<Record<string, unknown>> = [];
  const members: Array<{ conversation_id: string; user_id: string }> = [];
  const messages: Array<Record<string, unknown>> = [];
  const mentions: Array<Record<string, unknown>> = [];
  const outbox: Array<Record<string, unknown>> = [];

  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM msg_business_sessions')) {
        if (params[0] === TOKEN_HASH) {
          return {
            rows: [
              {
                id: 'sess-1',
                user_id: USER_ID,
                user_login: 'hydraulic_lead',
                user_display_name: '水工设总',
                user_roles: ['employee'],
              },
            ],
          };
        }
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO msg_conversations')) {
        const row = {
          id: CONV_ID,
          kind: params[0],
          title: params[1],
          project_id: params[2],
          created_by_user_id: params[3],
          created_at: new Date('2026-12-20T09:00:00.000Z'),
          updated_at: new Date('2026-12-20T09:00:00.000Z'),
        };
        conversations.push(row);
        return { rows: [row] };
      }
      if (sql.includes('INSERT INTO msg_conversation_members')) {
        members.push({ conversation_id: String(params[0]), user_id: String(params[1]) });
        return { rows: [] };
      }
      if (sql.includes('SELECT c.project_id')) {
        const isMember = members.some(
          (m) => m.conversation_id === params[0] && m.user_id === params[1]
        );
        return { rows: isMember ? [{ project_id: 'proj-ydjm' }] : [] };
      }
      if (sql.includes('WHERE conversation_id = $1 AND sender_user_id = $2 AND client_message_id = $3')) {
        const found = messages.find(
          (m) => m.conversation_id === params[0] && m.client_message_id === params[2]
        );
        return { rows: found ? [found] : [] };
      }
      if (sql.includes('INSERT INTO msg_messages')) {
        const row = {
          id: MSG_ID,
          seq: messages.length + 1,
          conversation_id: params[0],
          sender_user_id: params[1],
          sender_display_name: params[2],
          body: params[3],
          mentions: JSON.parse(String(params[4])),
          attachments: JSON.parse(String(params[5])),
          linked_task_id: null,
          client_message_id: params[6],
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
        outbox.push({ event_type: 'message.sent', conversation_id: params[0], project_id: params[2] });
        return { rows: [] };
      }
      if (sql.includes('UPDATE msg_messages m')) {
        const found = messages.find((m) => m.id === params[0]);
        if (!found) return { rows: [] };
        found.linked_task_id = params[1];
        return { rows: [found] };
      }
      return { rows: [] };
    }),
  } as unknown as Pool;

  return { pool, conversations, messages, mentions, outbox };
}

describe('@swhi/message-api', () => {
  it('creates a project conversation, sends a message with @mentions + FileRef idempotently, emits outbox event, and links a task', async () => {
    const { pool, mentions, outbox } = makeMockPool();
    const app = await buildApp({ pool, config: makeConfig(), logger: false });
    const headers = {
      origin: ORIGIN,
      cookie: `swhi_message_session=${SESSION_TOKEN}`,
      'x-csrf-token': CSRF_TOKEN,
    };

    try {
      const convRes = await app.inject({
        method: 'POST',
        url: '/api/v1/conversations',
        headers,
        payload: {
          kind: 'project',
          title: '水工地质协调群',
          projectId: 'proj-ydjm',
          memberUserIds: [PEER_ID],
        },
      });
      expect(convRes.statusCode).toBe(201);

      const sendPayload = {
        body: '@地质专业李工 请提供3号隧洞最新设计条件',
        clientMessageId: 'cli-msg-001',
        mentions: [
          { v: 1, type: 'user', id: PEER_ID, provider: 'system.platform', label: '地质专业李工' },
          { v: 1, type: 'project', id: 'proj-ydjm', provider: 'production.management', label: '引大济岷工程' },
        ],
        attachments: [
          { v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } },
        ],
      };

      const msgRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers,
        payload: sendPayload,
      });
      expect(msgRes.statusCode).toBe(201);
      expect(mentions).toHaveLength(2);
      expect(outbox).toHaveLength(1);
      expect(outbox[0]?.event_type).toBe('message.sent');

      // Idempotent retry with same clientMessageId returns HTTP 200 without duplicating
      const dupRes = await app.inject({
        method: 'POST',
        url: `/api/v1/conversations/${CONV_ID}/messages`,
        headers,
        payload: sendPayload,
      });
      expect(dupRes.statusCode).toBe(200);
      expect(outbox).toHaveLength(1);

      // Link a Collaboration Task back to the source message
      const linkRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/messages/${MSG_ID}/task-link`,
        headers,
        payload: { taskId: TASK_ID },
      });
      expect(linkRes.statusCode).toBe(200);
      expect((linkRes.json() as { item: { linkedTaskId: string } }).item.linkedTaskId).toBe(TASK_ID);
    } finally {
      await app.close();
    }
  });
});
