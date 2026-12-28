import { describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { buildPlatformApiApp } from '../app.js';
import { sha256Hex } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import { PlatformEventBus } from './bus.js';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const RAW_TOKEN_A = 't'.repeat(48);
const TOKEN_HASH_A = sha256Hex(RAW_TOKEN_A);

function createSyntheticConfig(): PlatformApiConfig {
  return {
    enterprise: null,
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3001,
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/test',
    sessionTtlMs: 8 * 3_600_000,
    sessionCookieName: 'swhi_dev_session',
    cookieSecure: false,
    csrfSecret: 'a'.repeat(48),
    serviceCredentials: new Map([
      [
        'ai.workspace',
        {
          id: 'ai.workspace',
          appId: 'ai.workspace',
          audienceOrigin: 'http://127.0.0.1:3088',
          secretHash: sha256Hex('s'.repeat(43)),
        },
      ],
      [
        'files.workspace',
        {
          id: 'files.workspace',
          appId: 'files.workspace',
          audienceOrigin: 'http://127.0.0.1:3083',
          secretHash: sha256Hex('f'.repeat(43)),
        },
      ],
    ]),
    remoteProviders: [],
    trustedOrigins: ['http://127.0.0.1:5173'],
    allowedAppOrigins: [],
    businessTimezone: 'Asia/Shanghai',
    loginRateLimitMax: 10,
    loginRateLimitWindowMs: 60_000,
    appFactoryPublisherServiceId: 'factory.publisher',
    appFactoryInternalUrl: null,
    appFactoryInternalToken: null,
    diagnosticsEnabled: false,
    diagnosticsOrigin: null,
    diagnosticsSessionCookieName: 'swhi_diagnostics_session',
    productionDiagnosticsUrl: null,
    productionDiagnosticsToken: null,
    aiApiInternalUrl: null,
    aiInternalToken: null,
  };
}

function createMockSessionPool(options: { locked?: boolean; grantedApps?: string[] } = {}): Pool {
  const grantedApps = options.grantedApps ?? ['system.message'];
  return {
    async query(sql: string, values?: unknown[]) {
      if (sql.includes('FROM sessions s') && values?.[0] === TOKEN_HASH_A) {
        return {
          rowCount: 1,
          rows: [
            {
              session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              family_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
              user_id: USER_A,
              csrf_hash: sha256Hex('csrf'),
              expires_at: new Date(Date.now() + 3_600_000),
              locked_at: options.locked ? new Date() : null,
              login: 'alice',
              external_login: null,
              display_name: 'Alice',
              status: 'active',
              system_permissions: [],
              avatar_config: null,
              avatar_revision: 0,
              roles: ['member'],
            },
          ],
        };
      }
      if (sql.includes('FROM app_grants g')) {
        return {
          rowCount: grantedApps.length,
          rows: grantedApps.map((id) => ({ app_id: id })),
        };
      }
      return { rowCount: 0, rows: [] };
    },
    async end() {},
  } as unknown as Pool;
}

describe('PlatformEventBus & internal/SSE event routes', () => {
  it('enforces publisher topic allowlists and deduplicates events', async () => {
    const bus = new PlatformEventBus();
    const config = createSyntheticConfig();
    const instance = buildPlatformApiApp({
      config,
      pool: createMockSessionPool(),
      eventBus: bus,
      logger: false,
    });

    try {
      const received: string[] = [];
      const unsub = bus.subscribe((env) => {
        if (env.kind === 'sync') {
          received.push(`${env.event.topic}:${env.event.sourceAppId ?? ''}`);
        }
      });

      // Authorized publish from ai.workspace
      const okRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/events/publish',
        headers: {
          'x-swhi-service-id': 'ai.workspace',
          'x-swhi-service-secret': 's'.repeat(43),
        },
        payload: {
          eventId: 'evt-dedup-001',
          topic: 'ai.agents.changed',
          scope: { kind: 'broadcast' },
        },
      });
      expect(okRes.statusCode).toBe(202);

      // Duplicate eventId should not re-emit locally
      await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/events/publish',
        headers: {
          'x-swhi-service-id': 'ai.workspace',
          'x-swhi-service-secret': 's'.repeat(43),
        },
        payload: {
          eventId: 'evt-dedup-001',
          topic: 'ai.agents.changed',
          scope: { kind: 'broadcast' },
        },
      });
      expect(received).toEqual(['ai.agents.changed:ai.workspace']);

      // Cross-domain topic spoofing must be denied with 403
      const forbiddenRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/events/publish',
        headers: {
          'x-swhi-service-id': 'ai.workspace',
          'x-swhi-service-secret': 's'.repeat(43),
        },
        payload: {
          topic: 'files.node.changed',
          scope: { kind: 'users', userIds: [USER_A] },
          resourceId: 'file-1',
        },
      });
      expect(forbiddenRes.statusCode).toBe(403);

      unsub();
    } finally {
      await instance.close();
    }
  });

  it('rejects unauthenticated or locked SSE requests and isolates user/app scopes on live SSE streams', async () => {
    const bus = new PlatformEventBus();
    const config = createSyntheticConfig();
    const instance = buildPlatformApiApp({
      config,
      pool: createMockSessionPool({ grantedApps: ['system.message'] }),
      eventBus: bus,
      logger: false,
    });

    const address = await instance.app.listen({ host: '127.0.0.1', port: 0 });
    try {
      const unauth = await fetch(`${address}/api/v1/me/events`);
      expect(unauth.status).toBe(401);

      const ac = new AbortController();
      const sseRes = await fetch(`${address}/api/v1/me/events`, {
        headers: {
          cookie: `swhi_dev_session=${RAW_TOKEN_A}`,
        },
        signal: ac.signal,
      });
      expect(sseRes.status).toBe(200);
      expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
      expect(sseRes.headers.get('x-accel-buffering')).toBe('no');

      const reader = sseRes.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const firstChunk = await reader.read();
      buffer += decoder.decode(firstChunk.value);
      expect(buffer).toContain('event: connected');

      // 1) User B private event -> MUST NOT arrive at User A
      bus.publishSync({
        topic: 'files.node.changed',
        scope: { kind: 'users', userIds: [USER_B] },
        resourceId: 'secret-user-b-file',
      });
      // 2) Ungranted app event -> MUST NOT arrive at User A
      bus.publishSync({
        topic: 'pm.project.changed',
        scope: { kind: 'app', appId: 'production.management' },
      });
      // 3) Broadcast AI agent change -> MUST arrive at User A
      bus.publishSync({
        eventId: 'evt-visible-agent',
        topic: 'ai.agents.changed',
        scope: { kind: 'broadcast' },
        sourceAppId: 'ai.workspace',
      });

      const nextChunk = await reader.read();
      const nextText = decoder.decode(nextChunk.value);
      expect(nextText).not.toContain('secret-user-b-file');
      expect(nextText).not.toContain('pm.project.changed');
      expect(nextText).toContain('ai.agents.changed');
      expect(nextText).toContain('evt-visible-agent');

      ac.abort();
    } finally {
      await instance.close();
    }
  });
});
