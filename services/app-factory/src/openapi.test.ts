import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { ApiErrorEnvelopeSchema } from '@swhi/system-contracts';
import { buildFactoryApp } from './app.js';
import { sha256Hex } from './auth/crypto.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { factoryCsrfToken } from './auth/session.js';
import type { AppFactoryConfig } from './config/env.js';
import { normalizeStoredModelBaseUrl, normalizeStoredModelSettings } from './models/settings.js';
import type { RunnerClient } from './runner/client.js';

const ORIGIN = 'http://127.0.0.1:3085';
const SESSION_COOKIE_NAME = 'swhi_factory_session';
const CSRF_SECRET = 'factory-openapi-test-csrf-secret-0123456789';
const INTERNAL_TOKEN = 'i'.repeat(40);
const RUNNER_TOKEN = 'r'.repeat(40);

function makeSyntheticConfig(overrides: Partial<AppFactoryConfig> = {}): AppFactoryConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3004,
    logLevel: 'silent',
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_openapi_test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    appId: 'factory.workspace',
    serviceId: 'factory.workspace',
    serviceSecret: 'a'.repeat(40),
    audienceOrigin: ORIGIN,
    sessionCookieName: SESSION_COOKIE_NAME,
    trustedOrigins: [ORIGIN],
    csrfSecret: CSRF_SECRET,
    enabled: true,
    publicOrigin: ORIGIN,
    publicHost: '127.0.0.1',
    systemOrigin: 'http://127.0.0.1:3080',
    originScheme: 'http',
    gatewayInternalHost: null,
    officialPortBase: 3110,
    officialPortCount: 100,
    previewPortBase: 3210,
    previewPortCount: 100,
    artifactRoot: '/offline-openapi/artifacts',
    workspaceRoot: '/offline-openapi/workspaces',
    dshHomeRoot: '/offline-openapi/dsh-home',
    templateRoot: '/offline-openapi/template',
    distributionRoot: '/offline-openapi/distribution',
    skillsRoot: '/offline-openapi/skills',
    hiddenTestRoot: '/offline-openapi/hidden-tests',
    gatewayRegistryPath: '/offline-openapi/gateway/registry.json',
    gatewayTicketSecret: 'c'.repeat(40),
    runnerUrl: 'http://127.0.0.1:3010',
    runnerToken: RUNNER_TOKEN,
    callbackBaseUrl: 'http://127.0.0.1:3004',
    internalToken: INTERNAL_TOKEN,
    publisherServiceId: 'factory.publisher',
    publisherSecret: 'f'.repeat(40),
    maxConcurrentJobs: 2,
    maxActiveSubagents: 3,
    maxModelCalls: 150,
    maxTokens: 4_000_000,
    softTokens: 2_500_000,
    deadlineMinutes: 30,
    modelProvider: 'deepseek-official',
    model: 'deepseek-chat',
    visualModel: 'deepseek-chat',
    allowedModelOrigins: [],
    previewTtlMinutes: 120,
    requirementsPerDay: 20,
    ...overrides,
  };
}

function makeFailClosedPlatformClient(): PlatformAuthClient {
  return {
    redeemLaunchTicket: vi.fn(async () => {
      throw new Error('PlatformAuthClient.redeemLaunchTicket must not be called');
    }),
    checkBusinessSessionStatus: vi.fn(async () => {
      throw new Error('PlatformAuthClient.checkBusinessSessionStatus must not be called');
    }),
    publishApp: vi.fn(async () => {
      throw new Error('PlatformAuthClient.publishApp must not be called');
    }),
    unpublishApp: vi.fn(async () => {
      throw new Error('PlatformAuthClient.unpublishApp must not be called');
    }),
    getPublishOperation: vi.fn(async () => {
      throw new Error('PlatformAuthClient.getPublishOperation must not be called');
    }),
  };
}

function makeFailClosedRunnerClient(): RunnerClient {
  return {
    start: vi.fn(async () => {
      throw new Error('RunnerClient.start must not be called');
    }),
    cancel: vi.fn(async () => {
      throw new Error('RunnerClient.cancel must not be called');
    }),
    status: vi.fn(async () => {
      throw new Error('RunnerClient.status must not be called');
    }),
    health: vi.fn(async () => {
      throw new Error('RunnerClient.health must not be called');
    }),
  };
}

interface SwaggerSchemaNode {
  type?: string;
  minLength?: number;
  maxLength?: number;
  properties?: Record<string, SwaggerSchemaNode>;
  required?: string[];
  anyOf?: SwaggerSchemaNode[];
}

describe('@swhi/app-factory-service OpenAPI 3.1 contract & route validation', () => {
  it('exports a valid OpenAPI 3.1.0 document offline with 26 public operations, 0 internal paths, 0 DB queries, and full ModelSettingsResponseSchema structure', async () => {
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
    const platformClient = makeFailClosedPlatformClient();
    const runnerClient = makeFailClosedRunnerClient();

    const app = await buildFactoryApp({
      pool: failClosedPool,
      config: makeSyntheticConfig(),
      platformClient,
      runnerClient,
      logger: false,
    });

    try {
      await app.ready();
      const doc = app.swagger() as {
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
              responses?: Record<
                string,
                { content?: { 'application/json'?: { schema?: SwaggerSchemaNode } } }
              >;
            }
          >
        >;
      };

      expect(query).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
      expect(end).not.toHaveBeenCalled();
      expect(platformClient.redeemLaunchTicket).not.toHaveBeenCalled();
      expect(platformClient.checkBusinessSessionStatus).not.toHaveBeenCalled();
      expect(runnerClient.health).not.toHaveBeenCalled();

      expect(doc.openapi).toBe('3.1.0');
      expect(doc.info?.title).toBe('SWHI App Factory API');
      expect(doc.info?.version).toBe('1.0.0');
      expect(doc.components?.securitySchemes).toHaveProperty('sessionCookie');
      expect(doc.components?.securitySchemes).toHaveProperty('csrfToken');

      const paths = Object.keys(doc.paths ?? {}).sort();
      expect(paths).toEqual([
        '/api/v1/app-factory/auth/exchange',
        '/api/v1/app-factory/auth/logout',
        '/api/v1/app-factory/budget-settings',
        '/api/v1/app-factory/creations',
        '/api/v1/app-factory/creations/{id}',
        '/api/v1/app-factory/creations/{id}/refinements',
        '/api/v1/app-factory/creations/{id}/releases/{version}/install',
        '/api/v1/app-factory/creations/{id}/rollback',
        '/api/v1/app-factory/creations/{id}/uninstall',
        '/api/v1/app-factory/creations/{id}/versions/{versionId}/acceptance',
        '/api/v1/app-factory/jobs/{id}',
        '/api/v1/app-factory/jobs/{id}/cancel',
        '/api/v1/app-factory/jobs/{id}/events',
        '/api/v1/app-factory/jobs/{id}/preview',
        '/api/v1/app-factory/jobs/{id}/resume',
        '/api/v1/app-factory/model-settings',
        '/api/v1/app-factory/model-settings/models',
        '/api/v1/app-factory/operations/{id}',
        '/api/v1/app-factory/session',
        '/health/live',
        '/health/ready',
      ]);
      expect(paths.filter((p) => p.includes('/internal/'))).toEqual([]);

      const operations = Object.values(doc.paths ?? {}).flatMap((methods) =>
        Object.values(methods)
      );
      expect(operations).toHaveLength(26);
      for (const op of operations) {
        expect(typeof op.operationId).toBe('string');
        expect(typeof op.summary).toBe('string');
        expect(Array.isArray(op.tags) && op.tags.length > 0).toBe(true);
        expect(Object.keys(op.responses ?? {}).length).toBeGreaterThan(0);
      }

      const operationIds = operations.map((op) => op.operationId).sort();
      expect(operationIds).toEqual([
        'cancelJob',
        'createCreation',
        'createCreationRefinement',
        'deleteCreation',
        'discoverProviderModels',
        'exchangeFactoryLaunchTicket',
        'getBudgetSettings',
        'getCreation',
        'getCreationVersionAcceptance',
        'getFactorySession',
        'getHealthLive',
        'getHealthReady',
        'getJob',
        'getModelSettings',
        'getReleaseOperation',
        'installCreationRelease',
        'listCreations',
        'listJobEvents',
        'logoutFactorySession',
        'renameCreation',
        'requestJobPreview',
        'resumeJob',
        'rollbackCreationRelease',
        'saveBudgetSettings',
        'saveModelSettings',
        'uninstallCreation',
      ]);

      // Verify ModelSettingsResponseSchema preserves complete StoredModelSettings structure (not `{}`)
      for (const method of ['get', 'post'] as const) {
        const responseSchema =
          doc.paths?.['/api/v1/app-factory/model-settings']?.[method]?.responses?.['200']?.content?.[
            'application/json'
          ]?.schema;
        expect(responseSchema?.type).toBe('object');
        expect(responseSchema?.properties).toHaveProperty('runnerReady');
        expect(responseSchema?.properties).toHaveProperty('customBaseUrlAllowed');
        expect(responseSchema?.properties).toHaveProperty('allowedCustomOrigins');

        const settingsVariant = responseSchema?.properties?.settings?.anyOf?.find(
          (branch) => branch.type === 'object'
        );
        expect(settingsVariant).toBeDefined();
        expect(Object.keys(settingsVariant?.properties ?? {}).sort()).toEqual([
          'baseUrl',
          'hasApiKey',
          'model',
          'provider',
          'reasoningModel',
          'updatedAt',
          'visualConnection',
          'visualModel',
        ]);
        expect(settingsVariant?.properties?.baseUrl).toMatchObject({
          type: 'string',
          minLength: 1,
          maxLength: 256,
        });
      }
    } finally {
      await app.close();
    }
  });

  it('normalizes default provider baseUrl in service layer when omitted or null', () => {
    expect(normalizeStoredModelBaseUrl('deepseek', null)).toBe('https://api.deepseek.com');
    expect(normalizeStoredModelBaseUrl('qwen', undefined)).toBe(
      'https://dashscope.aliyuncs.com/compatible-mode/v1'
    );
    expect(normalizeStoredModelBaseUrl('custom', '  https://gw.example.com/v1  ')).toBe(
      'https://gw.example.com/v1'
    );
    const normalized = normalizeStoredModelSettings({
      provider: 'deepseek',
      baseUrl: null,
      model: 'deepseek-chat',
      visualModel: 'deepseek-chat',
      updatedAt: '2026-12-12T10:00:00.000Z',
    });
    expect(normalized).toEqual({
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      visualModel: 'deepseek-chat',
      reasoningModel: null,
      hasApiKey: true,
      visualConnection: null,
      updatedAt: '2026-12-12T10:00:00.000Z',
    });
  });

  it('maps Fastify/Zod route validation errors, 413 payload errors, and 500 errors to standard ApiErrorEnvelopeSchema', async () => {
    const rawToken = 't'.repeat(40);
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = factoryCsrfToken(rawToken, CSRF_SECRET);
    const sessionId = '11111111-1111-4111-8111-111111111111';
    const userId = '33333333-3333-4333-8333-333333333333';

    const sessionPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM factory_sessions') && params?.[0] === tokenHash) {
          return {
            rows: [
              {
                id: sessionId,
                platform_business_session_id: '22222222-2222-4222-8222-222222222222',
                user_id: userId,
                user_login: 'admin',
                user_display_name: 'Admin',
                user_roles: ['platform_admin'],
                granted_capabilities: ['theme:read'],
                expires_at: new Date(Date.now() + 3_600_000),
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const platformClient: PlatformAuthClient = {
      ...makeFailClosedPlatformClient(),
      checkBusinessSessionStatus: vi.fn(async () => ({
        status: 'active' as const,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      })),
    };

    const app = await buildFactoryApp({
      pool: sessionPool,
      config: makeSyntheticConfig(),
      platformClient,
      runnerClient: makeFailClosedRunnerClient(),
      logger: false,
    });

    try {
      await app.ready();

      const cookieHeader = `${SESSION_COOKIE_NAME}=${rawToken}`;
      const authMutationHeaders = {
        origin: ORIGIN,
        cookie: cookieHeader,
        'x-csrf-token': csrfToken,
      };

      // 1. Body validation error on POST /api/v1/app-factory/auth/exchange -> 400 VALIDATION_ERROR + fieldErrors
      const badExchange = await app.inject({
        method: 'POST',
        url: '/api/v1/app-factory/auth/exchange',
        headers: { origin: ORIGIN },
        payload: { ticket: 'too-short' },
      });
      expect(badExchange.statusCode).toBe(400);
      const badExchangeEnv = ApiErrorEnvelopeSchema.parse(badExchange.json());
      expect(badExchangeEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badExchangeEnv.error.fieldErrors?.ticket?.length).toBeGreaterThan(0);

      // 2. Body validation error on POST /api/v1/app-factory/creations -> 400 VALIDATION_ERROR + fieldErrors
      const badCreation = await app.inject({
        method: 'POST',
        url: '/api/v1/app-factory/creations',
        headers: authMutationHeaders,
        payload: { requirement: '   ', idempotencyKey: 'short' },
      });
      expect(badCreation.statusCode).toBe(400);
      const badCreationEnv = ApiErrorEnvelopeSchema.parse(badCreation.json());
      expect(badCreationEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badCreationEnv.error.fieldErrors?.requirement?.length).toBeGreaterThan(0);
      expect(badCreationEnv.error.fieldErrors?.idempotencyKey?.length).toBeGreaterThan(0);

      // 3. Params validation error on GET /api/v1/app-factory/creations/:id -> 400 VALIDATION_ERROR + fieldErrors
      const badCreationId = await app.inject({
        method: 'GET',
        url: '/api/v1/app-factory/creations/not-a-uuid',
        headers: { cookie: cookieHeader },
      });
      expect(badCreationId.statusCode).toBe(400);
      const badCreationIdEnv = ApiErrorEnvelopeSchema.parse(badCreationId.json());
      expect(badCreationIdEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badCreationIdEnv.error.fieldErrors?.id?.length).toBeGreaterThan(0);

      // 4. Querystring validation error on GET /api/v1/app-factory/jobs/:id/events -> 400 VALIDATION_ERROR + fieldErrors
      const badEventsQuery = await app.inject({
        method: 'GET',
        url: '/api/v1/app-factory/jobs/11111111-1111-4111-8111-111111111111/events?after=-1&limit=999',
        headers: { cookie: cookieHeader },
      });
      expect(badEventsQuery.statusCode).toBe(400);
      const badEventsEnv = ApiErrorEnvelopeSchema.parse(badEventsQuery.json());
      expect(badEventsEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badEventsEnv.error.fieldErrors?.after?.length).toBeGreaterThan(0);
      expect(badEventsEnv.error.fieldErrors?.limit?.length).toBeGreaterThan(0);

      // 5. SuperRefine validation error on POST /api/v1/app-factory/budget-settings -> 400 VALIDATION_ERROR + fieldErrors
      const badBudget = await app.inject({
        method: 'POST',
        url: '/api/v1/app-factory/budget-settings',
        headers: authMutationHeaders,
        payload: {
          maxModelCalls: 100,
          maxTokens: 1_000_000,
          softTokens: 1_000_000,
          deadlineMinutes: 30,
          onBudgetExceeded: 'fail',
        },
      });
      expect(badBudget.statusCode).toBe(400);
      const badBudgetEnv = ApiErrorEnvelopeSchema.parse(badBudget.json());
      expect(badBudgetEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badBudgetEnv.error.fieldErrors?.softTokens?.length).toBeGreaterThan(0);

      // 6. SuperRefine validation error on POST /api/v1/app-factory/model-settings -> 400 VALIDATION_ERROR + fieldErrors
      const badModelSettings = await app.inject({
        method: 'POST',
        url: '/api/v1/app-factory/model-settings',
        headers: authMutationHeaders,
        payload: {
          provider: 'custom',
          model: 'gpt-4.1',
          visualModel: 'gpt-4.1',
          apiKey: 'sk-12345678',
        },
      });
      expect(badModelSettings.statusCode).toBe(400);
      const badModelSettingsEnv = ApiErrorEnvelopeSchema.parse(badModelSettings.json());
      expect(badModelSettingsEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badModelSettingsEnv.error.fieldErrors?.baseUrl?.length).toBeGreaterThan(0);

      // 7. Internal hidden routes enforce runtime Zod validation after auth check
      const badGatewayRedeem = await app.inject({
        method: 'POST',
        url: '/internal/gateway/redeem',
        headers: { 'x-factory-internal-token': INTERNAL_TOKEN },
        payload: { ticket: 'short', appId: 'a', origin: 'not-a-url' },
      });
      expect(badGatewayRedeem.statusCode).toBe(400);
      const badGatewayEnv = ApiErrorEnvelopeSchema.parse(badGatewayRedeem.json());
      expect(badGatewayEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badGatewayEnv.error.fieldErrors?.ticket?.length).toBeGreaterThan(0);
      expect(badGatewayEnv.error.fieldErrors?.origin?.length).toBeGreaterThan(0);

      const badRunnerEvents = await app.inject({
        method: 'POST',
        url: '/internal/runner/events',
        headers: { 'x-factory-runner-token': RUNNER_TOKEN },
        payload: { jobId: 'not-a-uuid', events: [] },
      });
      expect(badRunnerEvents.statusCode).toBe(400);
      const badRunnerEventsEnv = ApiErrorEnvelopeSchema.parse(badRunnerEvents.json());
      expect(badRunnerEventsEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badRunnerEventsEnv.error.fieldErrors?.jobId?.length).toBeGreaterThan(0);

      // 8. Origin/auth guard runs before schema validation on protected mutation
      const untrustedOrigin = await app.inject({
        method: 'POST',
        url: '/api/v1/app-factory/creations',
        headers: { origin: 'https://evil.example.com' },
        payload: { requirement: '' },
      });
      expect(untrustedOrigin.statusCode).toBe(403);
      expect(ApiErrorEnvelopeSchema.parse(untrustedOrigin.json()).error.code).toBe('FORBIDDEN_ORIGIN');

      // 9. Oversized payload maps to 413 PAYLOAD_TOO_LARGE
      const oversized = await app.inject({
        method: 'POST',
        url: '/api/v1/app-factory/creations',
        headers: {
          ...authMutationHeaders,
          'content-type': 'application/json',
        },
        payload: JSON.stringify({
          requirement: 'x'.repeat(600 * 1024),
          idempotencyKey: 'idem-oversized-1234',
        }),
      });
      expect(oversized.statusCode).toBe(413);
      expect(ApiErrorEnvelopeSchema.parse(oversized.json()).error.code).toBe('PAYLOAD_TOO_LARGE');
    } finally {
      await app.close();
    }

    // 10. Unhandled internal error maps to 500 INTERNAL_ERROR without leaking secrets or stack traces
    const secretMarker = 'SENSITIVE_FACTORY_PG_SECRET_XYZ';
    const crashingApp = await buildFactoryApp({
      pool: {
        query: vi.fn(async () => {
          throw new Error(`FATAL: ${secretMarker}`);
        }),
      } as unknown as Pool,
      config: makeSyntheticConfig(),
      platformClient,
      runnerClient: makeFailClosedRunnerClient(),
      logger: false,
    });

    try {
      await crashingApp.ready();
      const crashRes = await crashingApp.inject({
        method: 'GET',
        url: '/api/v1/app-factory/session',
        headers: { cookie: `${SESSION_COOKIE_NAME}=${rawToken}` },
      });
      expect(crashRes.statusCode).toBe(500);
      const crashEnv = ApiErrorEnvelopeSchema.parse(crashRes.json());
      expect(crashEnv.error.code).toBe('INTERNAL_ERROR');
      expect(crashRes.body).not.toContain(secretMarker);
      expect(crashRes.body).not.toContain('at ');
    } finally {
      await crashingApp.close();
    }
  });
});
