import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import type { FileApiConfig } from './config/env.js';
import { runMigrations } from './scripts/migrate.js';
import { seedFilesData } from './scripts/seed.js';

const PG_TEST_URL = process.env.FILES_TEST_DATABASE_URL?.trim();
const REQUIRE_PG_TESTS = process.env.REQUIRE_PG_TESTS === '1' || process.env.CI === 'true';

function assertSafeTestDatabaseUrl(url: string): void {
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run PG chat-grants test against non-test DB "${dbName}"`);
  }
}

const describePg = Boolean(PG_TEST_URL) || REQUIRE_PG_TESTS ? describe : describe.skip;

describePg('@swhi/file-api chat grants end-to-end SQL integration (real PostgreSQL)', () => {
  let pool: Pool;
  let tmpDir: string;
  let config: FileApiConfig;

  const SENDER_ID = '11111111-1111-4111-8111-111111111111';
  const RECIPIENT_ID = '22222222-2222-4222-8222-222222222222';
  const LATE_ID = '33333333-3333-4333-8333-333333333333';
  const CONV_A = '44444444-4444-4444-8444-444444444441';
  const CONV_B = '44444444-4444-4444-8444-444444444442';
  const PROVIDER_TOKEN = 'chat-grants-pg-provider-secret-token-123456';

  const platformClient: PlatformAuthClient = {
    async redeemLaunchTicket() {
      return null;
    },
    async checkBusinessSessionStatus() {
      return { status: 'active', expiresAt: new Date(Date.now() + 3_600_000).toISOString() };
    },
  };

  beforeAll(async () => {
    if (!PG_TEST_URL) {
      throw new Error('FILES_TEST_DATABASE_URL is required when REQUIRE_PG_TESTS=1 or CI=true.');
    }
    assertSafeTestDatabaseUrl(PG_TEST_URL);
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-chat-grants-pg-'));
    const managedStorageRoot = path.join(tmpDir, 'managed');
    const externalNasRoot = path.join(tmpDir, 'nas');

    pool = new Pool({ connectionString: PG_TEST_URL });
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await runMigrations(PG_TEST_URL);
    await seedFilesData({ databaseUrl: PG_TEST_URL, managedStorageRoot, externalNasRoot });

    config = {
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3003,
      databaseUrl: PG_TEST_URL,
      platformApiInternalUrl: 'http://127.0.0.1:3001',
      serviceId: 'files.workspace',
      serviceSecret: 's'.repeat(40),
      appId: 'files.workspace',
      audienceOrigin: 'http://127.0.0.1:3083',
      providerToken: PROVIDER_TOKEN,
      sessionCookieName: 'swhi_files_session',
      trustedOrigins: ['http://127.0.0.1:3083'],
      managedStorageRoot,
      externalNasRoot,
      maxUploadBytes: 10 * 1024 * 1024,
    };
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (tmpDir) await fsp.rm(tmpDir, { recursive: true, force: true });
  });

  it('executes full SQL chain: chat upload -> grant -> recipient preview/watermark -> leave retains history -> post-leave blocked -> rejoin retains window -> Option A forward -> recall', async () => {
    const app = await buildApp({ pool, config, platformClient, enableBackgroundWorkers: false, logger: false });
    const auth = { authorization: `Bearer ${PROVIDER_TOKEN}` };

    async function uploadChatText(name: string, content: string): Promise<string> {
      const boundary = '----SwhiChatPgBoundary';
      const body =
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${name}"\r\n` +
        `Content-Type: text/plain\r\n\r\n` +
        `${content}\r\n` +
        `--${boundary}--\r\n`;
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/internal/files/upload?actorUserId=${SENDER_ID}&actorLogin=sender_eng&locationId=space.chat&fileName=${encodeURIComponent(name)}`,
        headers: { ...auth, 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: body,
      });
      expect(res.statusCode, res.body).toBe(201);
      return res.json().item.ref.resourceId as string;
    }

    try {
      const file1Id = await uploadChatText('report-seq1.txt', '渗流计算结果 V1');
      const file2Id = await uploadChatText('full-seq2.txt', '完全访问图纸说明');
      const file4Id = await uploadChatText('post-leave-seq4.txt', '退群后新发文件');

      // 1. seq=1 sent with default tier (download_watermarked)
      const g1 = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/message',
        headers: auth,
        payload: {
          actorUserId: SENDER_ID,
          actorLogin: 'sender_eng',
          conversationId: CONV_A,
          messageId: '55555555-5555-4555-8555-555555555501',
          messageSeq: 1,
          members: [
            { userId: SENDER_ID, visibleFromSeq: 0 },
            { userId: RECIPIENT_ID, visibleFromSeq: 0 },
          ],
          attachments: [{ v: 1, resourceId: file1Id, revision: { mode: 'latest' } }],
        },
      });
      expect(g1.statusCode, g1.body).toBe(201);
      const pinned1 = g1.json().pinnedAttachments[0];

      // Recipient resolves & reads watermarked content (cannot reveal chat file)
      const resolve1 = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/collaboration/resolve',
        headers: auth,
        payload: {
          actor: { userId: RECIPIENT_ID, login: 'recipient_eng' },
          refs: [{ v: 1, type: 'file', id: file1Id, provider: 'files.workspace', versionId: pinned1.revision.versionId }],
        },
      });
      expect(resolve1.statusCode).toBe(200);
      expect(resolve1.json().items[0]).toMatchObject({
        status: 'available',
        metadata: { canReveal: false, canDownload: true, watermark: true, accessTier: 'download_watermarked' },
      });

      const content1 = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${file1Id}/content?actorUserId=${RECIPIENT_ID}&actorLogin=recipient_eng&versionId=${pinned1.revision.versionId}`,
        headers: auth,
      });
      expect(content1.statusCode).toBe(200);
      expect(content1.body).toContain('recipient_eng');

      // Option A: Recipient CANNOT forward a download_watermarked file
      const fwdDenied = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/message',
        headers: auth,
        payload: {
          actorUserId: RECIPIENT_ID,
          actorLogin: 'recipient_eng',
          conversationId: CONV_B,
          messageId: '55555555-5555-4555-8555-555555555599',
          messageSeq: 10,
          members: [{ userId: RECIPIENT_ID, visibleFromSeq: 0 }],
          attachments: [pinned1],
        },
      });
      expect(fwdDenied.statusCode).toBe(403);
      expect(fwdDenied.json().error.code).toBe('FORWARD_FORBIDDEN');

      // 2. seq=2 sent with accessTier='full' -> Option A allows recipient to forward!
      const g2 = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/message',
        headers: auth,
        payload: {
          actorUserId: SENDER_ID,
          actorLogin: 'sender_eng',
          conversationId: CONV_A,
          messageId: '55555555-5555-4555-8555-555555555502',
          messageSeq: 2,
          accessTier: 'full',
          members: [
            { userId: SENDER_ID, visibleFromSeq: 0 },
            { userId: RECIPIENT_ID, visibleFromSeq: 0 },
          ],
          attachments: [{ v: 1, resourceId: file2Id, revision: { mode: 'latest' } }],
        },
      });
      expect(g2.statusCode).toBe(201);
      const pinned2 = g2.json().pinnedAttachments[0];

      const fwdAllowed = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/message',
        headers: auth,
        payload: {
          actorUserId: RECIPIENT_ID,
          actorLogin: 'recipient_eng',
          conversationId: CONV_B,
          messageId: '55555555-5555-4555-8555-555555555598',
          messageSeq: 11,
          members: [{ userId: RECIPIENT_ID, visibleFromSeq: 0 }],
          attachments: [pinned2],
        },
      });
      expect(fwdAllowed.statusCode, fwdAllowed.body).toBe(201);

      // 3. Late joiner at visibleFromSeq=3 CANNOT see seq=1
      await app.inject({
        method: 'POST',
        url: '/api/v1/internal/principals/sync',
        headers: auth,
        payload: {
          memberships: [{ principalType: 'conversation', principalId: CONV_A, userId: LATE_ID, visibleFromSeq: 3, active: true }],
        },
      });
      const lateDenied = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${file1Id}/content?actorUserId=${LATE_ID}&actorLogin=late_eng&versionId=${pinned1.revision.versionId}`,
        headers: auth,
      });
      expect(lateDenied.statusCode).toBe(403);

      // 4. Decision #2: Recipient leaves at visibleUntilSeq=3 -> STILL accesses seq=1, CANNOT access seq=4
      await app.inject({
        method: 'POST',
        url: '/api/v1/internal/principals/sync',
        headers: auth,
        payload: {
          memberships: [
            { principalType: 'conversation', principalId: CONV_A, userId: RECIPIENT_ID, visibleFromSeq: 0, visibleUntilSeq: 3, active: false },
          ],
        },
      });
      const afterLeaveOld = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${file1Id}/content?actorUserId=${RECIPIENT_ID}&actorLogin=recipient_eng&versionId=${pinned1.revision.versionId}`,
        headers: auth,
      });
      expect(afterLeaveOld.statusCode).toBe(200);

      const g4 = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/message',
        headers: auth,
        payload: {
          actorUserId: SENDER_ID,
          actorLogin: 'sender_eng',
          conversationId: CONV_A,
          messageId: '55555555-5555-4555-8555-555555555504',
          messageSeq: 4,
          members: [
            { userId: SENDER_ID, visibleFromSeq: 0 },
            { userId: LATE_ID, visibleFromSeq: 3 },
          ],
          attachments: [{ v: 1, resourceId: file4Id, revision: { mode: 'latest' } }],
        },
      });
      expect(g4.statusCode).toBe(201);
      const pinned4 = g4.json().pinnedAttachments[0];

      const afterLeaveNew = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${file4Id}/content?actorUserId=${RECIPIENT_ID}&actorLogin=recipient_eng&versionId=${pinned4.revision.versionId}`,
        headers: auth,
      });
      expect(afterLeaveNew.statusCode).toBe(403);

      // 5. Rejoin at visibleFromSeq=5 preserves [0, 3] retained window while blocking gap seq=4
      await app.inject({
        method: 'POST',
        url: '/api/v1/internal/principals/sync',
        headers: auth,
        payload: {
          memberships: [{ principalType: 'conversation', principalId: CONV_A, userId: RECIPIENT_ID, visibleFromSeq: 5, active: true }],
        },
      });
      expect(
        (await app.inject({
          method: 'GET',
          url: `/api/v1/internal/files/${file1Id}/content?actorUserId=${RECIPIENT_ID}&actorLogin=recipient_eng&versionId=${pinned1.revision.versionId}`,
          headers: auth,
        })).statusCode
      ).toBe(200);
      expect(
        (await app.inject({
          method: 'GET',
          url: `/api/v1/internal/files/${file4Id}/content?actorUserId=${RECIPIENT_ID}&actorLogin=recipient_eng&versionId=${pinned4.revision.versionId}`,
          headers: auth,
        })).statusCode
      ).toBe(403);

      // 6. Recall revokes seq=1 grant immediately
      const revokeRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/revoke-by-source',
        headers: auth,
        payload: { actorUserId: SENDER_ID, sourceType: 'message', sourceId: '55555555-5555-4555-8555-555555555501' },
      });
      expect(revokeRes.statusCode).toBe(200);
      expect(
        (await app.inject({
          method: 'GET',
          url: `/api/v1/internal/files/${file1Id}/content?actorUserId=${RECIPIENT_ID}&actorLogin=recipient_eng&versionId=${pinned1.revision.versionId}`,
          headers: auth,
        })).statusCode
      ).toBe(403);
    } finally {
      await app.close();
    }
  });
});
