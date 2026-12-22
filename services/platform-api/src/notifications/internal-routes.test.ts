import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildPlatformApiApp } from '../app.js';
import { sha256Hex } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';

const SERVICE_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
const GRANTED_USER = '11111111-1111-4111-8111-111111111111';
const UNGRANTED_USER = '22222222-2222-4222-8222-222222222222';

function makeConfig(): PlatformApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3001,
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
    sessionCookieName: 'swhi_session',
    sessionTtlMs: 3600_000,
    cookieSecure: false,
    csrfSecret: 'test-csrf-secret-0123456789abcdef',
    trustedOrigins: ['http://127.0.0.1:5173'],
    allowedAppOrigins: ['http://127.0.0.1:5179'],
    businessTimezone: 'Asia/Shanghai',
    loginRateLimitMax: 10,
    loginRateLimitWindowMs: 60_000,
    serviceCredentials: new Map([
      [
        'system.message',
        {
          id: 'system.message',
          appId: 'system.message',
          audienceOrigin: 'http://127.0.0.1:5179',
          secretHash: sha256Hex(SERVICE_SECRET),
        },
      ],
    ]),
    remoteProviders: [],
    enterprise: null,
    appFactoryPublisherServiceId: 'factory.publisher',
    appFactoryInternalUrl: null,
    appFactoryInternalToken: null,
    diagnosticsEnabled: false,
  } as unknown as PlatformApiConfig;
}

describe('POST /api/v1/internal/notifications/deliver', () => {
  it('enforces service credentials and delivers deep-linked notifications only to granted recipients', async () => {
    const insertedNotifications: Array<Record<string, unknown>> = [];
    const pool = {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        if (sql.includes('FROM app_grants g') && sql.includes('INNER JOIN apps a')) {
          const requested = params[1] as string[];
          const rows = requested.includes(GRANTED_USER)
            ? [{ user_id: GRANTED_USER, manifest: { name: '即时通讯' } }]
            : [];
          return { rows };
        }
        if (sql.includes('INSERT INTO notifications')) {
          insertedNotifications.push({
            recipients: params[0],
            sourceAppId: params[1],
            sourceLabel: params[2],
            title: params[3],
            body: params[4],
            action: JSON.parse(String(params[5])),
          });
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const instance = buildPlatformApiApp({ config: makeConfig(), pool });
    try {
      const unauth = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/notifications/deliver',
        payload: {
          recipientUserIds: [GRANTED_USER],
          title: '未授权投递',
          body: '不应写入',
        },
      });
      expect(unauth.statusCode).toBe(401);

      const res = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/notifications/deliver',
        headers: {
          'x-swhi-service-id': 'system.message',
          'x-swhi-service-secret': SERVICE_SECRET,
        },
        payload: {
          recipientUserIds: [GRANTED_USER, UNGRANTED_USER],
          title: '水工设总 在「青溪水库群」提及了你',
          body: '@结构李工 请核对溢洪道控制段高程',
          route: '/conversations/33333333-3333-4333-8333-333333333333?msg=44444444-4444-4444-8444-444444444444',
          actionLabel: '定位消息',
        },
      });

      expect(res.statusCode).toBe(201);
      expect((res.json() as { deliveredCount: number }).deliveredCount).toBe(1);
      expect(insertedNotifications).toHaveLength(1);
      expect(insertedNotifications[0]).toMatchObject({
        recipients: [GRANTED_USER],
        sourceAppId: 'system.message',
        sourceLabel: '即时通讯（应用消息）',
        action: {
          kind: 'open-app',
          appId: 'system.message',
          route:
            '/conversations/33333333-3333-4333-8333-333333333333?msg=44444444-4444-4444-8444-444444444444',
          label: '定位消息',
        },
      });
    } finally {
      await instance.close();
    }
  });
});
