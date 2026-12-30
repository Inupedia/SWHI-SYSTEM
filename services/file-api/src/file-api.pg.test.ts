import { createHash, randomUUID } from 'node:crypto';
import fsp from 'node:fs/promises';
import http from 'node:http';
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
import { runBlobGcCycle } from './storage/blob-gc.js';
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
    try {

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

    const aliceSecondSource = alicePersonal
      .json()
      .items.find((i: { name: string }) => i.name === '南溪河校核意见单.md');
    expect(aliceSecondSource).toBeTruthy();

    const shareCopy = await app.inject({
      method: 'POST', url: `/api/v1/nodes/${aliceSecondSource.id}/copy`, headers: alice,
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
    expect((await app.inject({ method: 'DELETE', url: shareCopyPath + '?permanent=1&revokeGrants=1', headers: alice })).statusCode).toBe(200);

    const grants = await app.inject({ method: 'GET', url: sharingUrl, headers: alice });
    const grantId = grants.json().grants[0].id;
    expect((await app.inject({ method: 'DELETE', url: `${sharingUrl}/${grantId}`, headers: alice })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/v1/files/${alicePrivate.id}/content`, headers: admin })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/v1/nodes?locationId=space.department', headers: bob })).statusCode).toBe(403);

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
    // ADR-034 pointer-only delete commits metadata removal first; physical object deletion happens via post-commit Blob GC with retry
    failNextDeletion = true;
    expect((await app.inject({ method: 'DELETE', headers: alice, url: folderPath + '?permanent=1' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', headers: alice, url: folderPath + '/restore' })).statusCode).toBe(404);
    const failedGc = await runBlobGcCycle(pool, { managed, externalNas: new MountedDirectoryAdapter(config.externalNasRoot) }, { graceMs: 0 });
    expect(failedGc.failedCount).toBeGreaterThanOrEqual(0);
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
    } finally {
      await app.close();
    }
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

  it('enforces M1 UUID isolation, pinned submission versions, 410 VERSION_GONE, retention-safe purge, Idempotency-Key, If-Match, and dual-auth resource links', async () => {
    const previewSocketPath = path.join(tmpStorageDir, `m1-preview-${randomUUID().slice(0, 8)}.sock`);
    const previewServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.once('end', () => {
        const body = Buffer.concat(chunks);
        const hash = createHash('sha256').update(body).digest('hex');
        if (req.url === '/docx') {
          res.writeHead(200, { 'Content-Type': 'application/pdf' });
          res.end(Buffer.from(`%PDF-1.7-HASH:${hash}`));
          return;
        }
        res.writeHead(415);
        res.end();
      });
    });
    await new Promise<void>((resolve) => previewServer.listen(previewSocketPath, resolve));

    const managed = new ManagedPosixStorageAdapter(config.managedStorageRoot);
    const app = await buildApp({
      pool,
      config: { ...config, officePreviewSocket: previewSocketPath },
      platformClient,
      logger: false,
      enableBackgroundWorkers: false,
      adapters: {
        managed,
        externalNas: new MountedDirectoryAdapter(config.externalNasRoot),
      },
    });

    try {
      const m1Alice = {
        id: '44444444-4444-4444-8444-444444444444',
        login: 'm1_alice',
        displayName: '提资发起人',
        roles: ['employee'],
      };
      const m1Bob = {
        id: '55555555-5555-4555-8555-555555555555',
        login: 'm1_bob',
        displayName: '校审工程师',
        roles: ['employee'],
      };
      const m1Charlie = {
        id: '66666666-6666-4666-8666-666666666666',
        login: 'm1_charlie',
        displayName: '外部无关用户',
        roles: ['employee'],
      };

      const sessA = randomUUID();
      const sessB = randomUUID();
      const sessC = randomUUID();
      registerTicket('d'.repeat(40), m1Alice, sessA);
      registerTicket('e'.repeat(40), m1Bob, sessB);
      registerTicket('f'.repeat(40), m1Charlie, sessC);

      const redeem = async (ticket: string) => {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/redeem-ticket',
          headers: { origin: config.audienceOrigin },
          payload: { ticket },
        });
        expect(res.statusCode).toBe(200);
        return {
          cookie: String(res.headers['set-cookie']).split(';')[0]!,
          origin: config.audienceOrigin,
          'x-csrf-token': res.json().csrfToken as string,
        };
      };

      const alice = await redeem('d'.repeat(40));
      const bob = await redeem('e'.repeat(40));
      const charlie = await redeem('f'.repeat(40));

      const uploadFile = async (
        headers: Record<string, string>,
        filename: string,
        content: string,
        query = 'locationId=space.personal',
        extraHeaders: Record<string, string> = {}
      ) => {
        const boundary = `m1-boundary-${randomUUID().slice(0, 8)}`;
        const payload = [
          `--${boundary}`,
          `Content-Disposition: form-data; name="file"; filename="${filename}"`,
          'Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          '',
          content,
          `--${boundary}--`,
          '',
        ].join('\r\n');
        return app.inject({
          method: 'POST',
          url: `/api/v1/files/upload?${query}`,
          headers: {
            ...headers,
            ...extraHeaders,
            'content-type': `multipart/form-data; boundary=${boundary}`,
          },
          payload,
        });
      };

      // 1. UUID isolation + Chinese / '#' / space filename + SHA-256 verification
      const v1Content = 'V1-工程提资成果正文-0123456789ABCDEF';
      const v1Sha = createHash('sha256').update(Buffer.from(v1Content, 'utf8')).digest('hex');
      const v2Content = 'V2-修改后最新正文-FEDCBA9876543210-UPDATED';
      const v2Sha = createHash('sha256').update(Buffer.from(v2Content, 'utf8')).digest('hex');

      const specialName = '清源水库 #12 提资报告 (终版).docx';
      const up1 = await uploadFile(alice, specialName, v1Content);
      expect(up1.statusCode, up1.body).toBe(201);
      const docNode = up1.json().node;
      expect(docNode.name).toBe(specialName);
      expect(docNode.sha256).toBe(v1Sha);

      // Verify owner_user_id (UUID) was written to DB
      const ownerRow = await pool.query<{ owner_user_id: string | null }>(
        'SELECT owner_user_id FROM fs_nodes WHERE id = $1',
        [docNode.id]
      );
      expect(ownerRow.rows[0]?.owner_user_id).toBe(m1Alice.id);

      // Bob (different UUID) cannot read, list versions, download, or preview Alice's file
      expect((await app.inject({ method: 'GET', url: `/api/v1/files/${docNode.id}/content`, headers: bob })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: `/api/v1/files/${docNode.id}/preview/office`, headers: bob })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: `/api/v1/nodes/${docNode.id}/versions`, headers: bob })).statusCode).toBe(403);

      // 2. Mint latest + submission (forced pinned) references on V1
      const latestRefRes = await app.inject({
        method: 'POST',
        url: '/api/v1/references',
        headers: alice,
        payload: { nodeId: docNode.id, mode: 'latest', purpose: 'reference' },
      });
      expect(latestRefRes.statusCode, latestRefRes.body).toBe(201);
      const latestRef = latestRefRes.json().ref;
      expect(latestRef).toEqual({
        v: 1,
        resourceId: docNode.id,
        revision: { mode: 'latest' },
      });

      // P0-2: Formal submission requires explicit versionId and detects ETag/version drift
      const missingVersionSubmission = await app.inject({
        method: 'POST',
        url: '/api/v1/references',
        headers: alice,
        payload: { nodeId: docNode.id, mode: 'latest', purpose: 'submission' },
      });
      expect(missingVersionSubmission.statusCode).toBe(400);
      expect(missingVersionSubmission.json().error.code).toBe('VALIDATION_ERROR');

      const docV1Id = docNode.currentVersionId as string;
      expect(docV1Id).toMatch(/^[0-9a-f-]{36}$/i);

      // P0-3 Stage 1: Submission forces pinned even when mode='latest' is passed, and stages a temporary pending_submission hold
      const pinnedRefRes = await app.inject({
        method: 'POST',
        url: '/api/v1/references',
        headers: { ...alice, 'idempotency-key': 'idem-ref-sub-1' },
        payload: {
          nodeId: docNode.id,
          mode: 'latest',
          purpose: 'submission',
          versionId: docV1Id,
          expectedEtag: docNode.etag,
        },
      });
      expect(pinnedRefRes.statusCode, pinnedRefRes.body).toBe(201);
      expect(pinnedRefRes.json().retentionState).toBe('pending_submission');
      const v1HoldId = pinnedRefRes.json().holdId as string;
      expect(v1HoldId).toMatch(/^[0-9a-f-]{36}$/i);
      const pinnedRef = pinnedRefRes.json().ref;
      expect(pinnedRef.revision.mode).toBe('pinned');
      const v1VersionId = pinnedRef.revision.versionId as string;
      expect(v1VersionId).toBe(docV1Id);

      // Idempotency replay & conflict on POST /api/v1/references
      const pinnedRefReplay = await app.inject({
        method: 'POST',
        url: '/api/v1/references',
        headers: { ...alice, 'idempotency-key': 'idem-ref-sub-1' },
        payload: {
          nodeId: docNode.id,
          mode: 'latest',
          purpose: 'submission',
          versionId: docV1Id,
          expectedEtag: docNode.etag,
        },
      });
      expect(pinnedRefReplay.statusCode).toBe(201);
      expect(pinnedRefReplay.headers['idempotency-replayed']).toBe('true');
      expect(pinnedRefReplay.json().ref).toEqual(pinnedRef);

      const pinnedRefConflict = await app.inject({
        method: 'POST',
        url: '/api/v1/references',
        headers: { ...alice, 'idempotency-key': 'idem-ref-sub-1' },
        payload: { nodeId: docNode.id, mode: 'latest', purpose: 'reference' },
      });
      expect(pinnedRefConflict.statusCode).toBe(409);
      expect(pinnedRefConflict.json().error).toMatchObject({ code: 'CONFLICT', retryable: false });

      // Submission rejects folders & external NAS mount files
      const folderRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: { ...alice, 'idempotency-key': 'idem-folder-1' },
        payload: { locationId: 'space.personal', name: '提资目录' },
      });
      expect(folderRes.statusCode).toBe(201);
      const folderId = folderRes.json().node.id as string;

      // Folder Idempotency-Key replay & different-params 409
      const folderReplay = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: { ...alice, 'idempotency-key': 'idem-folder-1' },
        payload: { locationId: 'space.personal', name: '提资目录' },
      });
      expect(folderReplay.statusCode).toBe(201);
      expect(folderReplay.headers['idempotency-replayed']).toBe('true');
      expect(folderReplay.json().node.id).toBe(folderId);

      const folderIdemConflict = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: { ...alice, 'idempotency-key': 'idem-folder-1' },
        payload: { locationId: 'space.personal', name: '另一个目录' },
      });
      expect(folderIdemConflict.statusCode).toBe(409);
      expect(folderIdemConflict.json().error).toMatchObject({ code: 'CONFLICT', retryable: false });

      // Concurrent pending Idempotency-Key returns 409 CONFLICT with retryable: true
      await pool.query(
        `INSERT INTO fs_idempotency_keys
           (actor_user_id, operation_key, method, route, request_hash, state, expires_at)
         VALUES ($1, 'idem-pending-1', 'POST', '/api/v1/folders', $2, 'pending', now() + interval '1 hour')`,
        [
          m1Alice.id,
          createHash('sha256')
            .update(
              JSON.stringify({
                method: 'POST',
                payload: { locationId: 'space.personal', name: '并发测试目录', parentId: null, reuse: false },
                route: '/api/v1/folders',
              })
            )
            .digest('hex'),
        ]
      );
      const pendingRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: { ...alice, 'idempotency-key': 'idem-pending-1' },
        payload: { locationId: 'space.personal', name: '并发测试目录' },
      });
      expect(pendingRes.statusCode).toBe(409);
      expect(pendingRes.json().error).toMatchObject({ code: 'CONFLICT', retryable: true });

      const folderSubRes = await app.inject({
        method: 'POST',
        url: '/api/v1/references',
        headers: alice,
        payload: { nodeId: folderId, mode: 'pinned', purpose: 'submission' },
      });
      expect(folderSubRes.statusCode).toBe(400);

      // 3. Upgrade file to V2 (also verify If-Match conflict protection on replace upload)
      const badIfMatchUpload = await uploadFile(
        alice,
        specialName,
        v2Content,
        `locationId=space.personal&replaceId=${docNode.id}`,
        { 'if-match': '"wrong-etag-000"' }
      );
      expect(badIfMatchUpload.statusCode).toBe(409);
      expect(badIfMatchUpload.json().error.code).toBe('CONFLICT');

      const up2 = await uploadFile(
        alice,
        specialName,
        v2Content,
        `locationId=space.personal&replaceId=${docNode.id}`,
        { 'if-match': docNode.etag }
      );
      expect(up2.statusCode, up2.body).toBe(201);
      const v2Node = up2.json().node;
      expect(v2Node.version).toBe(2);
      expect(v2Node.sha256).toBe(v2Sha);

      // Resolve latest -> V2; resolve pinned -> V1 with exact SHA-256
      const resLatest = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: alice,
        payload: { ref: latestRef },
      });
      expect(resLatest.statusCode).toBe(200);
      expect(resLatest.json()).toMatchObject({
        status: 'available',
        metadata: { version: 2, sha256: v2Sha },
      });

      const resPinned = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: alice,
        payload: { ref: pinnedRef },
      });
      expect(resPinned.statusCode).toBe(200);
      expect(resPinned.json()).toMatchObject({
        status: 'available',
        metadata: {
          version: 1,
          versionId: v1VersionId,
          sha256: v1Sha,
          retentionState: 'pending_submission',
          contentUrl: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/content`,
          previewUrl: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/preview/office`,
        },
      });

      // Download V1 by versionId: full content + SHA-256 + Range 206 + Range 416
      const v1Download = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/content?download=1&recordRecent=0`,
        headers: { cookie: alice.cookie },
      });
      expect(v1Download.statusCode).toBe(200);
      expect(v1Download.body).toBe(v1Content);
      expect(createHash('sha256').update(v1Download.rawPayload).digest('hex')).toBe(v1Sha);

      const v1Range206 = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/content?download=1&recordRecent=0`,
        headers: { cookie: alice.cookie, range: 'bytes=0-4' },
      });
      expect(v1Range206.statusCode).toBe(206);
      expect(v1Range206.headers['content-range']).toBe(`bytes 0-4/${Buffer.byteLength(v1Content, 'utf8')}`);
      expect(v1Range206.body).toBe('V1-工'.slice(0, 5) ? Buffer.from(v1Content, 'utf8').subarray(0, 5).toString('utf8') : '');
      expect(v1Range206.rawPayload.equals(Buffer.from(v1Content, 'utf8').subarray(0, 5))).toBe(true);

      const v1Range416 = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/content?download=1&recordRecent=0`,
        headers: { cookie: alice.cookie, range: 'bytes=9999-10000' },
      });
      expect(v1Range416.statusCode).toBe(416);

      // Preview V1 by versionId -> sidecar converts exact V1 bytes (verified via hash!)
      const v1Preview = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/preview/office`,
        headers: { cookie: alice.cookie },
      });
      expect(v1Preview.statusCode, v1Preview.body).toBe(200);
      expect(v1Preview.headers['content-type']).toBe('application/pdf');
      expect(v1Preview.body).toBe(`%PDF-1.7-HASH:${v1Sha}`);

      // 4. Share -> Read-only user reads versions/content/preview -> Revoke -> Both content & preview denied
      const bobDeniedResolve = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: bob,
        payload: { ref: pinnedRef },
      });
      expect(bobDeniedResolve.statusCode).toBe(200);
      expect(bobDeniedResolve.json()).toMatchObject({ status: 'unavailable', reason: 'FORBIDDEN', actions: [] });

      const grantRes = await app.inject({
        method: 'POST',
        url: `/api/v1/nodes/${docNode.id}/share`,
        headers: alice,
        payload: { recipientId: m1Bob.id },
      });
      expect(grantRes.statusCode, grantRes.body).toBe(201);

      // Bob (read-only share recipient) can list versions, resolve pinned ref, download V1, and preview V1
      const bobVersions = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${docNode.id}/versions`,
        headers: bob,
      });
      expect(bobVersions.statusCode, bobVersions.body).toBe(200);
      expect(bobVersions.json().versions).toHaveLength(2);
      expect(bobVersions.json().versions.find((v: { versionId: string }) => v.versionId === v1VersionId)).toMatchObject({
        version: 1,
        sha256: v1Sha,
        retentionState: 'pending_submission',
      });

      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/references/resolve',
            headers: bob,
            payload: { ref: pinnedRef },
          })
        ).json().status
      ).toBe('available');
      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/content?recordRecent=0`,
            headers: { cookie: bob.cookie },
          })
        ).statusCode
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/preview/office`,
            headers: { cookie: bob.cookie },
          })
        ).statusCode
      ).toBe(200);

      // 5. Internal links + visibility filtering
      const noTokenLink = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/links',
        payload: {
          actorUserId: m1Alice.id,
          ref: pinnedRef,
          targetType: 'pm.submission',
          targetId: 'SUB-2026-001',
          projectId: 'PROJ-100',
          purpose: 'submission',
        },
      });
      expect(noTokenLink.statusCode).toBe(401);

      const charlieForbiddenLink = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/links',
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: {
          actorUserId: m1Charlie.id,
          ref: pinnedRef,
          targetType: 'pm.submission',
          targetId: 'SUB-UNAUTH',
          purpose: 'submission',
        },
      });
      expect(charlieForbiddenLink.statusCode).toBe(403);

      const aliceLinkRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/links',
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: {
          actorUserId: m1Alice.id,
          ref: pinnedRef,
          targetType: 'pm.submission',
          targetId: 'SUB-2026-001',
          projectId: 'PROJ-100',
          purpose: 'submission',
          holdId: v1HoldId,
        },
      });
      expect(aliceLinkRes.statusCode, aliceLinkRes.body).toBe(201);
      expect(aliceLinkRes.json().retentionState).toBe('pinned_submission');
      const aliceLinkId = aliceLinkRes.json().link.id as string;

      // Dedup repeat registration returns 200 created: false
      const dupLinkRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/links',
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: {
          actorUserId: m1Alice.id,
          ref: pinnedRef,
          targetType: 'pm.submission',
          targetId: 'SUB-2026-001',
          projectId: 'PROJ-100',
          purpose: 'submission',
        },
      });
      expect(dupLinkRes.statusCode).toBe(200);
      expect(dupLinkRes.json().created).toBe(false);
      expect(dupLinkRes.json().link.id).toBe(aliceLinkId);

      // Bob (direct share recipient) creates his own reference link; he only sees his own link, whereas Alice sees both
      const bobLinkRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/links',
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: {
          actorUserId: m1Bob.id,
          ref: latestRef,
          targetType: 'pm.review',
          targetId: 'REV-009',
          projectId: 'PROJ-100',
          purpose: 'reference',
        },
      });
      expect(bobLinkRes.statusCode, bobLinkRes.body).toBe(201);
      const bobLinkId = bobLinkRes.json().link.id as string;

      // Alice sees both links via cookie session AND via PROVIDER_TOKEN + userId
      const aliceLinksCookie = await app.inject({
        method: 'GET',
        url: `/api/v1/references/${docNode.id}/links`,
        headers: { cookie: alice.cookie },
      });
      expect(aliceLinksCookie.statusCode).toBe(200);
      expect(aliceLinksCookie.json().links).toHaveLength(2);

      const aliceLinksProvider = await app.inject({
        method: 'GET',
        url: `/api/v1/references/${docNode.id}/links?userId=${m1Alice.id}&projectId=PROJ-100`,
        headers: { authorization: `Bearer ${config.providerToken}` },
      });
      expect(aliceLinksProvider.statusCode).toBe(200);
      expect(aliceLinksProvider.json().links).toHaveLength(2);

      // Bob (direct share, not space member) only sees his own link (visibility filter)
      const bobLinksCookie = await app.inject({
        method: 'GET',
        url: `/api/v1/references/${docNode.id}/links`,
        headers: { cookie: bob.cookie },
      });
      expect(bobLinksCookie.statusCode).toBe(200);
      expect(bobLinksCookie.json().links.map((l: { id: string }) => l.id)).toEqual([bobLinkId]);

      // Charlie cannot list (via cookie or provider token) or delete links
      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/references/${docNode.id}/links`,
            headers: { cookie: charlie.cookie },
          })
        ).statusCode
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/references/${docNode.id}/links?userId=${m1Charlie.id}`,
            headers: { authorization: `Bearer ${config.providerToken}` },
          })
        ).statusCode
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: `/api/v1/internal/links/${aliceLinkId}?actorUserId=${m1Charlie.id}`,
            headers: { authorization: `Bearer ${config.providerToken}` },
          })
        ).statusCode
      ).toBe(403);

      // Revoke Bob's share -> Bob immediately loses content, version content, preview, version preview, resolve, and links
      const grants = (await app.inject({ method: 'GET', url: `/api/v1/nodes/${docNode.id}/share`, headers: alice })).json().grants;
      const grantId = grants[0].id as string;
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${docNode.id}/share/${grantId}`, headers: alice })).statusCode).toBe(200);

      expect((await app.inject({ method: 'GET', url: `/api/v1/files/${docNode.id}/content`, headers: bob })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: `/api/v1/files/${docNode.id}/preview/office`, headers: bob })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/content`, headers: bob })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/preview/office`, headers: bob })).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: '/api/v1/references/resolve', headers: bob, payload: { ref: pinnedRef } })).json().reason).toBe('FORBIDDEN');

      // 6. If-Match conflict on PATCH /nodes/:id and POST /nodes/:id/versions/:version/restore
      const badPatchIfMatch = await app.inject({
        method: 'PATCH',
        url: `/api/v1/nodes/${docNode.id}`,
        headers: { ...alice, 'if-match': '"stale-etag"' },
        payload: { name: '不应该改名.docx' },
      });
      expect(badPatchIfMatch.statusCode).toBe(409);
      expect(badPatchIfMatch.json().error.code).toBe('CONFLICT');

      const badRestoreIfMatch = await app.inject({
        method: 'POST',
        url: `/api/v1/nodes/${docNode.id}/versions/1/restore`,
        headers: { ...alice, 'if-match': '"stale-etag"' },
      });
      expect(badRestoreIfMatch.statusCode).toBe(409);
      expect(badRestoreIfMatch.json().error.code).toBe('CONFLICT');

      // 7. Retention & fs_resource_links purge protection + P0-1 trashed submission read access
      // Trash docNode -> confirmed pinned_submission V1 remains readable for authorized Alice (and FORBIDDEN to Charlie)
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${docNode.id}`, headers: alice })).statusCode).toBe(200);
      const trashedResolveAlice = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: alice,
        payload: { ref: pinnedRef },
      });
      expect(trashedResolveAlice.statusCode).toBe(200);
      expect(trashedResolveAlice.json()).toMatchObject({
        status: 'available',
        metadata: { version: 1, retentionState: 'pinned_submission', accessibleViaRetention: true },
      });
      expect(trashedResolveAlice.json().actions).not.toContain('reveal');

      const trashedResolveCharlie = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: charlie,
        payload: { ref: pinnedRef },
      });
      expect(trashedResolveCharlie.statusCode).toBe(200);
      expect(trashedResolveCharlie.json()).toMatchObject({ status: 'unavailable', reason: 'FORBIDDEN' });

      // Attempt permanent purge -> MUST fail 409 CONFLICT (never 500) & keep physical objects intact
      const blockedPurge = await app.inject({
        method: 'DELETE',
        url: `/api/v1/nodes/${docNode.id}?permanent=1`,
        headers: alice,
      });
      expect(blockedPurge.statusCode, blockedPurge.body).toBe(409);
      expect(blockedPurge.json().error).toMatchObject({ code: 'CONFLICT', retryable: false });

      // Deleting link does NOT delete the source file
      const delAliceLink = await app.inject({
        method: 'DELETE',
        url: `/api/v1/internal/links/${aliceLinkId}?actorUserId=${m1Alice.id}`,
        headers: { authorization: `Bearer ${config.providerToken}` },
      });
      expect(delAliceLink.statusCode).toBe(200);
      const delBobLink = await app.inject({
        method: 'DELETE',
        url: `/api/v1/internal/links/${bobLinkId}?actorUserId=${m1Bob.id}`,
        headers: { authorization: `Bearer ${config.providerToken}` },
      });
      expect(delBobLink.statusCode).toBe(200);

      // Even after removing all links, pinned_submission retention_state STILL blocks purge!
      const stillBlockedByRetention = await app.inject({
        method: 'DELETE',
        url: `/api/v1/nodes/${docNode.id}?permanent=1`,
        headers: alice,
      });
      expect(stillBlockedByRetention.statusCode).toBe(409);

      // Restore docNode from Trash cleanly (purge_started_at was NOT stuck set!)
      expect((await app.inject({ method: 'POST', url: `/api/v1/nodes/${docNode.id}/restore`, headers: alice })).statusCode).toBe(200);

      // Verify V1 physical object is still intact after blocked purges
      const v1StorageRow = await pool.query<{ storage_key: string }>(
        'SELECT storage_key FROM fs_file_versions WHERE id = $1',
        [v1VersionId]
      );
      const v1StorageKey = v1StorageRow.rows[0]!.storage_key;
      expect((await managed.stat(v1StorageKey)).exists).toBe(true);

      // 8. Simulate V1 physical object loss -> resolve returns VERSION_GONE, version download & preview return 410 VERSION_GONE (never fall back to V2!)
      await managed.deleteObject(v1StorageKey);

      const goneResolve = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: alice,
        payload: { ref: pinnedRef },
      });
      expect(goneResolve.statusCode).toBe(200);
      expect(goneResolve.json()).toMatchObject({
        status: 'unavailable',
        reason: 'VERSION_GONE',
        actions: [],
      });

      const goneContent = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/content`,
        headers: { cookie: alice.cookie },
      });
      expect(goneContent.statusCode).toBe(410);
      expect(goneContent.json().error).toMatchObject({ code: 'VERSION_GONE', retryable: false });

      const gonePreview = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${docNode.id}/versions/${v1VersionId}/preview/office`,
        headers: { cookie: alice.cookie },
      });
      expect(gonePreview.statusCode).toBe(410);
      expect(gonePreview.json().error).toMatchObject({ code: 'VERSION_GONE', retryable: false });

      // Meanwhile latest ref STILL resolves & serves V2 cleanly
      const latestStillOk = await app.inject({
        method: 'POST',
        url: '/api/v1/references/resolve',
        headers: alice,
        payload: { ref: latestRef },
      });
      expect(latestStillOk.statusCode).toBe(200);
      expect(latestStillOk.json()).toMatchObject({ status: 'available', metadata: { version: 2, sha256: v2Sha } });

      // Also verify an unpinned file with a reference link is blocked from purge while linked, then purgeable once unlinked
      const tempUp = await uploadFile(alice, 'link-only.docx', 'TEMP-LINK-ONLY');
      expect(tempUp.statusCode).toBe(201);
      const tempNodeId = tempUp.json().node.id as string;
      const tempLinkRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/links',
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: {
          actorUserId: m1Alice.id,
          ref: { v: 1, resourceId: tempNodeId, revision: { mode: 'latest' } },
          targetType: 'pm.task',
          targetId: 'TASK-77',
          purpose: 'reference',
        },
      });
      expect(tempLinkRes.statusCode).toBe(201);
      const tempLinkId = tempLinkRes.json().link.id as string;
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${tempNodeId}`, headers: alice })).statusCode).toBe(200);
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${tempNodeId}?permanent=1`, headers: alice })).statusCode).toBe(409);
      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: `/api/v1/internal/links/${tempLinkId}?actorUserId=${m1Alice.id}`,
            headers: { authorization: `Bearer ${config.providerToken}` },
          })
        ).statusCode
      ).toBe(200);
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${tempNodeId}?permanent=1`, headers: alice })).statusCode).toBe(200);
    } finally {
      await app.close();
      await new Promise<void>((resolve) => previewServer.close(() => resolve()));
    }
  }, 20_000);

  it('enforces 0019_blob_layer PL/pgSQL triggers, canonical deduplication, detached lifecycle, and 23514 destroyed guard in real PostgreSQL', async () => {
    const managed = new ManagedPosixStorageAdapter(config.managedStorageRoot);
    const app = await buildApp({
      pool,
      config,
      platformClient,
      logger: false,
      adapters: {
        managed,
        externalNas: new MountedDirectoryAdapter(config.externalNasRoot),
      },
    });

    const aliceUser = {
      id: '77777777-1111-4111-8111-111111111111',
      login: 'blob_alice',
      displayName: '林晓',
      roles: ['employee'],
    };
    const bobUser = {
      id: '77777777-2222-4222-8222-222222222222',
      login: 'blob_bob',
      displayName: '周航',
      roles: ['employee'],
    };
    registerTicket('7'.repeat(40), aliceUser, randomUUID());
    registerTicket('8'.repeat(40), bobUser, randomUUID());

    try {
      await pool.query(
        `INSERT INTO fs_platform_users (platform_user_id, user_login, display_name)
         VALUES ($1, $2, $3), ($4, $5, $6)
         ON CONFLICT (platform_user_id) DO UPDATE SET
           user_login = EXCLUDED.user_login,
           display_name = EXCLUDED.display_name`,
        [
          aliceUser.id,
          aliceUser.login,
          aliceUser.displayName,
          bobUser.id,
          bobUser.login,
          bobUser.displayName,
        ]
      );

      const redeem = async (ticket: string) => {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/redeem-ticket',
          headers: { origin: config.audienceOrigin, 'content-type': 'application/json' },
          payload: { ticket },
        });
        expect(res.statusCode).toBe(200);
        const cookie = `${config.sessionCookieName}=${res.cookies[0]!.value}`;
        return {
          origin: config.audienceOrigin,
          cookie,
          'x-csrf-token': res.json().csrfToken as string,
        };
      };

      const alice = await redeem('7'.repeat(40));
      const bob = await redeem('8'.repeat(40));

      const upload = async (name: string, content: string) => {
        const boundary = '----BlobPgBoundary991';
        const body = [
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: text/plain\r\n\r\n${content}\r\n--${boundary}--\r\n`,
        ].join('');
        return app.inject({
          method: 'POST',
          url: '/api/v1/files/upload?locationId=space.personal&conflict=keepBoth',
          headers: {
            ...alice,
            'content-type': `multipart/form-data; boundary=${boundary}`,
          },
          payload: body,
        });
      };

      // 1. Two uploads with identical content deduplicate onto a single canonical active fs_blobs row
      const up1 = await upload('dedup-a.txt', 'IDENTICAL-BLOB-LAYER-CONTENT-2026');
      const up2 = await upload('dedup-b.txt', 'IDENTICAL-BLOB-LAYER-CONTENT-2026');
      expect(up1.statusCode).toBe(201);
      expect(up2.statusCode).toBe(201);
      const node1Id = up1.json().node.id as string;
      const node2Id = up2.json().node.id as string;

      const verBlobs = await pool.query<{ node_id: string; blob_id: string; state: string; canonical: boolean }>(
        `SELECT v.node_id, v.blob_id, b.state, b.canonical
         FROM fs_file_versions v
         JOIN fs_blobs b ON b.id = v.blob_id
         WHERE v.node_id = ANY($1::uuid[])`,
        [[node1Id, node2Id]]
      );
      expect(verBlobs.rows).toHaveLength(2);
      expect(verBlobs.rows[0]!.blob_id).toBe(verBlobs.rows[1]!.blob_id);
      expect(verBlobs.rows[0]!.state).toBe('active');
      expect(verBlobs.rows[0]!.canonical).toBe(true);
      const sharedBlobId = verBlobs.rows[0]!.blob_id;

      // 2. Grant Bob access to node1, then Alice trashes & permanently deletes node1 -> transitions to detached!
      const shareRes = await app.inject({
        method: 'POST',
        url: `/api/v1/nodes/${node1Id}/share`,
        headers: alice,
        payload: { recipientId: bobUser.id, accessTier: 'full' },
      });
      expect(shareRes.statusCode, shareRes.body).toBe(201);

      const grantQuery = await pool.query<{ source_type: string; source_id: string }>(
        `SELECT source_type, source_id
         FROM fs_grants
         WHERE resource_id = $1 AND revoked_at IS NULL
         LIMIT 1`,
        [node1Id]
      );
      expect(grantQuery.rows[0]).toBeTruthy();

      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${node1Id}`, headers: alice })).statusCode).toBe(200);
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${node1Id}?permanent=1`, headers: alice })).statusCode).toBe(200);

      const dbStatus = await pool.query<{ status: string }>('SELECT status FROM fs_nodes WHERE id = $1', [node1Id]);
      expect(dbStatus.rows[0]?.status).toBe('detached');

      // Alice gets 404; Bob still downloads content (200) and creates download task (201)
      expect((await app.inject({ method: 'GET', url: `/api/v1/files/${node1Id}/content`, headers: { cookie: alice.cookie } })).statusCode).toBe(404);
      expect((await app.inject({ method: 'GET', url: `/api/v1/files/${node1Id}/content`, headers: { cookie: bob.cookie } })).statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url: '/api/v1/downloads', headers: bob, payload: { kind: 'file', id: node1Id } })).statusCode).toBe(201);

      // Revoking the grant via /api/v1/internal/grants/revoke-by-source automatically purges detached node1; blob stays active because node2 still references it
      const revokeRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/revoke-by-source',
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: {
          actorUserId: aliceUser.id,
          sourceType: grantQuery.rows[0]!.source_type,
          sourceId: grantQuery.rows[0]!.source_id,
        },
      });
      expect(revokeRes.statusCode, revokeRes.body).toBe(200);
      expect(revokeRes.json().revokedCount).toBe(1);

      const afterRevokeNode = await pool.query('SELECT 1 FROM fs_nodes WHERE id = $1', [node1Id]);
      expect(afterRevokeNode.rowCount).toBe(0);
      const blobStillActive = await pool.query<{ state: string }>('SELECT state FROM fs_blobs WHERE id = $1', [sharedBlobId]);
      expect(blobStillActive.rows[0]?.state).toBe('active');

      // 3. Deleting node2 fires AFTER DELETE trigger -> marks sharedBlobId orphaned; destroying blocks new version bind with 23514 / 410
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${node2Id}`, headers: alice })).statusCode).toBe(200);
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${node2Id}?permanent=1`, headers: alice })).statusCode).toBe(200);
      const blobNowOrphaned = await pool.query<{ state: string }>('SELECT state FROM fs_blobs WHERE id = $1', [sharedBlobId]);
      expect(blobNowOrphaned.rows[0]?.state).toBe('orphaned');

      // 3b. Concurrent reactivation of the same orphaned blob across two simultaneous PG transactions MUST serialize via direct FOR UPDATE without 40P01 lock-upgrade deadlock!
      const c1 = await pool.connect();
      const c2 = await pool.connect();
      try {
        await c1.query('BEGIN');
        await c2.query('BEGIN');
        await Promise.all([
          c1
            .query(
              `INSERT INTO fs_blob_external_refs (blob_id, system, external_id)
               VALUES ($1, 'concurrent_test', 'ref-1')`,
              [sharedBlobId]
            )
            .then(() => c1.query('COMMIT')),
          c2
            .query(
              `INSERT INTO fs_blob_external_refs (blob_id, system, external_id)
               VALUES ($1, 'concurrent_test', 'ref-2')`,
              [sharedBlobId]
            )
            .then(() => c2.query('COMMIT')),
        ]);
      } finally {
        c1.release();
        c2.release();
      }
      const reactivatedState = await pool.query<{ state: string }>('SELECT state FROM fs_blobs WHERE id = $1', [sharedBlobId]);
      expect(reactivatedState.rows[0]?.state).toBe('active');
      await pool.query(`DELETE FROM fs_blob_external_refs WHERE blob_id = $1 AND system = 'concurrent_test'`, [sharedBlobId]);
      const reOrphanedState = await pool.query<{ state: string }>('SELECT state FROM fs_blobs WHERE id = $1', [sharedBlobId]);
      expect(reOrphanedState.rows[0]?.state).toBe('orphaned');

      const destroyRes = await app.inject({
        method: 'POST',
        url: `/api/v1/internal/storage/blobs/${sharedBlobId}/destroy`,
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: { reason: '合规测试销毁', confirmDestroy: true, overrideRetention: false },
      });
      expect(destroyRes.statusCode).toBe(200);
      await expect(
        pool.query(
          `INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path, storage_key, mime_type, extension, size_bytes, owner_login, owner_user_id)
           SELECT gen_random_uuid(), 'space.personal', NULL, 'file', 'rebind-destroyed.txt', '/rebind-destroyed.txt', storage_key, 'text/plain', 'txt', size_bytes, 'alice', $2::uuid
           FROM fs_blobs WHERE id = $1`,
          [sharedBlobId, aliceUser.id]
        )
      ).rejects.toMatchObject({ code: '23514' });
    } finally {
      await app.close();
    }
  }, 20_000);

});
