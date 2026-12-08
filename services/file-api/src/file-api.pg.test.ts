import fsp from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

    const shareCopy = await app.inject({
      method: 'POST', url: `/api/v1/nodes/${alicePrivate.id}/copy`, headers: alice,
      payload: { locationId: 'space.personal', parentId: null, conflict: 'keepBoth' },
    });
    expect(shareCopy.statusCode).toBe(201);
    const shareCopyId = shareCopy.json().nodeId;
    const shareCopyPath = `/api/v1/nodes/${shareCopyId}`;
    expect((await app.inject({
      method: 'PATCH', url: shareCopyPath, headers: alice, payload: { name: 'zzz_% shared.md' },
    })).statusCode).toBe(200);
    expect((await app.inject({
      method: 'POST', url: shareCopyPath + '/share', headers: alice, payload: { recipientId: adminUser.id },
    })).statusCode).toBe(201);

    const namedShares = '/api/v1/nodes?view=shared&sort=name&pageSize=1';
    const firstShare = await app.inject({ method: 'GET', url: namedShares, headers: admin });
    expect(firstShare.json()).toMatchObject({ total: 2, page: 1, items: [{ id: alicePrivate.id }] });
    const focusedShare = await app.inject({ method: 'GET', url: namedShares + '&focusId=' + shareCopyId, headers: admin });
    expect(focusedShare.json()).toMatchObject({ total: 2, page: 2, items: [{ id: shareCopyId }] });
    const literalShare = await app.inject({ method: 'GET', url: namedShares + '&search=_%25', headers: admin });
    expect(literalShare.json()).toMatchObject({ total: 1, page: 1, items: [{ id: shareCopyId }] });
    expect((await app.inject({ method: 'DELETE', url: shareCopyPath, headers: alice })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: shareCopyPath + '?permanent=1', headers: alice })).statusCode).toBe(200);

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
    const upload = async (headers: typeof admin, name: string, content: string, parentId: string, replaceId?: string) => {
      const boundary = 'files-integration-boundary';
      return await app.inject({
        method: 'POST', url: `/api/v1/files/upload?locationId=space.personal&parentId=${parentId}${replaceId ? `&replaceId=${replaceId}` : ''}`,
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

    const imageFolder = await createFolder(alice, 'Image navigation');
    const imageNames = ['a-image.png', 'b-vector.svg', 'm-notes.txt', 'z-image.png'];
    const imageIds: string[] = [];
    for (const name of imageNames) {
      const file = await upload(alice, name, 'test metadata', imageFolder);
      expect(file.statusCode).toBe(201);
      imageIds.push(file.json().node.id);
    }
    const images = `/api/v1/nodes?locationId=space.personal&parentId=${imageFolder}&pageSize=1`;
    const nextImage = await app.inject({
      method: 'GET', url: `${images}&focusId=${imageIds[0]}&imageStep=next`, headers: alice,
    });
    expect(nextImage.json()).toMatchObject({ adjacentImageId: imageIds[3], page: 4, items: [{ id: imageIds[3] }] });
    const searchPrevious = await app.inject({
      method: 'GET', url: `/api/v1/nodes?view=search&kind=file&extension=png&sort=relevance&search=image&focusId=${imageIds[3]}&imageStep=previous`,
      headers: alice,
    });
    expect(searchPrevious.json()).toMatchObject({ adjacentImageId: imageIds[0] });
    const privateImage = await app.inject({
      method: 'GET', url: `/api/v1/nodes?view=search&focusId=${imageIds[0]}&imageStep=next`, headers: bob,
    });
    expect(privateImage.json()).toMatchObject({ adjacentImageId: null, total: expect.any(Number) });
    const boundary = await app.inject({
      method: 'GET', url: `${images}&focusId=${imageIds[3]}&imageStep=next`, headers: alice,
    });
    expect(boundary.json()).toMatchObject({ adjacentImageId: null });

    await pool.query(
      `INSERT INTO fs_user_recent_resources (user_id, node_id, accessed_at)
       VALUES ($1, $2, now() - interval '2 hours'), ($1, $3, now() - interval '1 hour')`,
      [aliceUser.id, imageIds[0], imageIds[3]],
    );
    const recentImages = `/api/v1/nodes?view=recent&focusId=${imageIds[3]}&imageStep=next`;
    const imageRead = await app.inject({
      method: 'GET', url: contentPath(imageIds[0]!) + '?recordRecent=0', headers: alice,
    });
    expect(imageRead.statusCode).toBe(200);
    const recentNext = await app.inject({ method: 'GET', url: recentImages, headers: alice });
    expect(recentNext.json()).toMatchObject({ adjacentImageId: imageIds[0] });

    await pool.query(
      `INSERT INTO fs_nodes (id, location_id, kind, name, virtual_path, owner_login)
       SELECT gen_random_uuid(), 'space.personal', 'folder', 'page-fixture-' || lpad(i::text,3,'0'),
         '/page-fixture-' || lpad(i::text,3,'0'), 'alice'
       FROM generate_series(1, 125) i`
    );
    const listingUrl = '/api/v1/nodes?locationId=space.personal&search=page-fixture&pageSize=80';
    const firstPage = await app.inject({ method: 'GET', url: listingUrl, headers: alice });
    expect(firstPage.json()).toMatchObject({ total: 125, page: 1, canCreate: true });
    expect(firstPage.json().items).toHaveLength(80);
    const secondPage = await app.inject({ method: 'GET', url: listingUrl + '&page=2', headers: alice });
    expect(secondPage.json().items).toHaveLength(45);
    const final = secondPage.json().items.at(-1);
    const focused = await app.inject({ method: 'GET', url: listingUrl + '&focusId=' + final.id, headers: alice });
    expect(focused.json().page).toBe(2);
    expect(focused.json().items.at(-1).id).toBe(final.id);
    expect(final.capabilities).toContain('createChild');
    const bobSpaces = await app.inject({ method: 'GET', url: '/api/v1/locations', headers: bob });
    expect(bobSpaces.json().locations.find((item: { id: string }) => item.id === 'space.project').canCreate).toBe(false);

    const copied = await app.inject({
      method: 'POST', url: `/api/v1/nodes/${aliceFolder}/copy`, headers: alice,
      payload: { locationId: 'space.personal', parentId: null, conflict: 'keepBoth' },
    });
    expect(copied.statusCode, copied.body).toBe(201);
    expect(copied.json().name).toBe(sameName + ' 副本');
    const copyPath = `/api/v1/nodes/${copied.json().nodeId}`;
    const archive = await app.inject({
      method: 'GET', url: `/api/v1/files/archive?ids=${copied.json().nodeId}`, headers: alice,
    });
    expect(archive.statusCode).toBe(200);
    expect(archive.rawPayload.subarray(0, 2).toString()).toBe('PK');
    expect(archive.rawPayload.includes(Buffer.from('child/note.html'))).toBe(true);
    expect((await app.inject({
      method: 'GET', url: `/api/v1/files/archive?ids=${copied.json().nodeId}`, headers: bob,
    })).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: copyPath, headers: alice })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: copyPath + '?permanent=1', headers: alice })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', headers: alice, url: contentPath(aliceId) })).body).toBe('<h1>Draft</h1>');

    const relocationSource = await createFolder(alice, 'relocation-source');
    const relocationChild = await createFolder(alice, 'relocation-child', relocationSource);
    const relocated = await app.inject({
      method: 'POST', url: `/api/v1/nodes/${relocationSource}/relocate`, headers: alice,
      payload: { locationId: 'space.project', parentId: null },
    });
    expect(relocated.statusCode, relocated.body).toBe(200);
    expect(relocated.json().nodeId).toBe(relocationSource);
    const movedChild = await app.inject({ method: 'GET', url: `/api/v1/nodes/${relocationChild}`, headers: alice });
    expect(movedChild.json().node).toMatchObject({
      locationId: 'space.project', id: relocationChild, parentId: relocationSource,
      virtualPath: '/relocation-source/relocation-child',
    });
    expect(movedChild.json().node.capabilities).not.toContain('relocate');
    const readonlyChild = await app.inject({ method: 'GET', url: `/api/v1/nodes/${relocationChild}`, headers: bob });
    expect(readonlyChild.json().node.capabilities).not.toContain('createChild');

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

    const versionUpload = await upload(bob, 'note.html', '<h1>New draft</h1>', bobFolder, bobId);
    expect(versionUpload.statusCode, versionUpload.body).toBe(201);
    expect(versionUpload.json().node).toMatchObject({ id: bobId, version: 2 });
    const oldContent = await app.inject({ method: 'GET', headers: bob, url: contentPath(bobId) + '?version=1' });
    expect(oldContent.body).toBe('<h1>Other draft</h1>');
    for (const format of ['worksheet', 'drawing']) {
      const preview = `/api/v1/files/${bobId}/preview/${format}`;
      expect((await app.inject({ method: 'GET', url: preview })).statusCode).toBe(401);
      expect((await app.inject({ method: 'GET', url: preview, headers: alice })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: preview, headers: bob })).statusCode).toBe(415);
    }
    const restoredVersion = await app.inject({
      method: 'POST', headers: bob, url: `/api/v1/nodes/${bobId}/versions/1/restore`,
    });
    expect(restoredVersion.json().version).toBe(3);
    expect((await app.inject({ method: 'GET', headers: bob, url: contentPath(bobId) })).body).toBe(oldContent.body);

    const tag = await app.inject({
      method: 'PUT', headers: bob, url: `/api/v1/nodes/${bobId}/tags`,
      payload: { tags: [{ name: '待审查', color: 'blue' }] },
    });
    expect(tag.statusCode, tag.body).toBe(200);
    const filter = new URLSearchParams({ view: 'search', search: 'note.html', sort: 'relevance', tag: '待审查', extension: 'html', minSize: '5' });
    const discovered = await app.inject({ method: 'GET', headers: bob, url: '/api/v1/nodes?' + filter });
    expect(discovered.statusCode, discovered.body).toBe(200);
    expect(discovered.json().items).toEqual([expect.objectContaining({ id: bobId, tags: [{ name: '待审查', color: 'blue' }] })]);
    expect((await app.inject({ method: 'GET', headers: alice, url: '/api/v1/nodes?' + filter })).json().total).toBe(0);

    const resumable = await app.inject({
      method: 'POST', url: '/api/v1/uploads', headers: bob,
      payload: { locationId: 'space.personal', parentId: bobFolder, name: 'resumed.txt', mime: 'text/plain', sizeBytes: 11 },
    });
    expect(resumable.statusCode, resumable.body).toBe(201);
    const uploadPath = `/api/v1/uploads/${resumable.json().id}`;
    const writeChunk = (offset: number, data: string) => app.inject({
      method: 'PATCH', url: `${uploadPath}?offset=${offset}`,
      headers: { ...bob, 'content-type': 'application/octet-stream' }, payload: Buffer.from(data),
    });
    const firstChunk = await writeChunk(0, 'first ');
    expect(firstChunk.json()).toEqual({ offset: 6 });
    expect((await writeChunk(0, 'unused')).statusCode).toBe(409);
    expect((await app.inject({ method: 'GET', url: uploadPath, headers: alice })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: uploadPath, headers: bob })).json().offset).toBe(6);
    expect((await writeChunk(6, 'part!')).json()).toEqual({ offset: 11 });
    const completeUpload = () => app.inject({ method: 'POST', url: `${uploadPath}/complete`, headers: bob, payload: {} });
    const completed = await completeUpload();
    expect(completed.statusCode, completed.body).toBe(200);
    expect((await completeUpload()).json()).toEqual(completed.json());
    expect((await app.inject({ method: 'GET', headers: bob, url: contentPath(completed.json().nodeId) })).body).toBe('first part!');

    const newDownload = () => app.inject({
      method: 'POST', url: '/api/v1/downloads', headers: bob,
      payload: { kind: 'file', id: completed.json().nodeId },
    });
    const downloadTask = await newDownload();
    expect(downloadTask.statusCode, downloadTask.body).toBe(201);
    const download = downloadTask.json();
    const downloadState = `/api/v1/downloads/${download.id}`;
    expect((await app.inject({ method: 'GET', headers: alice, url: downloadState })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', headers: alice, url: download.url })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', headers: bob, url: downloadState })).json().status).toBe('waiting');
    const received = await app.inject({ method: 'GET', headers: bob, url: download.url });
    expect(received.body).toBe('first part!');
    expect((await app.inject({ method: 'GET', headers: bob, url: downloadState })).json()).toMatchObject({
      status: 'complete', transferred: 11, total: 11,
    });
    const resumableDownload = (await newDownload()).json();
    const partialHeaders = { ...bob, range: 'bytes=0-4', 'if-range': received.headers.etag };
    expect((await app.inject({ method: 'GET', headers: partialHeaders, url: resumableDownload.url })).statusCode).toBe(206);
    const rangeHeaders = { ...partialHeaders, range: 'bytes=5-' };
    expect((await app.inject({ method: 'GET', headers: rangeHeaders, url: resumableDownload.url })).body).toBe(' part!');
    expect((await app.inject({ method: 'GET', headers: bob, url: `/api/v1/downloads/${resumableDownload.id}` })).json().status).toBe('complete');
    const canceled = (await newDownload()).json();
    expect((await app.inject({ method: 'DELETE', headers: bob, url: `/api/v1/downloads/${canceled.id}` })).json().status).toBe('canceled');
    expect((await app.inject({ method: 'GET', headers: bob, url: canceled.url })).statusCode).toBe(409);

    const sourceFolder = await createFolder(bob, 'ZIP round trip', bobFolder);
    await createFolder(bob, 'empty child', sourceFolder);
    expect((await upload(bob, 'document.txt', '原始文件内容', sourceFolder)).statusCode).toBe(201);
    const destination = { locationId: 'space.personal', parentId: bobFolder };
    const compressed = await app.inject({
      method: 'POST', url: '/api/v1/files/archive', headers: bob,
      payload: { ...destination, ids: [sourceFolder], name: 'round-trip.zip' },
    });
    expect(compressed.statusCode, compressed.body).toBe(201);
    const zipId = compressed.json().nodeId;
    expect((await app.inject({ method: 'GET', headers: bob, url: contentPath(zipId) })).rawPayload.subarray(0, 2).toString()).toBe('PK');
    const extractPath = `/api/v1/files/${zipId}/extract`;
    const output = { ...destination, name: 'extracted contents' };
    expect((await app.inject({ method: 'POST', url: extractPath, headers: alice, payload: output })).statusCode).toBe(403);
    const extracted = await app.inject({ method: 'POST', url: extractPath, headers: bob, payload: output });
    expect(extracted.statusCode, extracted.body).toBe(201);
    const childrenOf = async (parentId: string) => (await app.inject({
      method: 'GET', url: `/api/v1/nodes?locationId=space.personal&parentId=${parentId}`, headers: bob,
    })).json().items as { id: string; name: string; kind: string }[];
    const [newFolder] = await childrenOf(extracted.json().nodeId);
    expect(newFolder).toMatchObject({ name: 'ZIP round trip', kind: 'folder' });
    const extractedFiles = await childrenOf(newFolder!.id);
    expect(extractedFiles.map((entry) => entry.name).sort()).toEqual(['document.txt', 'empty child']);
    const document = extractedFiles.find((entry) => entry.kind === 'file')!;
    expect((await app.inject({ method: 'GET', headers: bob, url: contentPath(document.id) })).body).toBe('原始文件内容');
    expect((await app.inject({ method: 'POST', url: extractPath, headers: bob, payload: output })).statusCode).toBe(409);
    const invalid = await upload(bob, 'invalid.zip', 'A regular text file', bobFolder);
    const rejected = await app.inject({
      method: 'POST', url: `/api/v1/files/${invalid.json().node.id}/extract`, headers: bob,
      payload: { ...destination, name: 'invalid output' },
    });
    expect(rejected.statusCode).toBe(422);
    expect((await pool.query('SELECT count(*)::int AS pending FROM fs_pending_uploads')).rows[0]?.pending).toBe(0);

    const batchPath = path.join(config.externalNasRoot, 'batch-scan');
    await fsp.mkdir(batchPath);
    await Promise.all(Array.from({ length: 250 }, (_, index) => fsp.writeFile(path.join(batchPath, `entry-${index}.txt`), 'test', 'utf8')));
    const scheduled = await app.inject({ method: 'POST', headers: admin, url: '/api/v1/locations/loc.nas.enterprise/sync' });
    expect(scheduled.statusCode, scheduled.body).toBe(202);
    await vi.waitFor(async () => {
      const mounted = (await app.inject({ method: 'GET', headers: admin, url: '/api/v1/locations' })).json().locations
        .find((item: { id: string }) => item.id === 'loc.nas.enterprise');
      expect(mounted.status).toBe('online');
      expect(mounted.scan?.phase).toBe('complete');
      expect(mounted.scan.indexed).toBeGreaterThan(240);
    }, { timeout: 10_000, interval: 150 });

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
  }, 15_000);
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
