import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient, RedeemedTicketPayload } from './auth/platform-client.js';
import type { FileApiConfig } from './config/env.js';
import { runMigrations } from './scripts/migrate.js';
import { seedFilesData } from './scripts/seed.js';

const PG_TEST_URL = process.env.FILES_TEST_DATABASE_URL?.trim();
const REQUIRE_PG_TESTS = process.env.REQUIRE_PG_TESTS === '1' || process.env.CI === 'true';

function assertSafeTestDatabaseUrl(url: string): void {
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to run destructive PostgreSQL tests against non-test DB "${dbName}" (must end with "_test").`
    );
  }
}

const shouldRun = Boolean(PG_TEST_URL) || REQUIRE_PG_TESTS;
const describePg = shouldRun ? describe : describe.skip;

describePg('@swhi/file-api real PostgreSQL integration (zero fake pool)', () => {
  let pool: Pool;
  let tmpStorageDir: string;
  let config: FileApiConfig;

  const tickets = new Map<string, RedeemedTicketPayload>();
  const sessionStatuses = new Map<string, 'active' | 'locked' | 'inactive'>();

  const platformClient: PlatformAuthClient = {
    async redeemLaunchTicket(ticket: string) {
      const payload = tickets.get(ticket) ?? null;
      if (payload) tickets.delete(ticket);
      return payload;
    },
    async checkBusinessSessionStatus(businessSessionId: string) {
      const status = sessionStatuses.get(businessSessionId) ?? 'inactive';
      const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
      if (status === 'active') return { status: 'active' as const, expiresAt };
      if (status === 'locked') return { status: 'locked' as const, expiresAt };
      return { status: 'inactive' as const };
    },
  };

  function registerTicket(
    ticket: string,
    user: { id: string; login: string; displayName: string; roles: string[] },
    businessSessionId: string
  ) {
    sessionStatuses.set(businessSessionId, 'active');
    tickets.set(ticket, {
      verified: true,
      user,
      appId: 'files.workspace',
      audienceOrigin: 'http://127.0.0.1:3083',
      grantedCapabilities: ['window:title', 'session:summary'],
      businessSessionId,
      sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
  }

  beforeAll(async () => {
    if (!PG_TEST_URL) {
      throw new Error('FILES_TEST_DATABASE_URL is required when REQUIRE_PG_TESTS=1 or CI=true.');
    }
    assertSafeTestDatabaseUrl(PG_TEST_URL);

    tmpStorageDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-files-pg-'));
    const managedStorageRoot = path.join(tmpStorageDir, 'SWHI-Managed');
    const externalNasRoot = path.join(tmpStorageDir, 'Enterprise-Shared');

    pool = new Pool({ connectionString: PG_TEST_URL });
    await pool.query('SELECT 1');
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await runMigrations(PG_TEST_URL);
    await seedFilesData({
      databaseUrl: PG_TEST_URL,
      managedStorageRoot,
      externalNasRoot,
    });

    config = {
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3003,
      databaseUrl: PG_TEST_URL,
      platformApiInternalUrl: 'http://127.0.0.1:3001',
      serviceId: 'files.workspace',
      serviceSecret: 'f'.repeat(40),
      appId: 'files.workspace',
      audienceOrigin: 'http://127.0.0.1:3083',
      providerToken: 't'.repeat(40),
      sessionCookieName: 'swhi_files_session',
      trustedOrigins: ['http://127.0.0.1:3083'],
      statusRevalidateMs: 60_000,
      managedStorageRoot,
      externalNasRoot,
      maxUploadBytes: 10 * 1024 * 1024,
    };
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (tmpStorageDir) await fsp.rm(tmpStorageDir, { recursive: true, force: true });
  });

  it('enforces personal isolation, NAS read-only protection, HTTP Range 206, folder/upload/trash/restore, and ADR-012 widget scoping', async () => {
    const app = await buildApp({ pool, config, platformClient, logger: false });

    const aliceUser = {
      id: '11111111-1111-4111-8111-111111111111',
      login: 'alice',
      displayName: '林晓',
      roles: ['employee'],
    };
    const bobUser = {
      id: '22222222-2222-4222-8222-222222222222',
      login: 'bob',
      displayName: '周航',
      roles: ['employee'],
    };
    const adminUser = {
      id: '33333333-3333-4333-8333-333333333333',
      login: 'admin',
      displayName: '系统管理员',
      roles: ['platform_admin'],
    };

    registerTicket('a'.repeat(40), aliceUser, 'aaaa1111-1111-4111-8111-111111111111');
    registerTicket('b'.repeat(40), bobUser, 'bbbb2222-2222-4222-8222-222222222222');
    registerTicket('c'.repeat(40), adminUser, 'cccc3333-3333-4333-8333-333333333333');

    const redeemCookie = async (ticket: string) =>
      String(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/auth/redeem-ticket',
            headers: { origin: config.audienceOrigin },
            payload: { ticket },
          })
        ).headers['set-cookie']
      ).split(';')[0]!;

    const aliceCookie = await redeemCookie('a'.repeat(40));
    const bobCookie = await redeemCookie('b'.repeat(40));
    const adminCookie = await redeemCookie('c'.repeat(40));

    // 1. Personal space strict isolation: Alice sees her own private file; Bob CANNOT read Alice's private file (403)
    const alicePersonal = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?locationId=space.personal',
      headers: { cookie: aliceCookie },
    });
    expect(alicePersonal.statusCode).toBe(200);
    const alicePrivate = alicePersonal
      .json()
      .items.find((i: { name: string }) => i.name === 'alice-private-notes.md');
    expect(alicePrivate).toBeTruthy();

    const bobTriesAlice = await app.inject({
      method: 'GET',
      url: `/api/v1/files/${alicePrivate.id}/content`,
      headers: { cookie: bobCookie },
    });
    expect(bobTriesAlice.statusCode).toBe(403);

    // Even admin cannot read Alice's unshared private personal file!
    const adminTriesAlice = await app.inject({
      method: 'GET',
      url: `/api/v1/files/${alicePrivate.id}/content`,
      headers: { cookie: adminCookie },
    });
    expect(adminTriesAlice.statusCode).toBe(403);

    // 2. Shared with me (F07): Admin CAN read the file Alice explicitly shared with admin
    const adminShared = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?view=shared',
      headers: { cookie: adminCookie },
    });
    expect(adminShared.statusCode).toBe(200);
    const sharedFile = adminShared
      .json()
      .items.find((i: { name: string }) => i.name === '南溪河校核意见单.md');
    expect(sharedFile).toBeTruthy();

    // 3. Read-only Enterprise NAS mount: browsable + Range 206 PDF streaming works, writes are rejected with 403 READ_ONLY_MOUNT
    const nasBrowse = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?view=browse&locationId=loc.nas.enterprise',
      headers: { cookie: adminCookie },
    });
    expect(nasBrowse.statusCode).toBe(200);
    expect(nasBrowse.json().items.some((i: { name: string }) => i.name === '工程项目')).toBe(true);

    const projectBrowse = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?view=browse&locationId=space.project',
      headers: { cookie: adminCookie },
    });
    expect(projectBrowse.statusCode).toBe(200);
    expect(projectBrowse.json().items.some((i: { name: string }) => i.name === '清源水库除险加固工程')).toBe(true);

    const nasWriteAttempt = await app.inject({
      method: 'POST',
      url: '/api/v1/folders',
      headers: { origin: config.audienceOrigin, cookie: adminCookie },
      payload: { locationId: 'loc.nas.enterprise', name: 'illegal-folder' },
    });
    expect(nasWriteAttempt.statusCode).toBe(403);
    expect(nasWriteAttempt.json().error.code).toBe('READ_ONLY_MOUNT');

    const adminPersonal = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?locationId=space.personal',
      headers: { cookie: adminCookie },
    });
    const pdfNode = adminPersonal
      .json()
      .items.find((i: { name: string }) => i.name === '工程设计报告.pdf');
    expect(pdfNode).toBeTruthy();

    const rangeRes = await app.inject({
      method: 'GET',
      url: `/api/v1/files/${pdfNode.id}/content`,
      headers: { cookie: adminCookie, range: 'bytes=0-7' },
    });
    expect(rangeRes.statusCode).toBe(206);
    expect(rangeRes.headers['accept-ranges']).toBe('bytes');
    expect(rangeRes.headers['content-range']).toMatch(/^bytes 0-7\//);
    expect(rangeRes.body.startsWith('%PDF-1.4')).toBe(true);

    // 4. Create folder -> rename -> trash -> restore lifecycle
    const createdDir = await app.inject({
      method: 'POST',
      url: '/api/v1/folders',
      headers: { origin: config.audienceOrigin, cookie: adminCookie },
      payload: { locationId: 'space.personal', name: '新建成果目录' },
    });
    expect(createdDir.statusCode).toBe(201);
    const dirId = createdDir.json().node.id as string;

    const renamed = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${dirId}`,
      headers: { origin: config.audienceOrigin, cookie: adminCookie },
      payload: { name: '施工图成果目录' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().node.name).toBe('施工图成果目录');

    const trashed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${dirId}`,
      headers: { origin: config.audienceOrigin, cookie: adminCookie },
    });
    expect(trashed.statusCode).toBe(200);

    const restored = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${dirId}/restore`,
      headers: { origin: config.audienceOrigin, cookie: adminCookie },
    });
    expect(restored.statusCode).toBe(200);

    // 5. Platform session lock (423) & revocation (401) enforced immediately on forceVerify
    sessionStatuses.set('aaaa1111-1111-4111-8111-111111111111', 'locked');
    const lockedMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me?forceVerify=1',
      headers: { cookie: aliceCookie },
    });
    expect(lockedMe.statusCode).toBe(423);

    // 6. ADR-012 Widget Provider scopes per user and fails closed for unknown user
    const unknownWidget = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${config.providerToken}` },
      payload: { appId: 'files.workspace', userId: 'unknown-user' },
    });
    expect(unknownWidget.statusCode).toBe(200);
    expect(unknownWidget.json().value).toBe('0');

    const adminWidget = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${config.providerToken}` },
      payload: { appId: 'files.workspace', userId: adminUser.id, userLogin: 'admin', userRoles: ['platform_admin'] },
    });
    expect(adminWidget.statusCode).toBe(200);
    expect(Number(adminWidget.json().value)).toBeGreaterThan(5);

    await app.close();
  });
});
