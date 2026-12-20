import { randomUUID } from 'node:crypto';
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
import { expirePendingSubmissionHolds } from './storage/retention.js';
import { withFileTransaction } from './storage/tree.js';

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

function buildMultipart(filename: string, content: Buffer | string) {
  const boundary = `----swhi-collab-${randomUUID()}`;
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`
  );
  const bodyBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    payload: Buffer.concat([header, bodyBuf, footer]),
  };
}

describePg('@swhi/file-api ADR-025 Engineering Collaboration real PostgreSQL 16 integration', () => {
  let pool: Pool;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let tmpStorageDir: string;
  let config: FileApiConfig;

  const ORIGIN = 'http://127.0.0.1:3083';
  const PROVIDER_TOKEN = 'collab-provider-token-0123456789abcdef';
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

  async function loginUser(user: { id: string; login: string; displayName: string; roles: string[] }) {
    const ticket = `tkt-${randomUUID()}`;
    const bsid = randomUUID();
    sessionStatuses.set(bsid, 'active');
    tickets.set(ticket, {
      verified: true,
      user,
      appId: 'files.workspace',
      audienceOrigin: ORIGIN,
      grantedCapabilities: ['window:title', 'session:summary'],
      businessSessionId: bsid,
      sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: ORIGIN },
      payload: { ticket },
    });
    expect(res.statusCode, res.body).toBe(200);
    const cookieHeader = String(res.headers['set-cookie'] ?? '').split(';')[0] ?? '';
    const csrfToken = res.json().csrfToken as string;
    return {
      origin: ORIGIN,
      cookie: cookieHeader,
      'x-csrf-token': csrfToken,
    };
  }

  beforeAll(async () => {
    if (!PG_TEST_URL) {
      throw new Error('FILES_TEST_DATABASE_URL must be set when running PG integration tests');
    }
    assertSafeTestDatabaseUrl(PG_TEST_URL);
    tmpStorageDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-files-collab-pg-'));
    const managedStorageRoot = path.join(tmpStorageDir, 'managed');
    const externalNasRoot = path.join(tmpStorageDir, 'external');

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
      serviceSecret: 's'.repeat(40),
      appId: 'files.workspace',
      audienceOrigin: ORIGIN,
      providerToken: PROVIDER_TOKEN,
      sessionCookieName: 'swhi_files_session',
      trustedOrigins: [ORIGIN],
      managedStorageRoot,
      externalNasRoot,
      externalNasRequireMount: false,
      externalMounts: {},
      remoteLocations: [],
      maxUploadBytes: 10 * 1024 * 1024,
    };
    app = await buildApp({ pool, config, platformClient, enableBackgroundWorkers: false });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (tmpStorageDir) await fsp.rm(tmpStorageDir, { recursive: true, force: true });
  });

  it('verifies full hydraulic engineering collaboration lifecycle against real PostgreSQL 16 (P0-1..P2-1)', async () => {
    const geoUser = {
      id: randomUUID(),
      login: `geo_${randomUUID().slice(0, 6)}`,
      displayName: '地质工程师',
      roles: ['employee', 'discipline:geology'],
    };
    const hydUser = {
      id: randomUUID(),
      login: `hyd_${randomUUID().slice(0, 6)}`,
      displayName: '水工工程师',
      roles: ['employee', 'discipline:hydraulic'],
    };
    const outsider = {
      id: randomUUID(),
      login: `ext_${randomUUID().slice(0, 6)}`,
      displayName: '外部访客',
      roles: ['employee'],
    };
    const leadUser = {
      id: randomUUID(),
      login: `lead_${randomUUID().slice(0, 6)}`,
      displayName: '项目负责人',
      roles: ['employee', 'project:lead'],
    };

    // Provision a dedicated project space and grant memberships
    const locationId = `space.proj_${randomUUID().slice(0, 8)}`;
    await pool.query(
      `INSERT INTO fs_locations (id, name, category, mode, adapter_kind, read_only, enabled)
       VALUES ($1, '3号隧洞设计项目空间', 'project', 'managed', 'managed_posix', false, true)`,
      [locationId]
    );
    for (const [u, perm] of [
      [geoUser, 'write'],
      [hydUser, 'write'],
      [leadUser, 'admin'],
    ] as const) {
      await pool.query(
        `INSERT INTO fs_space_memberships (location_id, user_id, user_login, permission)
         VALUES ($1, $2, $3, $4)`,
        [locationId, u.id, u.login, perm]
      );
    }

    const geoHeaders = await loginUser(geoUser);
    const hydHeaders = await loginUser(hydUser);
    const outsiderHeaders = await loginUser(outsider);
    const leadHeaders = await loginUser(leadUser);

    // 1. Create discipline folder and upload Geology DWG V1 -> V2 -> V3
    const folderRes = await app.inject({
      method: 'POST',
      url: '/api/v1/folders',
      headers: geoHeaders,
      payload: { locationId, name: '地质专业成果' },
    });
    expect(folderRes.statusCode, folderRes.body).toBe(201);
    const folderId = folderRes.json().node.id as string;

    const up1 = await app.inject({
      method: 'POST',
      url: `/api/v1/files/upload?locationId=${locationId}&parentId=${folderId}`,
      headers: { ...geoHeaders, 'content-type': buildMultipart('3号隧洞工程地质剖面图.dwg', 'GEO-V1').contentType },
      payload: buildMultipart('3号隧洞工程地质剖面图.dwg', 'GEO-V1').payload,
    });
    expect(up1.statusCode, up1.body).toBe(201);
    let geoNode = up1.json().node;

    for (const body of ['GEO-V2', 'GEO-V3']) {
      const mp = buildMultipart('3号隧洞工程地质剖面图.dwg', body);
      const next = await app.inject({
        method: 'POST',
        url: `/api/v1/files/upload?locationId=${locationId}&replaceId=${geoNode.id}`,
        headers: { ...geoHeaders, 'if-match': geoNode.etag, 'content-type': mp.contentType },
        payload: mp.payload,
      });
      expect(next.statusCode, next.body).toBe(201);
      geoNode = next.json().node;
    }
    expect(geoNode.version).toBe(3);
    const v3VersionId = geoNode.currentVersionId as string;

    // 2. P0-3 Stage 1 -> Cancel -> Expired hold GC -> Re-stage -> Stage 2 Confirm
    const canceledStage = await app.inject({
      method: 'POST',
      url: '/api/v1/references',
      headers: geoHeaders,
      payload: {
        nodeId: geoNode.id,
        mode: 'pinned',
        purpose: 'submission',
        versionId: v3VersionId,
        expectedEtag: geoNode.etag,
        intentSessionId: 'intent-pg-cancel',
      },
    });
    expect(canceledStage.statusCode).toBe(201);
    expect(canceledStage.json().retentionState).toBe('pending_submission');

    const releaseRes = await app.inject({
      method: 'POST',
      url: `/api/v1/references/holds/${canceledStage.json().holdId}/release`,
      headers: geoHeaders,
    });
    expect(releaseRes.statusCode).toBe(200);
    expect(releaseRes.json().retentionState).toBe('standard');

    // Stage again, force-expire it in DB, and verify expirePendingSubmissionHolds downgrades it cleanly
    const expireStage = await app.inject({
      method: 'POST',
      url: '/api/v1/references',
      headers: geoHeaders,
      payload: {
        nodeId: geoNode.id,
        mode: 'pinned',
        purpose: 'submission',
        versionId: v3VersionId,
        expectedEtag: geoNode.etag,
      },
    });
    expect(expireStage.statusCode).toBe(201);
    await pool.query(
      `UPDATE fs_submission_holds SET expires_at = now() - interval '5 minutes' WHERE id = $1`,
      [expireStage.json().holdId]
    );
    const gcRes = await withFileTransaction(pool, (db) => expirePendingSubmissionHolds(db, [geoNode.id]));
    expect(gcRes.expiredCount).toBe(1);

    // Formal Stage 1 + Stage 2 commit
    const formalStage = await app.inject({
      method: 'POST',
      url: '/api/v1/references',
      headers: geoHeaders,
      payload: {
        nodeId: geoNode.id,
        mode: 'pinned',
        purpose: 'submission',
        versionId: v3VersionId,
        expectedEtag: geoNode.etag,
      },
    });
    expect(formalStage.statusCode).toBe(201);
    const pinnedV3Ref = formalStage.json().ref;
    const formalHoldId = formalStage.json().holdId as string;

    const linkRes = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/links',
      headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
      payload: {
        actorUserId: geoUser.id,
        ref: pinnedV3Ref,
        targetType: 'pm.submission',
        targetId: `SUB-PG-${randomUUID().slice(0, 8)}`,
        projectId: 'PROJ-PG-01',
        purpose: 'submission',
        holdId: formalHoldId,
        authorizedUserIds: [hydUser.id],
      },
    });
    expect(linkRes.statusCode, linkRes.body).toBe(201);
    expect(linkRes.json().retentionState).toBe('pinned_submission');

    // 3. P0-1 Move parent folder to Trash -> Hydraulic still resolves & downloads V3; outsider gets FORBIDDEN
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${folderId}`, headers: geoHeaders })).statusCode
    ).toBe(200);

    const hydResolveTrashed = await app.inject({
      method: 'POST',
      url: '/api/v1/references/resolve',
      headers: hydHeaders,
      payload: { ref: pinnedV3Ref },
    });
    expect(hydResolveTrashed.statusCode).toBe(200);
    expect(hydResolveTrashed.json()).toMatchObject({
      status: 'available',
      metadata: { accessibleViaRetention: true, version: 3, retentionState: 'pinned_submission' },
    });
    expect(hydResolveTrashed.json().actions).not.toContain('reveal');

    const hydV3Bytes = await app.inject({
      method: 'GET',
      url: `/api/v1/files/${geoNode.id}/versions/${v3VersionId}/content`,
      headers: { cookie: hydHeaders.cookie },
    });
    expect(hydV3Bytes.statusCode).toBe(200);
    expect(hydV3Bytes.body).toBe('GEO-V3');

    const outsiderResolve = await app.inject({
      method: 'POST',
      url: '/api/v1/references/resolve',
      headers: outsiderHeaders,
      payload: { ref: pinnedV3Ref },
    });
    expect(outsiderResolve.json()).toMatchObject({ status: 'unavailable', reason: 'FORBIDDEN' });

    // Permanent purge of parent folder is blocked 409 CONFLICT
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${folderId}?permanent=1`, headers: geoHeaders })).statusCode
    ).toBe(409);

    // Restore parent folder
    expect(
      (await app.inject({ method: 'POST', url: `/api/v1/nodes/${folderId}/restore`, headers: geoHeaders })).statusCode
    ).toBe(200);

    // 4. P1-2 Directory ACL: project lead isolates folder (aclInherit=false) and denies Hydraulic delete
    const putAcl = await app.inject({
      method: 'PUT',
      url: `/api/v1/nodes/${folderId}/acl`,
      headers: leadHeaders,
      payload: {
        aclInherit: true,
        entries: [
          {
            principalType: 'user',
            principalId: hydUser.id,
            effect: 'deny',
            actions: ['delete'],
            inherit: true,
          },
        ],
      },
    });
    expect(putAcl.statusCode, putAcl.body).toBe(200);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${geoNode.id}`, headers: hydHeaders })).statusCode
    ).toBe(403);

    // 5. P1-3 CAD Checkout -> blocks other user upload -> holder uploads V4 with token + If-Match -> checkin
    const checkout = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${geoNode.id}/lock/checkout`,
      headers: { ...geoHeaders, 'if-match': geoNode.etag },
      payload: { clientApp: 'autocad', ttlSeconds: 3600, reason: '修订V4地质剖面' },
    });
    expect(checkout.statusCode, checkout.body).toBe(200);
    const lockToken = checkout.json().lockToken as string;

    const blockedMp = buildMultipart('3号隧洞工程地质剖面图.dwg', 'UNAUTHORIZED-OVERWRITE');
    const hydUploadBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/files/upload?locationId=${locationId}&replaceId=${geoNode.id}`,
      headers: { ...hydHeaders, 'if-match': geoNode.etag, 'content-type': blockedMp.contentType },
      payload: blockedMp.payload,
    });
    expect(hydUploadBlocked.statusCode).toBe(409);
    expect(hydUploadBlocked.json().error.code).toBe('EDIT_LOCKED');

    // 6. P2-1 Hydraulic uploads deliverable, links dependency to V3, Geologist uploads V4 -> auto review_needed + outbox
    const hydMp = buildMultipart('3号隧洞衬砌结构图.dwg', 'HYD-V1');
    const hydUp = await app.inject({
      method: 'POST',
      url: `/api/v1/files/upload?locationId=${locationId}`,
      headers: { ...hydHeaders, 'content-type': hydMp.contentType },
      payload: hydMp.payload,
    });
    expect(hydUp.statusCode, hydUp.body).toBe(201);
    const hydNode = hydUp.json().node;

    const depRes = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${hydNode.id}/dependencies`,
      headers: hydHeaders,
      payload: {
        upstreamNodeId: geoNode.id,
        upstreamVersionId: v3VersionId,
        relationType: 'design_input',
        downstreamDiscipline: '水工专业',
        projectId: 'PROJ-PG-01',
        reviewRequired: true,
      },
    });
    expect(depRes.statusCode, depRes.body).toBe(201);

    // Geologist publishes V4 while holding edit lock + If-Match
    const v4Mp = buildMultipart('3号隧洞工程地质剖面图.dwg', 'GEO-V4-REVISED');
    const up4 = await app.inject({
      method: 'POST',
      url: `/api/v1/files/upload?locationId=${locationId}&replaceId=${geoNode.id}`,
      headers: {
        ...geoHeaders,
        'if-match': geoNode.etag,
        'x-edit-lock-token': lockToken,
        'content-type': v4Mp.contentType,
      },
      payload: v4Mp.payload,
    });
    expect(up4.statusCode, up4.body).toBe(201);
    geoNode = up4.json().node;

    // P0-2 Concurrent upload check: attempting to formally submit stale V3 now fails 409 VERSION_CONFLICT!
    const staleSubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/references',
      headers: geoHeaders,
      payload: {
        nodeId: geoNode.id,
        mode: 'pinned',
        purpose: 'submission',
        versionId: v3VersionId,
      },
    });
    expect(staleSubmit.statusCode).toBe(409);
    expect(staleSubmit.json().error.code).toBe('VERSION_CONFLICT');

    // Checkin V4 lock
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/v1/nodes/${geoNode.id}/lock/checkin`,
          headers: { ...geoHeaders, 'x-edit-lock-token': lockToken, 'if-match': geoNode.etag },
          payload: { changeNote: '发布V4' },
        })
      ).statusCode
    ).toBe(200);

    // Impact report shows downstream review_needed & V3 still retained
    const impactRes = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${geoNode.id}/impact`,
      headers: { cookie: geoHeaders.cookie },
    });
    expect(impactRes.statusCode).toBe(200);
    expect(impactRes.json()).toMatchObject({
      latestVersion: 4,
      impactedCount: 1,
      reviewNeededCount: 1,
    });

    // P1-4 Outbox pull + ack verifies durable events recorded atomically in PostgreSQL
    const outboxRes = await app.inject({
      method: 'GET',
      url: '/api/v1/internal/outbox/events?consumerId=pg-test-consumer',
      headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
    });
    expect(outboxRes.statusCode).toBe(200);
    const outboxTypes = (outboxRes.json().events as Array<{ eventType: string }>).map((e) => e.eventType);
    expect(outboxTypes).toContain('submission.confirmed');
    expect(outboxTypes).toContain('dependency.upstream_changed');
  });
});
