import { TodoItemSchema, WidgetDataSchema } from '@swhi/system-contracts';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import type { MessageApiConfig } from './config/env.js';
import { resolveMessageNotificationBuckets } from './routes/notification-dispatch.js';

const ORIGIN = 'http://127.0.0.1:5179';
const PROVIDER_TOKEN = '0123456789abcdef0123456789abcdef0123456789abcdef';
const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const USER_C = '33333333-3333-4333-8333-333333333333';
const USER_MUTED = '44444444-4444-4444-8444-444444444444';
const CONV_ID = '55555555-5555-4555-8555-555555555555';
const MSG_ID = '66666666-6666-4666-8666-666666666666';

const TEST_CONFIG: MessageApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3005,
  databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
  platformApiInternalUrl: 'http://platform-api:3001',
  serviceId: 'system.message',
  serviceSecret: PROVIDER_TOKEN,
  providerToken: PROVIDER_TOKEN,
  appId: 'system.message',
  audienceOrigin: ORIGIN,
  sessionCookieName: 'swhi_message_session',
  trustedOrigins: [ORIGIN],
  statusRevalidateMs: 60_000,
};

describe('Phase 2 mute-aware notification routing & Todo/Widget providers', () => {
  it('filters notification recipients strictly by notify_level and excludes sender & agent slots', () => {
    const groupBuckets = resolveMessageNotificationBuckets({
      conversationKind: 'project',
      senderUserId: USER_A,
      mentions: [
        { v: 1, type: 'user', id: USER_B, provider: 'system.platform', label: '李工' },
        { v: 1, type: 'user', id: 'all', provider: 'system.message', label: '所有人' },
      ],
      members: [
        { userId: USER_A, notifyLevel: 'all' },
        { userId: USER_B, notifyLevel: 'mentions' },
        { userId: USER_C, notifyLevel: 'mentions' },
        { userId: USER_MUTED, notifyLevel: 'none' },
        { userId: '99999999-9999-4999-8999-999999999999', notifyLevel: 'all', memberKind: 'agent' },
      ],
    });

    expect(groupBuckets).toEqual([
      { reason: 'mention_me', recipientUserIds: [USER_B] },
      { reason: 'mention_all', recipientUserIds: [USER_C] },
    ]);

    // Direct chat with peer on 'mentions' level suppresses un-mentioned DM push
    const quietDm = resolveMessageNotificationBuckets({
      conversationKind: 'direct',
      senderUserId: USER_A,
      mentions: [],
      members: [
        { userId: USER_A, notifyLevel: 'all' },
        { userId: USER_B, notifyLevel: 'mentions' },
      ],
    });
    expect(quietDm).toEqual([]);
  });

  it('serves contract-valid Todo items and unread/mention Widget payloads', async () => {
    const pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('AS mention_count')) {
          return {
            rows: [
              { unread_count: 4, mention_count: 1, notify_level: 'all' },
              { unread_count: 9, mention_count: 0, notify_level: 'none' },
              { unread_count: 5, mention_count: 0, notify_level: 'mentions' },
            ],
          };
        }
        if (sql.includes('FROM msg_message_mentions mmn')) {
          return {
            rows: [
              {
                id: MSG_ID,
                seq: 8,
                conversation_id: CONV_ID,
                conv_title: '青溪水库施工图群',
                sender_display_name: '水工设总',
                body: '@结构李工 请核对溢洪道消力池底板厚度',
                created_at: new Date('2026-12-22T09:30:00.000Z'),
                last_read_seq: 3,
                mention_id: USER_B,
              },
            ],
          };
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

    const app = await buildApp({
      pool,
      config: TEST_CONFIG,
      platformClient,
      logger: false,
    });

    try {
      const authHeader = { authorization: `Bearer ${PROVIDER_TOKEN}` };

      const todoRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/todos',
        headers: authHeader,
        payload: {
          appId: 'system.message',
          providerId: 'system.message.mentions',
          userId: USER_B,
          status: 'open',
        },
      });
      expect(todoRes.statusCode).toBe(200);
      const todos = todoRes.json() as unknown[];
      expect(todos).toHaveLength(1);
      const parsedTodo = TodoItemSchema.safeParse(todos[0]);
      expect(parsedTodo.success).toBe(true);
      if (parsedTodo.success) {
        expect(parsedTodo.data.deepLink.route).toBe(`/conversations/${CONV_ID}?msg=${MSG_ID}`);
      }

      const unreadWidgetRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-unread',
        headers: authHeader,
        payload: {
          appId: 'system.message',
          providerId: 'system.message.unread',
          widgetId: 'system.message.unread',
          userId: USER_B,
        },
      });
      expect(unreadWidgetRes.statusCode).toBe(200);
      const parsedMetric = WidgetDataSchema.safeParse(unreadWidgetRes.json());
      expect(parsedMetric.success).toBe(true);
      // Muted ('none' with 9 unread, 'mentions' with 0 mentions) excluded -> exact 4 effective unread!
      if (parsedMetric.success && parsedMetric.data.kind === 'metric') {
        expect(parsedMetric.data.value).toBe('4');
      }

      const mentionsWidgetRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-mentions',
        headers: authHeader,
        payload: {
          appId: 'system.message',
          providerId: 'system.message.mentions',
          widgetId: 'system.message.mentions',
          userId: USER_B,
        },
      });
      expect(mentionsWidgetRes.statusCode).toBe(200);
      const parsedList = WidgetDataSchema.safeParse(mentionsWidgetRes.json());
      expect(parsedList.success).toBe(true);
      if (parsedList.success && parsedList.data.kind === 'list') {
        expect(parsedList.data.items).toHaveLength(1);
        expect(parsedList.data.items[0]!.badge).toBe('@我');
      }
    } finally {
      await app.close();
    }
  });
});
