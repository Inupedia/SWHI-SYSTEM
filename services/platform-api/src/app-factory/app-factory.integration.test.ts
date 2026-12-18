import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPlatformApiApp, type PlatformApiInstance } from '../app.js';
import { sha256Hex } from '../auth/crypto.js';
import { loadConfig } from '../config/env.js';
import { assertIsolatedTestDatabaseUrl } from '../test-utils/test-db-guard.js';
import { bootstrapAdmin } from '../scripts/bootstrap-admin.js';
import { runMigrations } from '../scripts/migrate.js';

/**
 * Real-PostgreSQL App Factory integration evidence. Gated because the standard
 * suite already owns this database in parallel; run explicitly with:
 *   APP_FACTORY_RUN_PG_TESTS=1 pnpm --filter @swhi/platform-api exec vitest run src/app-factory/app-factory.integration.test.ts
 */
const RUN_PG = process.env.APP_FACTORY_RUN_PG_TESTS === '1';
const describePg = RUN_PG ? describe : describe.skip;

const MIGRATION_URL =
  process.env.DATABASE_MIGRATION_URL ||
  'postgresql://swhi_migrator:swhi_dev_migrator_password@127.0.0.1:54329/swhi_system_test';
const APP_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://swhi_app:swhi_dev_app_password@127.0.0.1:54329/swhi_system_test';
const BROWSER_ORIGIN = 'http://127.0.0.1:5173';
const FACTORY_ORIGIN = 'http://127.0.0.1:3085';
const APP_ORIGIN = 'https://3110.factory.example.internal';
const PUBLISHER_SECRET = 'p'.repeat(43);
const SDK_SECRET = 's'.repeat(43);
const INTERNAL_TOKEN = 'i'.repeat(32);
const PUBLISH_OPERATION = 'op-pg-publish-0001';
const UNPUBLISH_OPERATION = 'op-pg-unpublish-0001';
const PREVIEW_ID = '11111111-1111-4111-8111-111111111111';

const APP_ID = 'factory.generated.calc-01';

function makeManifest(id = APP_ID) {
  return {
    schemaVersion: 1,
    id,
    version: '1.0.0',
    name: '科学计算器',
    icon: 'icon:tools',
    category: 'utilities',
    trustMode: 'trusted_internal',
    entry: `${APP_ORIGIN}/releases/1.0.0/index.html`,
    allowedOrigins: [APP_ORIGIN],
    capabilities: ['theme:read', 'window:title'],
    sdkVersion: { min: 1, max: 1 },
  };
}

function extractCookie(res: { headers: Record<string, unknown> }, name: string): string | null {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  for (const item of list) {
    const first = item.split(';')[0] ?? '';
    if (first.startsWith(`${name}=`)) return first;
  }
  return null;
}

describePg('App Factory trusted publisher + user endpoints (real PostgreSQL)', () => {
  let api: PlatformApiInstance;
  let mockServer: http.Server;
  let aliceId = '';
  let aliceCookie = '';
  let aliceCsrf = '';
  const internalCalls: Array<{ url: string; token?: string; body: unknown }> = [];

  beforeAll(async () => {
    assertIsolatedTestDatabaseUrl(MIGRATION_URL, 'DATABASE_MIGRATION_URL');
    assertIsolatedTestDatabaseUrl(APP_DB_URL, 'DATABASE_URL');
    await runMigrations(MIGRATION_URL);

    const cleaner = new Client({ connectionString: MIGRATION_URL });
    await cleaner.connect();
    await cleaner.query(
      `TRUNCATE TABLE app_factory_publish_operations, notifications, user_preferences,
         app_grants, apps, sessions, session_families, user_roles, audit_events, users CASCADE`
    );
    await cleaner.end();

    await bootstrapAdmin({
      connectionString: MIGRATION_URL,
      login: 'admin.test',
      displayName: '测试管理员',
      password: 'AdminStrongPassword!2026',
    });

    mockServer = http.createServer((req, res) => {
      let raw = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        raw += chunk;
      });
      req.on('end', () => {
        const body = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        internalCalls.push({
          url: req.url ?? '',
          token: req.headers['x-factory-internal-token'] as string | undefined,
          body,
        });
        res.setHeader('content-type', 'application/json');
        if (req.url?.startsWith('/internal/platform/previews/')) {
          res.end(
            JSON.stringify({
              previewId: body.previewId ?? req.url.split('/').pop(),
              creationId: '22222222-2222-4222-8222-222222222222',
              versionId: '33333333-3333-4333-8333-333333333333',
              appId: 'factory.preview.abcdefgh',
              title: '科学计算器预览',
              version: '1.0.0',
              status: 'ready',
              origin: APP_ORIGIN,
              entry: `${APP_ORIGIN}/previews/abc/index.html#swhi_gateway=ticket`,
              capabilities: ['theme:read', 'window:title'],
              window: {},
              trustMode: 'trusted_internal',
              artifactSha256: 'a'.repeat(64),
              expiresAt: new Date(Date.now() + 300_000).toISOString(),
            })
          );
          return;
        }
        res.end(
          JSON.stringify({
            ticket: 'g'.repeat(64),
            entry: `${APP_ORIGIN}/releases/1.0.0/index.html#swhi_gateway=ticket`,
          })
        );
      });
    });
    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const port = (mockServer.address() as AddressInfo).port;

    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: APP_DB_URL,
      TRUSTED_ORIGINS: BROWSER_ORIGIN,
      ALLOWED_APP_ORIGINS: `${APP_ORIGIN},${FACTORY_ORIGIN}`,
      INTERNAL_SERVICE_CREDENTIALS: JSON.stringify([
        {
          id: 'factory-publisher',
          appId: 'factory.publisher',
          audienceOrigin: APP_ORIGIN,
          secretHash: sha256Hex(PUBLISHER_SECRET),
        },
        {
          id: 'sdk-current',
          appId: 'example.sdk-test',
          audienceOrigin: APP_ORIGIN,
          secretHash: sha256Hex(SDK_SECRET),
        },
      ]),
      APP_FACTORY_INTERNAL_URL: `http://127.0.0.1:${port}`,
      APP_FACTORY_INTERNAL_TOKEN: INTERNAL_TOKEN,
    });
    api = buildPlatformApiApp({ config, logger: false });
    await api.app.ready();

    const adminLogin = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: BROWSER_ORIGIN },
      payload: { login: 'admin.test', password: 'AdminStrongPassword!2026' },
    });
    const adminCookie = extractCookie(adminLogin, 'swhi_dev_session')!;
    const adminCsrf = (adminLogin.json() as { csrfToken: string }).csrfToken;

    const alice = await api.app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: { origin: BROWSER_ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        login: 'alice',
        displayName: '张敏',
        password: 'AliceStrongPassword!2026',
        roles: ['employee'],
      },
    });
    expect(alice.statusCode).toBe(201);
    aliceId = (alice.json() as { id: string }).id;

    const workspaceUpsert = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/apps/factory.workspace',
      headers: { origin: BROWSER_ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        enabled: true,
        manifest: {
          schemaVersion: 1,
          id: 'factory.workspace',
          version: '1.0.0',
          name: 'App Factory',
          icon: 'icon:tools',
          category: 'productivity',
          trustMode: 'trusted_internal',
          entry: `${FACTORY_ORIGIN}/`,
          allowedOrigins: [FACTORY_ORIGIN],
          capabilities: ['session:summary', 'theme:read', 'window:title'],
          sdkVersion: { min: 1, max: 1 },
        },
      },
    });
    expect(workspaceUpsert.statusCode).toBe(200);

    const workspaceGrant = await api.app.inject({
      method: 'POST',
      url: '/api/v1/admin/grants',
      headers: { origin: BROWSER_ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        userId: aliceId,
        appId: 'factory.workspace',
        allowedCapabilities: ['session:summary', 'theme:read', 'window:title'],
      },
    });
    expect(workspaceGrant.statusCode).toBe(200);

    const aliceLogin = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: BROWSER_ORIGIN },
      payload: { login: 'alice', password: 'AliceStrongPassword!2026' },
    });
    aliceCookie = extractCookie(aliceLogin, 'swhi_dev_session')!;
    aliceCsrf = (aliceLogin.json() as { csrfToken: string }).csrfToken;
  }, 60_000);

  afterAll(async () => {
    if (api) await api.close();
    if (mockServer) await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  });

  it('publishes idempotently with revision CAS, serves previews/access entries, then unpublishes', async () => {
    const serviceHeaders = {
      'x-swhi-service-id': 'factory-publisher',
      'x-swhi-service-secret': PUBLISHER_SECRET,
    };
    const publishPayload = {
      appId: APP_ID,
      manifest: makeManifest(),
      enabled: true,
      userId: aliceId,
      expectedRevision: 0,
      operationId: PUBLISH_OPERATION,
    };

    const published = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: serviceHeaders,
      payload: publishPayload,
    });
    expect(published.statusCode).toBe(200);
    expect(published.json()).toMatchObject({ revision: 1, idempotent: false });

    const replay = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: serviceHeaders,
      payload: publishPayload,
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({ revision: 1, idempotent: true });

    const conflictingOperation = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: serviceHeaders,
      payload: {
        ...publishPayload,
        appId: 'factory.generated.other-01',
        manifest: makeManifest('factory.generated.other-01'),
      },
    });
    expect(conflictingOperation.statusCode).toBe(409);
    expect(conflictingOperation.json()).toMatchObject({ error: { code: 'OPERATION_CONFLICT' } });

    const staleRevision = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/publish',
      headers: serviceHeaders,
      payload: { ...publishPayload, expectedRevision: 0, operationId: 'op-pg-publish-0002' },
    });
    expect(staleRevision.statusCode).toBe(409);
    expect(staleRevision.json()).toMatchObject({
      error: { code: 'REVISION_CONFLICT' },
      currentRevision: 1,
    });

    const appRow = await api.pool.query<{ revision: number; enabled: boolean; manifest: unknown }>(
      `SELECT revision, enabled, manifest FROM apps WHERE id = $1`,
      [APP_ID]
    );
    expect(appRow.rows[0]).toMatchObject({ revision: 1, enabled: true });

    const grantRow = await api.pool.query<{ allowed_capabilities: string[] }>(
      `SELECT allowed_capabilities FROM app_grants WHERE user_id = $1 AND app_id = $2`,
      [aliceId, APP_ID]
    );
    expect(grantRow.rows[0]?.allowed_capabilities).toEqual(['theme:read', 'window:title']);

    const publishAudit = await api.pool.query<{ action: string; metadata: unknown }>(
      `SELECT action, metadata FROM audit_events WHERE target_id = $1 ORDER BY created_at ASC`,
      [APP_ID]
    );
    expect(publishAudit.rows[0]?.action).toBe('catalog.factory.publish');
    expect(publishAudit.rows[0]?.metadata).toMatchObject({
      operationId: PUBLISH_OPERATION,
      revision: 1,
      userId: aliceId,
    });

    const aliceApps = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/apps',
      headers: { cookie: aliceCookie },
    });
    expect(
      (aliceApps.json() as { apps: Array<{ manifest: { id: string } }> }).apps.map(
        (app) => app.manifest.id
      )
    ).toContain(APP_ID);

    // Preview descriptor is proxied from the BFF with the internal token and session identity.
    const preview = await api.app.inject({
      method: 'POST',
      url: `/api/v1/me/app-factory/previews/${PREVIEW_ID}`,
      headers: {
        origin: BROWSER_ORIGIN,
        cookie: aliceCookie,
        'x-csrf-token': aliceCsrf,
      },
      payload: {},
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toMatchObject({ previewId: PREVIEW_ID, appId: 'factory.preview.abcdefgh' });
    const previewCall = internalCalls.find((call) => call.url.includes('/previews/'));
    expect(previewCall?.token).toBe(INTERNAL_TOKEN);
    expect(previewCall?.body).toMatchObject({ userId: aliceId, userLogin: 'alice' });

    const noCsrf = await api.app.inject({
      method: 'POST',
      url: `/api/v1/me/apps/${APP_ID}/access-ticket`,
      headers: { origin: BROWSER_ORIGIN, cookie: aliceCookie },
      payload: {},
    });
    expect(noCsrf.statusCode).toBe(403);

    const access = await api.app.inject({
      method: 'POST',
      url: `/api/v1/me/apps/${APP_ID}/access-ticket`,
      headers: {
        origin: BROWSER_ORIGIN,
        cookie: aliceCookie,
        'x-csrf-token': aliceCsrf,
      },
      payload: {},
    });
    expect(access.statusCode).toBe(200);
    expect(access.json()).toMatchObject({
      ticket: 'g'.repeat(64),
      entry: `${APP_ORIGIN}/releases/1.0.0/index.html#swhi_gateway=ticket`,
    });

    const unknownApp = await api.app.inject({
      method: 'POST',
      url: '/api/v1/me/apps/factory.generated.missing-01/access-ticket',
      headers: {
        origin: BROWSER_ORIGIN,
        cookie: aliceCookie,
        'x-csrf-token': aliceCsrf,
      },
      payload: {},
    });
    expect(unknownApp.statusCode).toBe(404);

    const unpublished = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/unpublish',
      headers: serviceHeaders,
      payload: {
        appId: APP_ID,
        userId: aliceId,
        expectedRevision: 1,
        operationId: UNPUBLISH_OPERATION,
      },
    });
    expect(unpublished.statusCode).toBe(200);
    expect(unpublished.json()).toMatchObject({ revision: 2, enabled: false, idempotent: false });

    const unpublishReplay = await api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/app-factory/unpublish',
      headers: serviceHeaders,
      payload: {
        appId: APP_ID,
        userId: aliceId,
        expectedRevision: 1,
        operationId: UNPUBLISH_OPERATION,
      },
    });
    expect(unpublishReplay.statusCode).toBe(200);
    expect(unpublishReplay.json()).toMatchObject({ revision: 2, idempotent: true });

    const disabled = await api.pool.query<{ enabled: boolean; revision: number }>(
      `SELECT enabled, revision FROM apps WHERE id = $1`,
      [APP_ID]
    );
    expect(disabled.rows[0]).toEqual({ enabled: false, revision: 2 });
    const grantAfter = await api.pool.query(
      `SELECT 1 FROM app_grants WHERE user_id = $1 AND app_id = $2`,
      [aliceId, APP_ID]
    );
    expect(grantAfter.rows).toHaveLength(0);

    const accessAfterUnpublish = await api.app.inject({
      method: 'POST',
      url: `/api/v1/me/apps/${APP_ID}/access-ticket`,
      headers: {
        origin: BROWSER_ORIGIN,
        cookie: aliceCookie,
        'x-csrf-token': aliceCsrf,
      },
      payload: {},
    });
    expect(accessAfterUnpublish.statusCode).toBe(404);
  }, 60_000);
});
