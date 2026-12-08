import fsp from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient, RedeemedTicketPayload } from './auth/platform-client.js';
import type { FileApiConfig } from './config/env.js';
import { runMigrations } from './scripts/migrate.js';
import { seedFilesData } from './scripts/seed.js';
import { ManagedPosixStorageAdapter, MountedDirectoryAdapter } from './storage/adapter.js';
import { syncExternalMountToDb } from './storage/mount-index.js';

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

    await pool.query(
      `INSERT INTO fs_space_memberships (location_id, user_login, permission)
       VALUES ('space.department', 'admin', 'admin'), ('space.project', 'admin', 'admin'),
              ('loc.nas.enterprise', 'admin', 'read')`
    );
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
    let failNextDeletion = false;
    class TestManagedAdapter extends ManagedPosixStorageAdapter {
      override async deleteObject(key: string) {
        if (failNextDeletion) {
          failNextDeletion = false;
          throw new Error('Storage temporarily unavailable');
        }
        await super.deleteObject(key);
      }
    }
    const managed = new TestManagedAdapter(config.managedStorageRoot);
    const app = await buildApp({ pool, config, platformClient, logger: false, adapters: {
      managed, externalNas: new MountedDirectoryAdapter(config.externalNasRoot),
    } });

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

    const redeem = async (ticket: string) => {
      const redeemed = await app.inject({
        method: 'POST', url: '/api/v1/auth/redeem-ticket',
        headers: { origin: config.audienceOrigin }, payload: { ticket },
      });
      expect(redeemed.statusCode).toBe(200);
      return {
        cookie: String(redeemed.headers['set-cookie']).split(';')[0]!,
        origin: config.audienceOrigin,
        'x-csrf-token': redeemed.json().csrfToken as string,
      };
    };
    const alice = await redeem('a'.repeat(40));
    const bob = await redeem('b'.repeat(40));
    const admin = await redeem('c'.repeat(40));

    // 1. Personal space strict isolation: Alice sees her own private file; Bob CANNOT read Alice's private file (403)
    const alicePersonal = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?locationId=space.personal',
      headers: alice,
    });
    expect(alicePersonal.statusCode).toBe(200);
    const alicePrivate = alicePersonal
      .json()
      .items.find((i: { name: string }) => i.name === 'alice-private-notes.md');
    expect(alicePrivate).toBeTruthy();

    const bobTriesAlice = await app.inject({
      method: 'GET',
      url: `/api/v1/files/${alicePrivate.id}/content`,
      headers: bob,
    });
    expect(bobTriesAlice.statusCode).toBe(403);

    // Even admin cannot read Alice's unshared private personal file!
    const adminTriesAlice = await app.inject({
      method: 'GET',
      url: `/api/v1/files/${alicePrivate.id}/content`,
      headers: admin,
    });
    expect(adminTriesAlice.statusCode).toBe(403);

    // A verified recipient receives only read access and the owner can revoke it.
    const sharingUrl = `/api/v1/nodes/${alicePrivate.id}/share`;
    const directory = await app.inject({ method: 'GET', url: sharingUrl + '?q=admin', headers: alice });
    expect(directory.statusCode).toBe(200);
    expect(directory.json().recipients).toEqual([{ id: adminUser.id, login: 'admin', displayName: '系统管理员' }]);
    const granted = await app.inject({
      method: 'POST', url: sharingUrl, headers: alice, payload: { recipientId: adminUser.id },
    });
    expect(granted.statusCode).toBe(201);
    const readerMayNotManage = await app.inject({ method: 'GET', url: sharingUrl, headers: admin });
    expect(readerMayNotManage.statusCode).toBe(403);
    const adminShared = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?view=shared',
      headers: admin,
    });
    expect(adminShared.statusCode).toBe(200);
    const sharedFile = adminShared
      .json()
      .items.find((i: { name: string }) => i.name === 'alice-private-notes.md');
    expect(sharedFile).toBeTruthy();

    const grants = await app.inject({ method: 'GET', url: sharingUrl, headers: alice });
    const grantId = grants.json().grants[0].id;
    expect((await app.inject({ method: 'DELETE', url: `${sharingUrl}/${grantId}`, headers: alice })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/v1/files/${alicePrivate.id}/content`, headers: admin })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/v1/nodes?locationId=space.knowledge', headers: admin })).statusCode).toBe(403);

    // 3. Read-only Enterprise NAS mount: browsable + Range 206 PDF streaming works, writes are rejected with 403 READ_ONLY_MOUNT
    const nasBrowse = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?view=browse&locationId=loc.nas.enterprise',
      headers: admin,
    });
    expect(nasBrowse.statusCode).toBe(200);
    expect(nasBrowse.json().items.some((i: { name: string }) => i.name === '工程项目')).toBe(true);

    const projectBrowse = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?view=browse&locationId=space.project',
      headers: admin,
    });
    expect(projectBrowse.statusCode).toBe(200);
    expect(projectBrowse.json().items.some((i: { name: string }) => i.name === '清源水库除险加固工程')).toBe(true);

    const nasWriteAttempt = await app.inject({
      method: 'POST',
      url: '/api/v1/folders',
      headers: admin,
      payload: { locationId: 'loc.nas.enterprise', name: 'illegal-folder' },
    });
    expect(nasWriteAttempt.statusCode).toBe(403);
    expect(nasWriteAttempt.json().error.code).toBe('READ_ONLY_MOUNT');

    const adminPersonal = await app.inject({
      method: 'GET',
      url: '/api/v1/nodes?locationId=space.personal',
      headers: admin,
    });
    const pdfNode = adminPersonal
      .json()
      .items.find((i: { name: string }) => i.name === '工程设计报告.pdf');
    expect(pdfNode).toBeTruthy();

    const rangeRes = await app.inject({
      method: 'GET',
      url: `/api/v1/files/${pdfNode.id}/content`,
      headers: { ...admin, range: 'bytes=0-7' },
    });
    expect(rangeRes.statusCode).toBe(206);
    expect(rangeRes.headers['accept-ranges']).toBe('bytes');
    expect(rangeRes.headers['content-range']).toMatch(/^bytes 0-7\//);
    expect(rangeRes.body.startsWith('%PDF-1.4')).toBe(true);

    // 4. Create folder -> rename -> trash -> restore lifecycle
    const createdDir = await app.inject({
      method: 'POST',
      url: '/api/v1/folders',
      headers: admin,
      payload: { locationId: 'space.personal', name: '新建成果目录' },
    });
    expect(createdDir.statusCode).toBe(201);
    const dirId = createdDir.json().node.id as string;

    const renamed = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${dirId}`,
      headers: admin,
      payload: { name: '施工图成果目录' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().node.name).toBe('施工图成果目录');

    const trashed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${dirId}`,
      headers: admin,
    });
    expect(trashed.statusCode).toBe(200);

    const restored = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${dirId}/restore`,
      headers: admin,
    });
    expect(restored.statusCode).toBe(200);

    const noCsrf = await app.inject({
      method: 'POST', url: '/api/v1/folders', headers: { cookie: admin.cookie, origin: admin.origin },
      payload: { locationId: 'space.personal', name: 'CSRF required' },
    });
    expect(noCsrf.statusCode).toBe(403);

    const createFolder = async (headers: typeof admin, name: string, parentId?: string) => {
      const res = await app.inject({
        method: 'POST', url: '/api/v1/folders', headers,
        payload: { locationId: 'space.personal', name, parentId },
      });
      expect(res.statusCode).toBe(201);
      return res.json().node.id as string;
    };
    const upload = async (headers: typeof admin, name: string, content: string, parentId: string) => {
      const boundary = 'files-integration-boundary';
      return await app.inject({
        method: 'POST', url: `/api/v1/files/upload?locationId=space.personal&parentId=${parentId}`,
        headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: [
          `--${boundary}`,
          `Content-Disposition: form-data; name="file"; filename="${name}"`,
          'Content-Type: text/html', '', content, `--${boundary}--`, '',
        ].join('\r\n'),
      });
    };
    const sameName = 'Shared name %_';
    const aliceFolder = await createFolder(alice, sameName);
    const bobFolder = await createFolder(bob, sameName);
    const child = await createFolder(alice, 'child', aliceFolder);
    const aliceUpload = await upload(alice, 'note.html', '<h1>Draft</h1>', child);
    const bobUpload = await upload(bob, 'note.html', '<h1>Other draft</h1>', bobFolder);
    expect(aliceUpload.statusCode, aliceUpload.body).toBe(201);
    expect(bobUpload.statusCode, bobUpload.body).toBe(201);
    const aliceId = aliceUpload.json().node.id;
    const bobId = bobUpload.json().node.id;
    const contentPath = (id: string) => `/api/v1/files/${id}/content`;
    const bobContent = await app.inject({ method: 'GET', headers: bob, url: contentPath(bobId) });
    expect(bobContent.statusCode).toBe(200);
    expect(bobContent.headers['content-disposition']).toMatch(/^attachment/);
    expect(bobContent.headers['content-type']).toBe('application/octet-stream');
    expect(bobContent.headers['content-security-policy']).toContain('sandbox');
    expect(bobContent.headers['cache-control']).toContain('no-store');

    const duplicateUpload = await upload(bob, 'note.html', 'new draft', bobFolder);
    expect(duplicateUpload.statusCode).toBe(409);
    expect((await pool.query('SELECT 1 FROM fs_pending_uploads')).rowCount).toBe(0);
    const objects = await fsp.readdir(path.join(config.managedStorageRoot, 'objects'), { recursive: true, withFileTypes: true });
    const managedFileCount = (await pool.query('SELECT COUNT(*)::int AS count FROM fs_nodes WHERE storage_key IS NOT NULL AND location_id <> $1', ['loc.nas.enterprise'])).rows[0].count;
    expect(objects.filter((entry) => entry.isFile())).toHaveLength(managedFileCount);

    const move = await app.inject({
      method: 'PATCH', url: `/api/v1/nodes/${aliceFolder}`, headers: alice, payload: { name: 'Renamed %_' },
    });
    expect(move.statusCode).toBe(200);
    const bobNode = await app.inject({ method: 'GET', url: `/api/v1/nodes/${bobId}`, headers: bob });
    expect(bobNode.json().node.virtualPath).toBe(`/${sameName}/note.html`);
    const cycle = await app.inject({
      method: 'PATCH', url: `/api/v1/nodes/${aliceFolder}`, headers: alice, payload: { parentId: child },
    });
    expect(cycle.statusCode).toBe(400);

    const folderPath = `/api/v1/nodes/${aliceFolder}`;
    expect((await app.inject({ method: 'PATCH', url: folderPath, headers: alice, payload: { name: sameName } })).statusCode).toBe(200);
    const deletedEarlier = await createFolder(alice, 'deleted earlier', aliceFolder);
    expect((await app.inject({ method: 'DELETE', headers: alice, url: `/api/v1/nodes/${deletedEarlier}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', headers: alice, url: folderPath })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', headers: alice, url: contentPath(aliceId) })).statusCode).toBe(404);
    const hidden = await app.inject({ method: 'GET', headers: alice, url: '/api/v1/nodes?view=browse&search=note.html' });
    expect(hidden.json().items.some((node: { id: string }) => node.id === aliceId)).toBe(false);
    expect((await app.inject({ method: 'POST', headers: alice, url: folderPath + '/restore' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', headers: alice, url: contentPath(aliceId) })).statusCode).toBe(200);
    const trash = await app.inject({ method: 'GET', headers: alice, url: '/api/v1/nodes?view=trash' });
    expect(trash.json().items.some((node: { id: string }) => node.id === deletedEarlier)).toBe(true);
    const recent = await app.inject({ method: 'GET', headers: alice, url: '/api/v1/nodes?view=recent' });
    expect(recent.json().items.some((node: { id: string }) => node.id === aliceId)).toBe(true);
    expect(recent.json().items.some((node: { id: string }) => node.id === bobId)).toBe(false);

    expect((await app.inject({ method: 'DELETE', headers: alice, url: folderPath })).statusCode).toBe(200);
    failNextDeletion = true;
    expect((await app.inject({ method: 'DELETE', headers: alice, url: folderPath + '?permanent=1' })).statusCode).toBe(503);
    expect((await app.inject({ method: 'POST', headers: alice, url: folderPath + '/restore' })).statusCode).toBe(409);
    expect((await app.inject({ method: 'DELETE', headers: alice, url: folderPath + '?permanent=1' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', headers: bob, url: contentPath(bobId) })).body).toBe('<h1>Other draft</h1>');

    sessionStatuses.set('aaaa1111-1111-4111-8111-111111111111', 'locked');
    expect((await app.inject({ method: 'GET', url: '/api/v1/locations', headers: alice })).statusCode).toBe(423);
    sessionStatuses.set('aaaa1111-1111-4111-8111-111111111111', 'inactive');
    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: alice })).statusCode).toBe(401);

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
  it('indexes only observed changes when a NAS scan reaches its limit', async () => {
    const root = path.join(tmpStorageDir, 'bounded-mount');
    await fsp.mkdir(root);
    const locationId = 'loc.nas.bounded-test';
    await pool.query(
      `INSERT INTO fs_locations (id, name, category, mode, read_only, adapter_kind)
       VALUES ($1, 'Bounded mount', 'location', 'external_ro', true, 'mounted_dir_ro')`, [locationId]
    );
    const adapter = new MountedDirectoryAdapter(root);
    for (const name of ['a.txt', 'b.txt', 'z.txt']) await fsp.writeFile(path.join(root, name), name, 'utf8');
    expect(await syncExternalMountToDb(pool, locationId, adapter)).toEqual({ scanned: 3, missing: 0, complete: true });
    const getIndex = async (name: string) => (await pool.query(
      'SELECT id, status FROM fs_nodes WHERE location_id = $1 AND name = $2 ORDER BY created_at',
      [locationId, name]
    )).rows;
    const oldId = (await getIndex('b.txt'))[0].id;
    const replacement = path.join(root, `.${randomUUID()}`);
    await fsp.writeFile(replacement, 'a new resource', 'utf8');
    await fsp.rename(replacement, path.join(root, 'b.txt'));

    class BoundedAdapter extends MountedDirectoryAdapter {
      override scanTree() { return super.scanTree(2); }
    }
    expect(await syncExternalMountToDb(pool, locationId, new BoundedAdapter(root)))
      .toEqual({ scanned: 2, missing: 1, complete: false });
    expect((await getIndex('z.txt'))[0].status).toBe('active');
    await fsp.rename(root, root + '-offline');
    await expect(syncExternalMountToDb(pool, locationId, adapter)).rejects.toThrow();
    expect((await getIndex('z.txt'))[0].status).toBe('active');
    expect(await getIndex('b.txt')).toEqual([
      { id: oldId, status: 'missing' }, { id: expect.any(String), status: 'active' },
    ]);
  });

});
