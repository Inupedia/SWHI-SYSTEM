import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256Hex } from '../auth/crypto.js';
import { buildPlatformApiApp, type PlatformApiInstance } from '../app.js';
import { loadConfig } from '../config/env.js';

const APP_ORIGIN = 'https://3110.factory.example.internal';
const BROWSER_ORIGIN = 'http://127.0.0.1:5173';
const PUBLISHER_SECRET = 'p'.repeat(43);
const SDK_SECRET = 's'.repeat(43);

const CREDENTIALS = [
  {
    id: 'factory-publisher',
    appId: 'factory.publisher',
    audienceOrigin: APP_ORIGIN,
    secretHash: sha256Hex(PUBLISHER_SECRET),
  },
  {
    id: 'sdk-current',
    appId: 'example.sdk-test',
    audienceOrigin: 'https://5174.example.internal',
    secretHash: sha256Hex(SDK_SECRET),
  },
];

function makeManifest(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    id: 'factory.generated.calc-01',
    version: '1.0.0',
    name: '科学计算器',
    icon: 'icon:tools',
    category: 'utilities',
    trustMode: 'trusted_internal',
    entry: `${APP_ORIGIN}/releases/1.0.0/index.html`,
    allowedOrigins: [APP_ORIGIN],
    capabilities: ['theme:read', 'window:title'],
    sdkVersion: { min: 1, max: 1 },
    ...overrides,
  };
}

const publisherHeaders = {
  'x-swhi-service-id': 'factory-publisher',
  'x-swhi-service-secret': PUBLISHER_SECRET,
};
const sdkHeaders = {
  'x-swhi-service-id': 'sdk-current',
  'x-swhi-service-secret': SDK_SECRET,
};

describe('trusted publisher routes — auth & namespace rejection (AF-S5)', () => {
  let api: PlatformApiInstance;
  let noCredentialApi: PlatformApiInstance;

  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://swhi_app:pw@127.0.0.1:54329/swhi_system_test',
    TRUSTED_ORIGINS: BROWSER_ORIGIN,
    ALLOWED_APP_ORIGINS: `${APP_ORIGIN},https://5174.example.internal`,
    INTERNAL_SERVICE_CREDENTIALS: JSON.stringify(CREDENTIALS),
  });

  // Route-level rejection happens before any DB access; a throwing stub proves it.
  const unreachablePool = {
    query: async () => {
      throw new Error('database must not be reached before validation');
    },
    connect: async () => {
      throw new Error('database must not be reached before validation');
    },
  } as unknown as Pool;

  beforeAll(async () => {
    api = buildPlatformApiApp({ config, pool: unreachablePool, logger: false });
    await api.app.ready();

    noCredentialApi = buildPlatformApiApp({
      config: loadConfig({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://swhi_app:pw@127.0.0.1:54329/swhi_system_test',
        TRUSTED_ORIGINS: BROWSER_ORIGIN,
      }),
      pool: unreachablePool,
      logger: false,
    });
    await noCredentialApi.app.ready();
  });

  afterAll(async () => {
    if (api) await api.close();
    if (noCredentialApi) await noCredentialApi.close();
  });

  it('rejects missing, browser-origin, and non-publisher service credentials', async () => {
    const missing = await noCredentialApi.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      payload: {},
    });
    expect(missing.statusCode).toBe(503);

    const browser = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: { ...publisherHeaders, origin: BROWSER_ORIGIN },
      payload: {},
    });
    expect(browser.statusCode).toBe(401);

    const wrongService = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: sdkHeaders,
      payload: {},
    });
    expect(wrongService.statusCode).toBe(403);
    expect(wrongService.json()).toMatchObject({ error: { code: 'PUBLISHER_FORBIDDEN' } });
  });

  it('rejects non-factory ids, manifest mismatches, and disallowed capabilities before touching the DB', async () => {
    const base = {
      manifest: makeManifest(),
      enabled: true,
      userId: '11111111-1111-4111-8111-111111111111',
      expectedRevision: 0,
      operationId: 'op-route-0001',
    };

    for (const appId of ['factory.workspace', 'other.app', 'factory.generated.X']) {
      const response = await api.app.inject({
        method: 'POST',
        url: '/api/v1/internal/app-factory/publish',
        headers: publisherHeaders,
        payload: { ...base, appId },
      });
      expect(response.statusCode).toBe(400);
    }

    const mismatch = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: publisherHeaders,
      payload: { ...base, appId: 'factory.generated.calc-01', manifest: makeManifest({ id: 'factory.generated.other-01' }) },
    });
    expect(mismatch.statusCode).toBe(400);

    const capability = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: publisherHeaders,
      payload: {
        ...base,
        appId: 'factory.generated.calc-01',
        manifest: makeManifest({ capabilities: ['notification:create'] }),
      },
    });
    expect(capability.statusCode).toBe(400);
    expect(capability.json()).toMatchObject({ error: { code: 'CAPABILITY_NOT_ALLOWED' } });

    const testing = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: publisherHeaders,
      payload: {
        ...base,
        appId: 'factory.generated.calc-01',
        manifest: makeManifest({ category: 'testing' }),
      },
    });
    expect(testing.statusCode).toBe(400);
    expect(testing.json()).toMatchObject({ error: { code: 'TESTING_APP_FORBIDDEN' } });

    const unpublish = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/unpublish',
      headers: publisherHeaders,
      payload: {
        appId: 'factory.workspace',
        userId: '11111111-1111-4111-8111-111111111111',
        expectedRevision: 1,
        operationId: 'op-route-0002',
      },
    });
    expect(unpublish.statusCode).toBe(400);
  });

  it('rejects unauthenticated browser calls to user preview/access-ticket endpoints', async () => {
    for (const url of [
      '/api/v1/me/app-factory/previews/11111111-1111-4111-8111-111111111111',
      '/api/v1/me/apps/factory.generated.calc-01/access-ticket',
    ]) {
      const response = await api.app.inject({ method: 'POST', url });
      expect(response.statusCode).toBe(401);
    }
  });

  it('protects GET /api/v1/internal/app-factory/operations/:operationId and returns lookup results', async () => {
    const unauth = await api.app.inject({
      method: 'GET',
      url: '/api/v1/internal/app-factory/operations/op-reconcile-001',
    });
    expect(unauth.statusCode).toBe(401);

    const wrongService = await api.app.inject({
      method: 'GET',
      url: '/api/v1/internal/app-factory/operations/op-reconcile-001',
      headers: sdkHeaders,
    });
    expect(wrongService.statusCode).toBe(403);

    const shortId = await api.app.inject({
      method: 'GET',
      url: '/api/v1/internal/app-factory/operations/short',
      headers: publisherHeaders,
    });
    expect(shortId.statusCode).toBe(400);

    const mockPool = {
      query: async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM app_factory_publish_operations')) {
          if (params?.[0] === 'op-committed-001') {
            return {
              rows: [{
                action: 'publish',
                app_id: 'factory.generated.calc-01',
                user_id: '11111111-1111-4111-8111-111111111111',
                revision: 3,
              }],
            };
          }
          return { rows: [] };
        }
        if (sql.includes('FROM apps WHERE id = $1')) {
          return { rows: [{ id: 'factory.generated.calc-01', enabled: true, revision: 3 }] };
        }
        return { rows: [] };
      },
    } as unknown as Pool;

    const lookupApi = buildPlatformApiApp({ config, pool: mockPool, logger: false });
    await lookupApi.app.ready();
    try {
      const found = await lookupApi.app.inject({
        method: 'GET',
        url: '/api/v1/internal/app-factory/operations/op-committed-001?appId=factory.generated.calc-01',
        headers: publisherHeaders,
      });
      expect(found.statusCode).toBe(200);
      expect(found.json()).toEqual({
        found: true,
        operation: {
          operationId: 'op-committed-001',
          action: 'publish',
          appId: 'factory.generated.calc-01',
          userId: '11111111-1111-4111-8111-111111111111',
          revision: 3,
        },
        app: {
          appId: 'factory.generated.calc-01',
          enabled: true,
          revision: 3,
        },
      });

      const missing = await lookupApi.app.inject({
        method: 'GET',
        url: '/api/v1/internal/app-factory/operations/op-missing-001?appId=factory.generated.calc-01',
        headers: publisherHeaders,
      });
      expect(missing.statusCode).toBe(200);
      expect(missing.json()).toMatchObject({ found: false, operation: null });
    } finally {
      await lookupApi.close();
    }
  });
});
