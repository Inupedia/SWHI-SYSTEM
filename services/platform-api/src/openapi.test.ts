import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { ApiErrorEnvelopeSchema } from '@swhi/system-contracts';
import { buildPlatformApiApp } from './app.js';
import { sha256Hex } from './auth/crypto.js';
import { IdentityUnavailable } from './auth/enterprise-client.js';
import type { PlatformApiConfig } from './config/env.js';
import { deriveCsrfToken } from './middleware/session.js';

const ORIGIN = 'http://127.0.0.1:5173';
const SESSION_COOKIE_NAME = 'swhi_dev_session';
const CSRF_SECRET = 'platform-openapi-test-csrf-secret-0123456789';
const SERVICE_SECRET = 's'.repeat(43);

function makeSyntheticConfig(overrides: Partial<PlatformApiConfig> = {}): PlatformApiConfig {
  return {
    enterprise: null,
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3001,
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_openapi_test',
    sessionTtlMs: 8 * 3_600_000,
    sessionCookieName: SESSION_COOKIE_NAME,
    cookieSecure: false,
    csrfSecret: CSRF_SECRET,
    serviceCredentials: new Map([
      [
        'production-svc',
        {
          id: 'production-svc',
          appId: 'production.management',
          audienceOrigin: 'https://production.example.internal',
          secretHash: sha256Hex(SERVICE_SECRET),
        },
      ],
    ]),
    remoteProviders: [],
    trustedOrigins: [ORIGIN],
    allowedAppOrigins: [],
    businessTimezone: 'Asia/Shanghai',
    loginRateLimitMax: 10,
    loginRateLimitWindowMs: 60_000,
    appFactoryPublisherServiceId: 'factory.publisher',
    appFactoryInternalUrl: null,
    appFactoryInternalToken: null,
    ...overrides,
  };
}

describe('@swhi/platform-api OpenAPI 3.1 contract & route validation', () => {
  it('exports a valid OpenAPI 3.1.0 document offline with 72 public operations, 0 internal paths, and 0 DB queries', async () => {
    const query = vi.fn(() => {
      throw new Error('DB query must never be invoked during offline OpenAPI export');
    });
    const connect = vi.fn(() => {
      throw new Error('DB connect must never be invoked during offline OpenAPI export');
    });
    const end = vi.fn(() => {
      throw new Error('DB end must never be invoked during offline OpenAPI export');
    });
    const failClosedPool = { query, connect, end } as unknown as Pool;

    const instance = buildPlatformApiApp({
      config: makeSyntheticConfig({ serviceCredentials: new Map() }),
      pool: failClosedPool,
      logger: false,
    });

    try {
      await instance.app.ready();
      const doc = instance.app.swagger() as {
        openapi?: string;
        info?: { title?: string; version?: string };
        components?: { securitySchemes?: Record<string, unknown> };
        paths?: Record<
          string,
          Record<
            string,
            {
              operationId?: string;
              summary?: string;
              tags?: string[];
              responses?: Record<string, unknown>;
            }
          >
        >;
      };

      expect(query).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
      expect(end).not.toHaveBeenCalled();

      expect(doc.openapi).toBe('3.1.0');
      expect(doc.info?.title).toBe('SWHI Platform API');
      expect(doc.info?.version).toBe('1.0.0');
      expect(doc.components?.securitySchemes).toHaveProperty('sessionCookie');
      expect(doc.components?.securitySchemes).toHaveProperty('diagnosticsSessionCookie');
      expect(doc.components?.securitySchemes).toHaveProperty('csrfToken');

      const paths = Object.keys(doc.paths ?? {}).sort();
      expect(paths).toEqual([
        '/api/v1/admin/apps',
        '/api/v1/admin/apps/{appId}',
        '/api/v1/admin/grants',
        '/api/v1/admin/storage/backend',
        '/api/v1/admin/storage/backend/test',
        '/api/v1/admin/storage/backends/s3',
        '/api/v1/admin/storage/blobs/locate',
        '/api/v1/admin/storage/blobs/lookup',
        '/api/v1/admin/storage/blobs/reconcile',
        '/api/v1/admin/storage/blobs/{blobId}/destroy',
        '/api/v1/admin/storage/locations/{locationId}/policy',
        '/api/v1/admin/storage/nodes/{nodeId}/policy',
        '/api/v1/admin/storage/overview',
        '/api/v1/admin/storage/remote-locations',
        '/api/v1/admin/storage/remote-locations/test',
        '/api/v1/admin/storage/remote-locations/{locationId}',
        '/api/v1/admin/users',
        '/api/v1/admin/users/{id}',
        '/api/v1/apps/{appId}/launch-ticket',
        '/api/v1/auth/avatar-lookup',
        '/api/v1/auth/change-password',
        '/api/v1/auth/lock',
        '/api/v1/auth/login',
        '/api/v1/auth/logout',
        '/api/v1/auth/session',
        '/api/v1/auth/unlock',
        '/api/v1/collaboration/relations',
        '/api/v1/collaboration/relations/{id}',
        '/api/v1/collaboration/resources/resolve',
        '/api/v1/collaboration/resources/search',
        '/api/v1/collaboration/tasks',
        '/api/v1/collaboration/tasks/{id}',
        '/api/v1/diagnostics/auth/logout',
        '/api/v1/diagnostics/auth/me',
        '/api/v1/diagnostics/auth/redeem-ticket',
        '/api/v1/diagnostics/connectivity-check',
        '/api/v1/diagnostics/overview',
        '/api/v1/diagnostics/probes/run',
        '/api/v1/diagnostics/traces',
        '/api/v1/me/ai-tools/commit',
        '/api/v1/me/ai-tools/plans/{planId}',
        '/api/v1/me/ai/availability',
        '/api/v1/me/app-factory/previews/{previewId}',
        '/api/v1/me/apps',
        '/api/v1/me/apps/{appId}/access-ticket',
        '/api/v1/me/avatar',
        '/api/v1/me/clipboard',
        '/api/v1/me/clipboard/history',
        '/api/v1/me/clipboard/history/{historyId}',
        '/api/v1/me/clipboard/pinboards',
        '/api/v1/me/clipboard/pinboards/{pinboardId}',
        '/api/v1/me/clipboard/pins',
        '/api/v1/me/clipboard/pins/{pinId}',
        '/api/v1/me/clipboard/settings',
        '/api/v1/me/events',
        '/api/v1/me/notifications',
        '/api/v1/me/notifications/read-all',
        '/api/v1/me/notifications/{id}',
        '/api/v1/me/preferences',
        '/api/v1/me/spotlight/ai-intent',
        '/api/v1/me/spotlight/ai-run',
        '/api/v1/me/todos',
        '/api/v1/me/widgets/catalog',
        '/api/v1/me/widgets/{widgetId}/data',
        '/health/live',
        '/health/ready',
      ]);
      expect(paths.filter((p) => p.includes('/internal/'))).toEqual([]);

      const operations = Object.values(doc.paths ?? {}).flatMap((methods) =>
        Object.values(methods)
      );
      expect(operations).toHaveLength(77);
      for (const op of operations) {
        expect(typeof op.operationId).toBe('string');
        expect(typeof op.summary).toBe('string');
        expect(Array.isArray(op.tags) && op.tags.length > 0).toBe(true);
        expect(Object.keys(op.responses ?? {}).length).toBeGreaterThan(0);
      }

      const operationIds = operations.map((op) => op.operationId).sort();
      expect(operationIds).toEqual([
        'changePassword',
        'clearMyClipboardHistory',
        'commitMeAiMutationPlan',
        'createAdminNasLocation',
        'createAdminUser',
        'createAppLaunchTicket',
        'createCollaborationRelation',
        'createCollaborationTask',
        'createGeneratedAppAccessTicket',
        'createMyClipboardPin',
        'createMyClipboardPinboard',
        'createMyNotification',
        'deleteAdminNasLocation',
        'deleteCollaborationRelation',
        'deleteMyClipboardHistoryItem',
        'deleteMyClipboardPin',
        'deleteMyClipboardPinboard',
        'deleteMyNotification',
        'destroyAdminStorageBlob',
        'getAdminStorageOverview',
        'getAuthSession',
        'getDiagnosticsOverview',
        'getDiagnosticsSession',
        'getHealthLive',
        'getHealthReady',
        'getMeAiAvailability',
        'getMeAiMutationPlanStatus',
        'getMyClipboardState',
        'getMyPreferences',
        'getMyWidgetData',
        'listAdminApps',
        'listAdminUsers',
        'listCollaborationRelations',
        'listCollaborationTasks',
        'listDiagnosticsTraces',
        'listMyApps',
        'listMyNotifications',
        'listMyTodos',
        'listMyWidgetsCatalog',
        'locateAdminStorageBlobs',
        'lockAuthSession',
        'loginAuthSession',
        'logoutAuthSession',
        'logoutDiagnosticsSession',
        'lookupAdminStorageBlobs',
        'lookupLoginAvatar',
        'markAllMyNotificationsRead',
        'patchMyNotification',
        'reconcileAdminStorageOrphans',
        'recordMyClipboardHistoryItem',
        'redeemDiagnosticsLaunchTicket',
        'registerAdminDomainS3Backend',
        'resolveAppFactoryPreview',
        'resolveCollaborationResources',
        'resolveMeSpotlightAiIntent',
        'revokeAdminGrant',
        'runDiagnosticsConnectivityCheck',
        'runDiagnosticsProbe',
        'runMeSpotlightAi',
        'searchCollaborationResources',
        'streamMyPlatformEvents',
        'testAdminNasLocation',
        'testAdminStorageBackend',
        'unlockAuthSession',
        'updateAdminLocationStoragePolicy',
        'updateAdminNasLocation',
        'updateAdminNodeStoragePolicy',
        'updateAdminStorageBackend',
        'updateAdminUser',
        'updateCollaborationTask',
        'updateMyAvatar',
        'updateMyClipboardPin',
        'updateMyClipboardPinboard',
        'updateMyClipboardSettings',
        'updateMyPreferences',
        'upsertAdminApp',
        'upsertAdminGrant',
      ]);
    } finally {
      await instance.close();
    }
  });

  it('maps Fastify/Zod route validation errors, IdentityUnavailable, and 500 errors to standard ApiErrorEnvelopeSchema', async () => {
    const sessionId = '11111111-1111-4111-8111-111111111111';
    const familyId = '22222222-2222-4222-8222-222222222222';
    const userId = '33333333-3333-4333-8333-333333333333';
    const rawToken = 't'.repeat(40);
    const tokenHash = sha256Hex(rawToken);
    const csrfHash = sha256Hex('c'.repeat(40));
    const csrfToken = deriveCsrfToken(CSRF_SECRET, sessionId, csrfHash);

    const sessionPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM sessions s') && params?.[0] === tokenHash) {
          return {
            rows: [
              {
                session_id: sessionId,
                family_id: familyId,
                user_id: userId,
                csrf_hash: csrfHash,
                expires_at: new Date(Date.now() + 3_600_000),
                locked_at: null,
                login: 'alice',
                external_login: null,
                display_name: 'Alice',
                status: 'active',
                roles: ['employee'],
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const instance = buildPlatformApiApp({
      config: makeSyntheticConfig(),
      pool: sessionPool,
      authProvider: {
        verifyCredentials: async () => {
          throw new IdentityUnavailable('upstream unreachable');
        },
        verifyUserPassword: async () => true,
      },
      logger: false,
    });

    try {
      await instance.app.ready();

      const cookieHeader = `${SESSION_COOKIE_NAME}=${rawToken}`;
      const authMutationHeaders = {
        origin: ORIGIN,
        cookie: cookieHeader,
        'x-csrf-token': csrfToken,
      };

      // 1. Body validation error on login -> 400 VALIDATION_ERROR + fieldErrors
      const badLogin = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { origin: ORIGIN },
        payload: { login: 'a', password: '' },
      });
      expect(badLogin.statusCode).toBe(400);
      const badLoginEnv = ApiErrorEnvelopeSchema.parse(badLogin.json());
      expect(badLoginEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badLoginEnv.error.fieldErrors?.login?.length).toBeGreaterThan(0);
      expect(badLoginEnv.error.fieldErrors?.password?.length).toBeGreaterThan(0);

      // 2. Querystring validation error on /api/v1/me/todos -> 400 VALIDATION_ERROR + fieldErrors
      const badTodosQuery = await instance.app.inject({
        method: 'GET',
        url: '/api/v1/me/todos?status=invalid&limit=999',
        headers: { cookie: cookieHeader },
      });
      expect(badTodosQuery.statusCode).toBe(400);
      const badTodosEnv = ApiErrorEnvelopeSchema.parse(badTodosQuery.json());
      expect(badTodosEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badTodosEnv.error.fieldErrors?.status?.length).toBeGreaterThan(0);
      expect(badTodosEnv.error.fieldErrors?.limit?.length).toBeGreaterThan(0);

      // 3. Params validation error on /api/v1/me/notifications/:id -> 400 VALIDATION_ERROR + fieldErrors
      const badNotifId = await instance.app.inject({
        method: 'PATCH',
        url: '/api/v1/me/notifications/not-a-uuid',
        headers: authMutationHeaders,
        payload: { read: true },
      });
      expect(badNotifId.statusCode).toBe(400);
      const badNotifEnv = ApiErrorEnvelopeSchema.parse(badNotifId.json());
      expect(badNotifEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badNotifEnv.error.fieldErrors?.id?.length).toBeGreaterThan(0);

      // 4. Params validation error on /api/v1/apps/:appId/launch-ticket -> 400 VALIDATION_ERROR + fieldErrors
      const badAppId = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/apps/INVALID_APP_ID/launch-ticket',
        headers: authMutationHeaders,
      });
      expect(badAppId.statusCode).toBe(400);
      const badAppIdEnv = ApiErrorEnvelopeSchema.parse(badAppId.json());
      expect(badAppIdEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badAppIdEnv.error.fieldErrors?.appId?.length).toBeGreaterThan(0);

      // 5. Internal hidden route still enforces runtime Zod validation -> 400 VALIDATION_ERROR + fieldErrors
      const badInternalBody = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/status',
        headers: {
          'x-swhi-service-id': 'production-svc',
          'x-swhi-service-secret': SERVICE_SECRET,
        },
        payload: { businessSessionId: 'not-a-uuid' },
      });
      expect(badInternalBody.statusCode).toBe(400);
      const badInternalEnv = ApiErrorEnvelopeSchema.parse(badInternalBody.json());
      expect(badInternalEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badInternalEnv.error.fieldErrors?.businessSessionId?.length).toBeGreaterThan(0);

      // 6. IdentityUnavailable continues to map to 503 IDENTITY_UNAVAILABLE
      const unavailable = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { origin: ORIGIN },
        payload: { login: 'alice', password: 'ValidPassword#123' },
      });
      expect(unavailable.statusCode).toBe(503);
      const unavailableEnv = ApiErrorEnvelopeSchema.parse(unavailable.json());
      expect(unavailableEnv.error.code).toBe('IDENTITY_UNAVAILABLE');
    } finally {
      await instance.close();
    }

    // 7. Unhandled internal error maps to 500 INTERNAL_ERROR without leaking internals
    const secretMarker = 'SENSITIVE_PLATFORM_PG_SECRET_XYZ';
    const crashingInstance = buildPlatformApiApp({
      config: makeSyntheticConfig(),
      pool: {
        query: vi.fn(async () => {
          throw new Error(`FATAL: ${secretMarker}`);
        }),
      } as unknown as Pool,
      logger: false,
    });

    try {
      await crashingInstance.app.ready();
      const crashRes = await crashingInstance.app.inject({
        method: 'GET',
        url: '/api/v1/auth/session',
        headers: { cookie: `${SESSION_COOKIE_NAME}=${rawToken}` },
      });
      expect(crashRes.statusCode).toBe(500);
      const crashEnv = ApiErrorEnvelopeSchema.parse(crashRes.json());
      expect(crashEnv.error.code).toBe('INTERNAL_ERROR');
      expect(crashRes.body).not.toContain(secretMarker);
      expect(crashRes.body).not.toContain('at ');
    } finally {
      await crashingInstance.close();
    }
  });

  it('loads Core/default deployment config cleanly when AI_INTERNAL_TOKEN and optional tokens are empty strings', async () => {
    const { loadConfig } = await import('./config/env.js');
    const cfg = loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://swhi_app:dev_only@127.0.0.1:5432/swhi_system',
      AI_INTERNAL_TOKEN: '',
      AI_API_INTERNAL_URL: '',
      APP_FACTORY_INTERNAL_TOKEN: '',
      APP_FACTORY_INTERNAL_URL: '',
    });
    expect(cfg.aiInternalToken).toBeNull();
    expect(cfg.aiApiInternalUrl).toBeNull();
    expect(cfg.appFactoryInternalToken).toBeNull();
  });
});
