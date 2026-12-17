import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient, RedeemedTicketPayload } from './auth/platform-client.js';
import type { FileApiConfig } from './config/env.js';
import { runMigrations } from './scripts/migrate.js';
import { seedFilesData } from './scripts/seed.js';
import { MountedDirectoryAdapter } from './storage/adapter.js';
import { syncExternalMountToDb } from './storage/mount-index.js';
import { cleanupExpiredResumableUploads } from './storage/uploads.js';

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

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx]!.toFixed(2));
}

function deterministicChunk(seed: number, length: number): Buffer {
  const buf = Buffer.allocUnsafe(length);
  const pattern = Buffer.alloc(64);
  for (let i = 0; i < 64; i++) {
    pattern[i] = (seed * 31 + i * 17) & 0xff;
  }
  for (let offset = 0; offset < length; offset += 64) {
    pattern.copy(buf, offset, 0, Math.min(64, length - offset));
  }
  return buf;
}

describePg('@swhi/file-api M3/M4 real PostgreSQL 16 integration & benchmarks', () => {
  let pool: Pool;
  let tmpStorageDir: string;
  let managedStorageRoot: string;
  let externalNasRoot: string;
  let config: FileApiConfig;

  const ORIGIN = 'http://127.0.0.1:3083';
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
      audienceOrigin: ORIGIN,
      grantedCapabilities: ['window:title', 'session:summary'],
      businessSessionId,
      sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
  }

  async function loginViaHttp(
    baseUrl: string,
    user: { id: string; login: string; displayName: string; roles: string[] }
  ): Promise<{ cookie: string; csrfToken: string; businessSessionId: string }> {
    const ticket = `tk_${randomBytes(24).toString('hex')}`;
    const businessSessionId = randomUUID();
    registerTicket(ticket, user, businessSessionId);
    const res = await fetch(`${baseUrl}/api/v1/auth/redeem-ticket`, {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ ticket }),
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie');
    expect(setCookie).toBeTruthy();
    const cookie = setCookie!.split(';')[0]!;
    const body = (await res.json()) as { csrfToken: string };
    return { cookie, csrfToken: body.csrfToken, businessSessionId };
  }

  beforeAll(async () => {
    if (!PG_TEST_URL) {
      throw new Error('FILES_TEST_DATABASE_URL is required when REQUIRE_PG_TESTS=1 or CI=true.');
    }
    assertSafeTestDatabaseUrl(PG_TEST_URL);

    tmpStorageDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-files-m3-pg-'));
    managedStorageRoot = path.join(tmpStorageDir, 'SWHI-Managed');
    externalNasRoot = path.join(tmpStorageDir, 'Enterprise-Shared');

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
      port: 0,
      databaseUrl: PG_TEST_URL,
      platformApiInternalUrl: 'http://127.0.0.1:3001',
      serviceId: 'files.workspace',
      serviceSecret: 'f'.repeat(40),
      appId: 'files.workspace',
      audienceOrigin: ORIGIN,
      providerToken: 't'.repeat(40),
      sessionCookieName: 'swhi_files_session',
      trustedOrigins: [ORIGIN],
      managedStorageRoot,
      managedBackend: 'posix',
      externalNasRoot,
      maxUploadBytes: 5 * 1024 * 1024 * 1024,
    };
  }, 60_000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (tmpStorageDir) await fsp.rm(tmpStorageDir, { recursive: true, force: true });
  });

  it('FS-12 + FS-15/16: handles 0-byte, exact 1-part, 1-part+1B multipart uploads, resume, missing-part restartRequired, and cancel cleanup', async () => {
    const app = await buildApp({
      pool,
      config,
      platformClient,
      logger: false,
      enableBackgroundWorkers: false,
    });
    const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
    const alice = { id: randomUUID(), login: 'm3.alice', displayName: 'M3 Alice', roles: ['employee'] };

    try {
      const auth = await loginViaHttp(baseUrl, alice);
      const authHeaders = {
        origin: ORIGIN,
        cookie: auth.cookie,
        'x-csrf-token': auth.csrfToken,
      };

      // --- FS-12a: 0-byte file in multipart mode ---
      const initZeroRes = await fetch(`${baseUrl}/api/v1/uploads`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({
          locationId: 'space.personal',
          parentId: null,
          name: 'empty-zero.txt',
          mime: 'text/plain',
          sizeBytes: 0,
          mode: 'multipart',
        }),
      });
      expect(initZeroRes.status).toBe(201);
      const initZero = (await initZeroRes.json()) as {
        id: string;
        mode: string;
        partSize: number;
        maxConcurrency: number;
        resumable: boolean;
      };
      expect(initZero.mode).toBe('multipart');
      expect(initZero.partSize).toBe(8 * 1024 * 1024);
      expect(initZero.maxConcurrency).toBe(4);
      expect(initZero.resumable).toBe(true);

      const completeZeroRes = await fetch(`${baseUrl}/api/v1/uploads/${initZero.id}/complete`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'content-type': 'application/json',
          'idempotency-key': `idem-zero-${initZero.id}`,
        },
        body: JSON.stringify({ conflict: 'fail' }),
      });
      expect(completeZeroRes.status).toBe(200);
      const completeZero = (await completeZeroRes.json()) as { nodeId: string };

      const zeroNodeRes = await fetch(`${baseUrl}/api/v1/nodes/${completeZero.nodeId}`, {
        headers: { cookie: auth.cookie },
      });
      expect(zeroNodeRes.status).toBe(200);
      const zeroNode = ((await zeroNodeRes.json()) as { node: { sizeBytes: number; sha256: string } }).node;
      expect(zeroNode.sizeBytes).toBe(0);
      expect(zeroNode.sha256).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');

      // --- FS-12b: Exact 1 part (1 MiB) ---
      const onePartSize = 1024 * 1024;
      const onePartBytes = deterministicChunk(1, onePartSize);
      const onePartSha = createHash('sha256').update(onePartBytes).digest('hex');

      const initOneRes = await fetch(`${baseUrl}/api/v1/uploads`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({
          locationId: 'space.personal',
          parentId: null,
          name: 'exact-one-part.bin',
          mime: 'application/octet-stream',
          sizeBytes: onePartSize,
          mode: 'multipart',
          partSize: onePartSize,
        }),
      });
      expect(initOneRes.status).toBe(201);
      const initOne = (await initOneRes.json()) as { id: string };

      const putOneRes = await fetch(`${baseUrl}/api/v1/uploads/${initOne.id}/parts/0`, {
        method: 'PUT',
        headers: { ...authHeaders, 'content-type': 'application/octet-stream' },
        body: onePartBytes,
      });
      expect(putOneRes.status).toBe(200);
      const putOne = (await putOneRes.json()) as { partIndex: number; sizeBytes: number; sha256: string };
      expect(putOne.partIndex).toBe(0);
      expect(putOne.sizeBytes).toBe(onePartSize);
      expect(putOne.sha256).toBe(onePartSha);

      const completeOneRes = await fetch(`${baseUrl}/api/v1/uploads/${initOne.id}/complete`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ conflict: 'fail' }),
      });
      expect(completeOneRes.status).toBe(200);
      const { nodeId: oneNodeId } = (await completeOneRes.json()) as { nodeId: string };
      const oneDl = await fetch(`${baseUrl}/api/v1/files/${oneNodeId}/content`, {
        headers: { cookie: auth.cookie },
      });
      expect(oneDl.status).toBe(200);
      const oneDlBuf = Buffer.from(await oneDl.arrayBuffer());
      expect(createHash('sha256').update(oneDlBuf).digest('hex')).toBe(onePartSha);

      // --- FS-12c + FS-15: 1 part + 1 byte (1 MiB + 1 B = 2 parts), inspect resume, skip uploaded part 0, complete ---
      const plusOneSize = onePartSize + 1;
      const part0Bytes = deterministicChunk(2, onePartSize);
      const part1Bytes = Buffer.from([0x7f]);
      const expectedPlusOneSha = createHash('sha256').update(part0Bytes).update(part1Bytes).digest('hex');

      const initPlusRes = await fetch(`${baseUrl}/api/v1/uploads`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({
          locationId: 'space.personal',
          parentId: null,
          name: 'one-part-plus-one.bin',
          mime: 'application/octet-stream',
          sizeBytes: plusOneSize,
          mode: 'multipart',
          partSize: onePartSize,
        }),
      });
      expect(initPlusRes.status).toBe(201);
      const initPlus = (await initPlusRes.json()) as { id: string };

      // Upload only part 0 first
      const putPart0 = await fetch(`${baseUrl}/api/v1/uploads/${initPlus.id}/parts/0`, {
        method: 'PUT',
        headers: { ...authHeaders, 'content-type': 'application/octet-stream' },
        body: part0Bytes,
      });
      expect(putPart0.status).toBe(200);

      // Attempting complete before part 1 -> 409 CONFLICT
      const earlyComplete = await fetch(`${baseUrl}/api/v1/uploads/${initPlus.id}/complete`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ conflict: 'fail' }),
      });
      expect(earlyComplete.status).toBe(409);

      // Inspect GET /api/v1/uploads/:id -> resumable=true, restartRequired=false, uploadedParts has part 0
      const inspectRes = await fetch(`${baseUrl}/api/v1/uploads/${initPlus.id}`, {
        headers: { cookie: auth.cookie },
      });
      expect(inspectRes.status).toBe(200);
      const inspect = (await inspectRes.json()) as {
        resumable: boolean;
        restartRequired: boolean;
        acknowledgedBytes: number;
        uploadedParts: Array<{ partIndex: number; sizeBytes: number }>;
      };
      expect(inspect.resumable).toBe(true);
      expect(inspect.restartRequired).toBe(false);
      expect(inspect.acknowledgedBytes).toBe(onePartSize);
      expect(inspect.uploadedParts.map((p) => p.partIndex)).toEqual([0]);

      // Skip part 0 and upload only remaining part 1 (1 byte)
      const putPart1 = await fetch(`${baseUrl}/api/v1/uploads/${initPlus.id}/parts/1`, {
        method: 'PUT',
        headers: { ...authHeaders, 'content-type': 'application/octet-stream' },
        body: part1Bytes,
      });
      expect(putPart1.status).toBe(200);

      const completePlus = await fetch(`${baseUrl}/api/v1/uploads/${initPlus.id}/complete`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ conflict: 'fail' }),
      });
      expect(completePlus.status).toBe(200);
      const { nodeId: plusNodeId } = (await completePlus.json()) as { nodeId: string };
      const plusDl = await fetch(`${baseUrl}/api/v1/files/${plusNodeId}/content`, {
        headers: { cookie: auth.cookie },
      });
      const plusDlBuf = Buffer.from(await plusDl.arrayBuffer());
      expect(plusDlBuf.byteLength).toBe(plusOneSize);
      expect(createHash('sha256').update(plusDlBuf).digest('hex')).toBe(expectedPlusOneSha);

      // --- FS-15b: Lost part on disk returns restartRequired: true ---
      const initLostRes = await fetch(`${baseUrl}/api/v1/uploads`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({
          locationId: 'space.personal',
          parentId: null,
          name: 'lost-part-test.bin',
          mime: 'application/octet-stream',
          sizeBytes: onePartSize * 2,
          mode: 'multipart',
          partSize: onePartSize,
        }),
      });
      const { id: lostId } = (await initLostRes.json()) as { id: string };
      await fetch(`${baseUrl}/api/v1/uploads/${lostId}/parts/0`, {
        method: 'PUT',
        headers: { ...authHeaders, 'content-type': 'application/octet-stream' },
        body: part0Bytes,
      });
      // Simulate disk loss of temp multipart dir
      await fsp.rm(path.join(managedStorageRoot, 'tmp', 'multipart', lostId), { recursive: true, force: true });
      const inspectLostRes = await fetch(`${baseUrl}/api/v1/uploads/${lostId}`, {
        headers: { cookie: auth.cookie },
      });
      expect(inspectLostRes.status).toBe(200);
      const inspectLost = (await inspectLostRes.json()) as { resumable: boolean; restartRequired: boolean };
      expect(inspectLost.restartRequired).toBe(true);
      expect(inspectLost.resumable).toBe(false);

      // --- FS-16: Cancel upload (DELETE /api/v1/uploads/:id) purges disk parts + writes audit log ---
      const initCancelRes = await fetch(`${baseUrl}/api/v1/uploads`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({
          locationId: 'space.personal',
          parentId: null,
          name: 'cancel-me.bin',
          mime: 'application/octet-stream',
          sizeBytes: onePartSize * 2,
          mode: 'multipart',
          partSize: onePartSize,
        }),
      });
      const { id: cancelId } = (await initCancelRes.json()) as { id: string };
      await fetch(`${baseUrl}/api/v1/uploads/${cancelId}/parts/0`, {
        method: 'PUT',
        headers: { ...authHeaders, 'content-type': 'application/octet-stream' },
        body: part0Bytes,
      });
      const stagedDir = path.join(managedStorageRoot, 'tmp', 'multipart', cancelId);
      expect((await fsp.stat(stagedDir)).isDirectory()).toBe(true);

      const cancelRes = await fetch(`${baseUrl}/api/v1/uploads/${cancelId}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      expect(cancelRes.status).toBe(200);
      expect(await cancelRes.json()).toEqual({ ok: true, canceled: true });
      await expect(fsp.stat(stagedDir)).rejects.toThrow();

      const auditRows = await pool.query(
        "SELECT action FROM fs_audit_events WHERE target_id = $1 AND action = 'files.upload.cancel'",
        [cancelId]
      );
      expect(auditRows.rowCount).toBe(1);

      // Expired upload cleanup purges lostId cleanly
      await pool.query("UPDATE fs_resumable_uploads SET expires_at = now() - interval '1 minute' WHERE id = $1", [
        lostId,
      ]);
      const { ManagedPosixStorageAdapter } = await import('./storage/adapter.js');
      const cleaned = await cleanupExpiredResumableUploads(pool, new ManagedPosixStorageAdapter(managedStorageRoot));
      expect(cleaned).toBeGreaterThanOrEqual(1);
    } finally {
      app.server.closeAllConnections();
      await app.close();
    }
  }, 60_000);

  it('FS-18: delivers SSE node.changed notifications with strict cross-user personal isolation and closes on lock', async () => {
    const app = await buildApp({
      pool,
      config,
      platformClient,
      logger: false,
      enableBackgroundWorkers: false,
      eventRoutesOptions: { heartbeatIntervalMs: 10_000, sessionCheckIntervalMs: 150 },
    });
    const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
    const alice = { id: randomUUID(), login: 'sse.alice', displayName: 'SSE Alice', roles: ['employee'] };
    const bob = { id: randomUUID(), login: 'sse.bob', displayName: 'SSE Bob', roles: ['employee'] };

    await pool.query(
      `INSERT INTO fs_space_memberships (location_id, user_login, user_id, permission)
       VALUES ('space.department', $1, $2, 'write'), ('space.department', $3, $4, 'read')
       ON CONFLICT (location_id, user_login) DO UPDATE SET user_id = EXCLUDED.user_id, active = true`,
      [alice.login, alice.id, bob.login, bob.id]
    );

    const openSseCollector = async (cookie: string) => {
      const controller = new AbortController();
      const res = await fetch(`${baseUrl}/api/v1/events`, {
        headers: { cookie },
        signal: controller.signal,
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/event-stream');

      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      let streamEnded = false;
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const pump = (async () => {
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) {
              streamEnded = true;
              break;
            }
            buffer += decoder.decode(value, { stream: true });
            let idx: number;
            while ((idx = buffer.indexOf('\n\n')) >= 0) {
              const rawFrame = buffer.slice(0, idx);
              buffer = buffer.slice(idx + 2);
              let evName = 'message';
              let dataStr = '';
              for (const line of rawFrame.split('\n')) {
                if (line.startsWith('event:')) evName = line.slice(6).trim();
                if (line.startsWith('data:')) dataStr += line.slice(5).trim();
              }
              if (dataStr) {
                events.push({ event: evName, data: JSON.parse(dataStr) as Record<string, unknown> });
              }
            }
          }
        } catch {
          streamEnded = true;
        }
      })();

      return {
        events,
        isEnded: () => streamEnded,
        close: () => controller.abort(),
        done: pump,
      };
    };

    try {
      const authA = await loginViaHttp(baseUrl, alice);
      const authB = await loginViaHttp(baseUrl, bob);

      const sseA = await openSseCollector(authA.cookie);
      const sseB = await openSseCollector(authB.cookie);

      // Wait for initial keep-alive frames
      await new Promise((r) => setTimeout(r, 120));

      // 1. Alice creates a private folder in space.personal
      const createPersonal = await fetch(`${baseUrl}/api/v1/folders`, {
        method: 'POST',
        headers: {
          origin: ORIGIN,
          cookie: authA.cookie,
          'x-csrf-token': authA.csrfToken,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          locationId: 'space.personal',
          parentId: null,
          name: 'AlicePrivateSSE',
        }),
      });
      expect(createPersonal.status).toBe(201);
      const personalFolderId = ((await createPersonal.json()) as { node: { id: string } }).node.id;

      // 2. Alice creates a shared folder in space.department (where Bob has read access)
      const createDept = await fetch(`${baseUrl}/api/v1/folders`, {
        method: 'POST',
        headers: {
          origin: ORIGIN,
          cookie: authA.cookie,
          'x-csrf-token': authA.csrfToken,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          locationId: 'space.department',
          parentId: null,
          name: 'DeptSharedSSE',
        }),
      });
      expect(createDept.status).toBe(201);
      const deptFolderId = ((await createDept.json()) as { node: { id: string } }).node.id;

      await new Promise((r) => setTimeout(r, 200));

      const aliceNodeEvents = sseA.events.filter((e) => e.event === 'node.changed');
      const bobNodeEvents = sseB.events.filter((e) => e.event === 'node.changed');

      // Alice sees BOTH her personal folder and department folder
      expect(aliceNodeEvents.some((e) => e.data.nodeId === personalFolderId)).toBe(true);
      expect(aliceNodeEvents.some((e) => e.data.nodeId === deptFolderId)).toBe(true);

      // Bob sees department folder, and ZERO personal events from Alice!
      expect(bobNodeEvents.some((e) => e.data.nodeId === deptFolderId)).toBe(true);
      expect(bobNodeEvents.some((e) => e.data.nodeId === personalFolderId)).toBe(false);
      expect(bobNodeEvents.some((e) => e.data.locationId === 'space.personal')).toBe(false);

      // Lock Alice's session -> SSE stream must terminate promptly
      sessionStatuses.set(authA.businessSessionId, 'locked');
      await new Promise((r) => setTimeout(r, 400));
      expect(sseA.isEnded()).toBe(true);

      sseA.close();
      sseB.close();
      await Promise.allSettled([sseA.done, sseB.done]);
    } finally {
      app.server.closeAllConnections();
      await app.close();
    }
  }, 30_000);

  it('FS-21: benchmarks 10,000-item directory Keyset Cursor (p95 <= 1.5s) and verifies lossless full traversal & cursor binding', async () => {
    const app = await buildApp({
      pool,
      config,
      platformClient,
      logger: false,
      enableBackgroundWorkers: false,
    });
    const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
    const benchUser = { id: randomUUID(), login: 'bench.user', displayName: 'Bench User', roles: ['employee'] };
    const otherUser = { id: randomUUID(), login: 'other.user', displayName: 'Other User', roles: ['employee'] };

    await pool.query(
      `INSERT INTO fs_space_memberships (location_id, user_login, user_id, permission)
       VALUES ('space.project', $1, $2, 'admin'), ('space.project', $3, $4, 'read')
       ON CONFLICT (location_id, user_login) DO UPDATE SET user_id = EXCLUDED.user_id, active = true`,
      [benchUser.login, benchUser.id, otherUser.login, otherUser.id]
    );

    try {
      const auth = await loginViaHttp(baseUrl, benchUser);
      const otherAuth = await loginViaHttp(baseUrl, otherUser);

      // Create parent folder for 10,000 items
      const folderRes = await fetch(`${baseUrl}/api/v1/folders`, {
        method: 'POST',
        headers: {
          origin: ORIGIN,
          cookie: auth.cookie,
          'x-csrf-token': auth.csrfToken,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          locationId: 'space.project',
          parentId: null,
          name: 'FS21-10k-Benchmark',
        }),
      });
      expect(folderRes.status).toBe(201);
      const benchParentId = ((await folderRes.json()) as { node: { id: string } }).node.id;

      // Bulk-insert 10,000 items (100 folders + 9,900 files) directly into PostgreSQL with trigger bypassed via session_replication_role?
      // No: disable only fs_nodes_validate_hierarchy? Even simpler: insert in a single SQL statement!
      // Wait: trigger runs per row so 10,000 rows in SQL trigger might take ~2s — let's measure or batch cleanly.
      await pool.query(
        `INSERT INTO fs_nodes (
           id, location_id, parent_id, kind, name, virtual_path,
           mime_type, extension, size_bytes, owner_login, owner_user_id, status, updated_at
         )
         SELECT
           gen_random_uuid(),
           'space.project',
           $1::uuid,
           CASE WHEN g <= 100 THEN 'folder' ELSE 'file' END,
           CASE WHEN g <= 100
             THEN 'dir-' || lpad(g::text, 4, '0')
             ELSE 'doc-' || lpad(g::text, 5, '0') || '.pdf'
           END,
           '/FS21-10k-Benchmark/' || CASE WHEN g <= 100
             THEN 'dir-' || lpad(g::text, 4, '0')
             ELSE 'doc-' || lpad(g::text, 5, '0') || '.pdf'
           END,
           CASE WHEN g <= 100 THEN 'inode/directory' ELSE 'application/pdf' END,
           CASE WHEN g <= 100 THEN '' ELSE 'pdf' END,
           CASE WHEN g <= 100 THEN 0 ELSE (g * 137) END,
           $2,
           $3::uuid,
           'active',
           now() - ((10001 - g) * interval '1 millisecond')
         FROM generate_series(1, 10000) AS g`,
        [benchParentId, benchUser.login, benchUser.id]
      );
      await pool.query('ANALYZE fs_nodes');

      // Verify PostgreSQL uses Index Scan for keyset query
      const explainRes = await pool.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN SELECT n.id FROM fs_nodes n
         WHERE n.location_id = 'space.project' AND n.parent_id = $1 AND n.status IN ('active', 'missing')
         ORDER BY n.kind DESC, n.name ASC, n.id ASC LIMIT 101`,
        [benchParentId]
      );
      const planText = explainRes.rows.map((r) => r['QUERY PLAN']).join('\n');
      expect(planText).toMatch(/Index.*Scan/i);

      // Warm up 5 requests
      const firstPageUrl = `${baseUrl}/api/v1/nodes?locationId=space.project&parentId=${benchParentId}&limit=100`;
      for (let i = 0; i < 5; i++) {
        const res = await fetch(firstPageUrl, { headers: { cookie: auth.cookie } });
        expect(res.status).toBe(200);
      }

      // Measure 30 consecutive first-100-items requests
      const latencies: number[] = [];
      let firstCursor: string | null = null;
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const res = await fetch(firstPageUrl, { headers: { cookie: auth.cookie } });
        const elapsed = performance.now() - t0;
        expect(res.status).toBe(200);
        const body = (await res.json()) as { items: Array<{ id: string }>; total: number; nextCursor: string | null };
        expect(body.items).toHaveLength(100);
        expect(body.total).toBe(10_000);
        expect(body.nextCursor).toBeTruthy();
        firstCursor = body.nextCursor;
        latencies.push(elapsed);
      }
      latencies.sort((a, b) => a - b);
      const medianMs = percentile(latencies, 50);
      const p95Ms = percentile(latencies, 95);
      const maxMs = Number(latencies[latencies.length - 1]!.toFixed(2));
      console.info(
        `[FS-21 BENCHMARK] 10,000 items first-100 cursor (30 runs): median=${medianMs}ms, p95=${p95Ms}ms, max=${maxMs}ms`
      );
      expect(p95Ms).toBeLessThanOrEqual(1500);

      // Security checks: cross-user, cross-directory, wrong-sort, and tampered cursor -> 400 VALIDATION_ERROR
      const crossUserRes = await fetch(
        `${firstPageUrl}&cursor=${encodeURIComponent(firstCursor!)}`,
        { headers: { cookie: otherAuth.cookie } }
      );
      expect(crossUserRes.status).toBe(400);

      const crossDirRes = await fetch(
        `${baseUrl}/api/v1/nodes?locationId=space.project&limit=100&cursor=${encodeURIComponent(firstCursor!)}`,
        { headers: { cookie: auth.cookie } }
      );
      expect(crossDirRes.status).toBe(400);

      const wrongSortRes = await fetch(
        `${firstPageUrl}&sort=updated&cursor=${encodeURIComponent(firstCursor!)}`,
        { headers: { cookie: auth.cookie } }
      );
      expect(wrongSortRes.status).toBe(400);

      const tamperedRes = await fetch(
        `${firstPageUrl}&cursor=${encodeURIComponent(firstCursor! + 'tamper')}`,
        { headers: { cookie: auth.cookie } }
      );
      expect(tamperedRes.status).toBe(400);

      // Full lossless cursor traversal across all 10,000 items (limit=200 -> 50 pages)
      const seenIds = new Set<string>();
      let cursor: string | null = null;
      let pages = 0;
      for (;;) {
        const url =
          `${baseUrl}/api/v1/nodes?locationId=space.project&parentId=${benchParentId}&limit=200` +
          (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
        const res = await fetch(url, { headers: { cookie: auth.cookie } });
        expect(res.status).toBe(200);
        const page = (await res.json()) as { items: Array<{ id: string }>; nextCursor: string | null };
        for (const item of page.items) {
          expect(seenIds.has(item.id)).toBe(false);
          seenIds.add(item.id);
        }
        pages += 1;
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      expect(seenIds.size).toBe(10_000);
      expect(pages).toBe(50);
    } finally {
      app.server.closeAllConnections();
      await app.close();
    }
  }, 120_000);

  it('FS-22: verifies constant-memory streaming for 128 MiB parallel multipart upload & download with exact SHA-256', async () => {
    const app = await buildApp({
      pool,
      config,
      platformClient,
      logger: false,
      enableBackgroundWorkers: false,
    });
    const baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
    const streamUser = { id: randomUUID(), login: 'stream.user', displayName: 'Stream User', roles: ['employee'] };

    try {
      const auth = await loginViaHttp(baseUrl, streamUser);
      const authHeaders = {
        origin: ORIGIN,
        cookie: auth.cookie,
        'x-csrf-token': auth.csrfToken,
      };

      const PART_SIZE = 8 * 1024 * 1024; // 8 MiB
      const PART_COUNT = 16; // 128 MiB total
      const TOTAL_SIZE = PART_SIZE * PART_COUNT;

      // Compute expected full-file SHA-256 incrementally without holding 128 MiB in memory
      const expectedHash = createHash('sha256');
      for (let i = 0; i < PART_COUNT; i++) {
        expectedHash.update(deterministicChunk(i + 10, PART_SIZE));
      }
      const expectedSha256 = expectedHash.digest('hex');

      const memStart = process.memoryUsage();
      let peakRss = memStart.rss;
      let peakHeap = memStart.heapUsed;
      const sampleMem = () => {
        const m = process.memoryUsage();
        if (m.rss > peakRss) peakRss = m.rss;
        if (m.heapUsed > peakHeap) peakHeap = m.heapUsed;
      };

      const initRes = await fetch(`${baseUrl}/api/v1/uploads`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({
          locationId: 'space.personal',
          parentId: null,
          name: 'large-128mib-model.ifc',
          mime: 'application/octet-stream',
          sizeBytes: TOTAL_SIZE,
          mode: 'multipart',
          partSize: PART_SIZE,
        }),
      });
      expect(initRes.status).toBe(201);
      const { id: uploadId } = (await initRes.json()) as { id: string };

      // Upload 16 parts with concurrency=4 using streaming bodies (256 KiB chunks per stream)
      let nextPart = 0;
      const worker = async () => {
        while (nextPart < PART_COUNT) {
          const partIndex = nextPart++;
          const partBuf = deterministicChunk(partIndex + 10, PART_SIZE);
          const stream = Readable.from(
            (function* () {
              for (let off = 0; off < partBuf.byteLength; off += 256 * 1024) {
                yield partBuf.subarray(off, Math.min(off + 256 * 1024, partBuf.byteLength));
              }
            })()
          );
          const putRes = await fetch(`${baseUrl}/api/v1/uploads/${uploadId}/parts/${partIndex}`, {
            method: 'PUT',
            headers: {
              ...authHeaders,
              'content-type': 'application/octet-stream',
              'content-length': String(PART_SIZE),
            },
            body: Readable.toWeb(stream) as unknown as NonNullable<RequestInit['body']>,
            ...({ duplex: 'half' } as Record<string, unknown>),
          });
          expect(putRes.status).toBe(200);
          sampleMem();
        }
      };

      await Promise.all([worker(), worker(), worker(), worker()]);

      const completeRes = await fetch(`${baseUrl}/api/v1/uploads/${uploadId}/complete`, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ conflict: 'fail' }),
      });
      expect(completeRes.status).toBe(200);
      sampleMem();
      const { nodeId } = (await completeRes.json()) as { nodeId: string };

      // Verify DB metadata SHA-256 matches exact expected SHA-256
      const metaRes = await fetch(`${baseUrl}/api/v1/nodes/${nodeId}`, {
        headers: { cookie: auth.cookie },
      });
      const meta = ((await metaRes.json()) as { node: { sizeBytes: number; sha256: string } }).node;
      expect(meta.sizeBytes).toBe(TOTAL_SIZE);
      expect(meta.sha256).toBe(expectedSha256);

      // Stream-download entire 128 MiB file and verify SHA-256 incrementally without buffering
      const dlRes = await fetch(`${baseUrl}/api/v1/files/${nodeId}/content`, {
        headers: { cookie: auth.cookie },
      });
      expect(dlRes.status).toBe(200);
      const dlHash = createHash('sha256');
      let dlBytes = 0;
      const reader = dlRes.body!.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        dlBytes += value.byteLength;
        dlHash.update(value);
        if (dlBytes % (16 * 1024 * 1024) === 0) sampleMem();
      }
      sampleMem();
      expect(dlBytes).toBe(TOTAL_SIZE);
      expect(dlHash.digest('hex')).toBe(expectedSha256);

      const memEnd = process.memoryUsage();
      const toMiB = (b: number) => Number((b / (1024 * 1024)).toFixed(2));
      console.info(
        `[FS-22 MEMORY] 128 MiB (${PART_COUNT}x8 MiB, concurrency=4): ` +
          `startRss=${toMiB(memStart.rss)}MiB peakRss=${toMiB(peakRss)}MiB endRss=${toMiB(memEnd.rss)}MiB deltaPeakRss=${toMiB(peakRss - memStart.rss)}MiB | ` +
          `startHeap=${toMiB(memStart.heapUsed)}MiB peakHeap=${toMiB(peakHeap)}MiB endHeap=${toMiB(memEnd.heapUsed)}MiB deltaPeakHeap=${toMiB(peakHeap - memStart.heapUsed)}MiB`
      );
      // Peak heap delta stays well below the 128 MiB file size (no full-file RAM buffering)
      expect(peakHeap - memStart.heapUsed).toBeLessThan(96 * 1024 * 1024);
    } finally {
      app.server.closeAllConnections();
      await app.close();
    }
  }, 120_000);

  it('FS-31 PG sync: marks renamed/deleted external mount files as missing and updates overwritten files cleanly', async () => {
    const adapter = new MountedDirectoryAdapter(externalNasRoot, false);
    const nasFile = path.join(externalNasRoot, 'fs31-spec.dwg');
    await fsp.writeFile(nasFile, 'dwg-content-v1');

    const sync1 = await syncExternalMountToDb(pool, 'loc.nas.enterprise', adapter);
    expect(sync1.complete).toBe(true);
    const row1 = await pool.query<{ id: string; size_bytes: string; status: string }>(
      "SELECT id, size_bytes, status FROM fs_nodes WHERE location_id = 'loc.nas.enterprise' AND name = 'fs31-spec.dwg'"
    );
    expect(row1.rows[0]?.status).toBe('active');
    const origId = row1.rows[0]!.id;

    // External overwrite in-place
    await fsp.writeFile(nasFile, 'dwg-content-v2-updated-length');
    await syncExternalMountToDb(pool, 'loc.nas.enterprise', adapter);
    const row2 = await pool.query<{ id: string; size_bytes: string; status: string }>(
      'SELECT id, size_bytes, status FROM fs_nodes WHERE id = $1',
      [origId]
    );
    expect(row2.rows[0]?.status).toBe('active');
    expect(Number(row2.rows[0]?.size_bytes)).toBe(Buffer.byteLength('dwg-content-v2-updated-length'));

    // External rename -> old node marked missing, new node indexed active
    const renamedFile = path.join(externalNasRoot, 'fs31-spec-renamed.dwg');
    await fsp.rename(nasFile, renamedFile);
    const sync3 = await syncExternalMountToDb(pool, 'loc.nas.enterprise', adapter);
    expect(sync3.missing).toBeGreaterThanOrEqual(1);
    const oldAfterRename = await pool.query<{ status: string }>('SELECT status FROM fs_nodes WHERE id = $1', [origId]);
    expect(oldAfterRename.rows[0]?.status).toBe('missing');
    const newAfterRename = await pool.query<{ id: string; status: string }>(
      "SELECT id, status FROM fs_nodes WHERE location_id = 'loc.nas.enterprise' AND name = 'fs31-spec-renamed.dwg' AND status = 'active'"
    );
    expect(newAfterRename.rowCount).toBe(1);

    // External delete -> renamed node marked missing
    await fsp.unlink(renamedFile);
    await syncExternalMountToDb(pool, 'loc.nas.enterprise', adapter);
    const afterDelete = await pool.query<{ status: string }>('SELECT status FROM fs_nodes WHERE id = $1', [
      newAfterRename.rows[0]!.id,
    ]);
    expect(afterDelete.rows[0]?.status).toBe('missing');
  }, 30_000);
});
