import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { authorize, explainResourceAccess } from './auth/authorize.js';
import type { MatchedGrantSummary } from './auth/authorize-query.js';
import { evaluateMandatoryConstraints } from './auth/constraints.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { grantSubjectMatchesActor } from './auth/principals.js';
import type { FileActor, FileQueries } from './auth/scope.js';
import { fileCsrfToken, sha256Hex, type AuthenticatedFileSession } from './auth/session.js';
import type { FileApiConfig } from './config/env.js';
import { publishManagedUpload } from './storage/publish-upload.js';
import type { FileRouteAdapters } from './storage/registry.js';
import {
  watermarkDxfBuffer,
  watermarkPdfBuffer,
  watermarkPlainTextBuffer,
  watermarkPngBuffer,
} from './storage/watermark.js';

const ORIGIN = 'http://127.0.0.1:5177';
const SESSION_COOKIE = 'swhi_files_session';
const PROVIDER_TOKEN = 'file-provider-secret-token-for-rebac-tests-123456';

const CONFIG: FileApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3003,
  databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
  platformApiInternalUrl: 'http://127.0.0.1:3001',
  serviceId: 'system.files',
  serviceSecret: 'file-service-secret-1234567890',
  providerToken: PROVIDER_TOKEN,
  appId: 'system.files',
  audienceOrigin: ORIGIN,
  sessionCookieName: SESSION_COOKIE,
  trustedOrigins: [ORIGIN],
  managedStorageRoot: '/tmp/swhi-rebac-test-managed',
  externalNasRoot: '/tmp/swhi-rebac-test-nas',
  maxUploadBytes: 10 * 1024 * 1024,
  managedBackend: 'posix',
};

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const HYD_ID = '22222222-2222-4222-8222-222222222222';
const GEO_ID = '33333333-3333-4333-8333-333333333333';
const DEPT_LEAD_ID = '44444444-4444-4444-8444-444444444444';
const PARENT_DEPT_MEMBER_ID = '55555555-5555-4555-8555-555555555555';
const EXTERNAL_USER_ID = '66666666-6666-4666-8666-666666666666';

const PROJ_ROOT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const HYD_DIR_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const FILE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const V3_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';
const V5_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc5';

function makeMinimalValidPdf(label = 'SWHI-HYDRAULIC-DESIGN-V3'): Buffer {
  const streamContent = `BT /F1 12 Tf 72 720 Td (${label}) Tj ET`;
  const obj1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const obj2 = '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n';
  const obj3 =
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n';
  const obj4 = `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent)} >>\nstream\n${streamContent}\nendstream\nendobj\n`;
  const header = '%PDF-1.4\n';
  const off1 = Buffer.byteLength(header);
  const off2 = off1 + Buffer.byteLength(obj1);
  const off3 = off2 + Buffer.byteLength(obj2);
  const off4 = off3 + Buffer.byteLength(obj3);
  const xrefOffset = off4 + Buffer.byteLength(obj4);
  const pad = (n: number) => String(n).padStart(10, '0');
  const xref = [
    'xref',
    '0 5',
    '0000000000 65535 f ',
    `${pad(off1)} 00000 n `,
    `${pad(off2)} 00000 n `,
    `${pad(off3)} 00000 n `,
    `${pad(off4)} 00000 n `,
    `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  ].join('\n');
  return Buffer.from(header + obj1 + obj2 + obj3 + obj4 + xref, 'latin1');
}

function makeSolidRgbaPng(width: number, height: number): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height, 255);
  for (let y = 0; y < height; y++) raw[y * stride] = 0; // filter None
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeBaseNode(overrides: Record<string, unknown> = {}) {
  return {
    id: FILE_ID,
    location_id: 'space.project',
    parent_id: HYD_DIR_ID,
    kind: 'file',
    name: '大坝渗流计算书.pdf',
    virtual_path: '/引大济岷/02-专业设计/水工/大坝渗流计算书.pdf',
    storage_key: 'blobs/dam-v5.pdf',
    external_fingerprint: null,
    external_identity: null,
    mime_type: 'application/pdf',
    extension: 'pdf',
    size_bytes: '512',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    etag: '"v5-etag"',
    version: 5,
    current_version_id: V5_ID,
    owner_login: 'owner_lead',
    owner_user_id: OWNER_ID,
    status: 'active',
    acl_inherit: true,
    sensitivity_level: 'internal',
    no_external_share: false,
    max_access_tier: 'full',
    created_at: new Date('2026-12-20T00:00:00.000Z'),
    updated_at: new Date('2026-12-20T00:00:00.000Z'),
    purge_started_at: null,
    location_category: 'project',
    location_read_only: false,
    location_adapter_kind: 'managed_posix',
    hidden_by_parent: false,
    membership: null,
    owning_project_id: 'proj-ydjm',
    owning_project_status: 'active',
    owning_dept_id: null,
    dept_lead_subtree_read: false,
    db_actor_clearance: 'controlled',
    db_actor_display_name: '测试工程师',
    db_actor_employee_no: 'SW-0108',
    acl_chain: [
      { id: PROJ_ROOT_ID, depth: 2, aclInherit: false },
      { id: HYD_DIR_ID, depth: 1, aclInherit: true },
      { id: FILE_ID, depth: 0, aclInherit: true },
    ],
    acl_rules: [],
    matched_grants: [],
    ...overrides,
  };
}

function makeQueryMock(
  nodeProvider: (actor: { id: string; login: string; roles: string[] }) => Record<string, unknown> | undefined,
  versionsById: Record<string, Record<string, unknown>> = {}
): FileQueries {
  return {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('WITH RECURSIVE anc AS')) {
        const row = nodeProvider({
          id: String(params[1] ?? ''),
          login: String(params[2] ?? ''),
          roles: (params[3] as string[]) ?? [],
        });
        return { rows: row ? [row] : [], rowCount: row ? 1 : 0 } as unknown as QueryResult<QueryResultRow>;
      }
      if (sql.includes('FROM fs_file_versions') && sql.includes('WHERE node_id = $1 AND id = $2')) {
        const ver = versionsById[String(params[1])];
        return { rows: ver ? [ver] : [], rowCount: ver ? 1 : 0 } as unknown as QueryResult<QueryResultRow>;
      }
      return { rows: [], rowCount: 0 } as unknown as QueryResult<QueryResultRow>;
    }),
  } as unknown as FileQueries;
}

describe('ADR-031 ReBAC principals, unified fs_grants, MAC constraints & watermarking', () => {
  it('enforces Decision #3 cross-discipline read-only visibility + own-discipline write via project_role ACLs', async () => {
    const hydActor: FileActor = { id: HYD_ID, login: 'hyd_eng', displayName: '水工设计师', roles: ['employee'] };
    const geoActor: FileActor = { id: GEO_ID, login: 'geo_eng', displayName: '地质设计师', roles: ['employee'] };

    const db = makeQueryMock((actor) => {
      const rules = [
        // Project root grants #member read-only across the project
        {
          nodeId: PROJ_ROOT_ID,
          principalType: 'project_role',
          principalId: 'proj-ydjm#member',
          effect: 'allow',
          actions: ['browse', 'preview', 'download'],
          inherit: true,
        },
        ...(actor.id === HYD_ID
          ? [
              {
                nodeId: HYD_DIR_ID,
                principalType: 'project_role',
                principalId: 'proj-ydjm#discipline:水工',
                effect: 'allow',
                actions: ['browse', 'preview', 'download', 'create', 'write', 'delete', 'lock', 'share'],
                inherit: true,
              },
            ]
          : []),
      ];
      return makeBaseNode({ acl_rules: rules });
    });

    // Geological engineer (#member, not #discipline:水工) CAN read/download in-progress Hydraulic files, CANNOT write
    const geoRead = await authorize(db, geoActor, 'read', { resourceId: FILE_ID });
    expect(geoRead.allowed).toBe(true);
    expect(geoRead.effectiveActions.has('download')).toBe(true);
    const geoWrite = await authorize(db, geoActor, 'write', { resourceId: FILE_ID });
    expect(geoWrite.allowed).toBe(false);
    expect(geoWrite.deniedBy?.constraint).toBe('no_grant_or_acl');

    // Hydraulic engineer (#discipline:水工) CAN read AND write
    const hydWrite = await authorize(db, hydActor, 'write', { resourceId: FILE_ID });
    expect(hydWrite.allowed).toBe(true);
    expect(hydWrite.via.some((v) => v.path === 'container')).toBe(true);
  });

  it('enforces Decision #4 ancestor dept_lead downward read-only inheritance while denying ordinary parent dept members', async () => {
    const parentLead: FileActor = { id: DEPT_LEAD_ID, login: 'chief_eng', displayName: '院总工室负责人', roles: ['employee'] };
    const parentMember: FileActor = { id: PARENT_DEPT_MEMBER_ID, login: 'parent_staff', displayName: '上级普通员工', roles: ['employee'] };

    const db = makeQueryMock((actor) =>
      makeBaseNode({
        location_id: 'space.dept.hyd_sub1',
        location_category: 'department',
        owning_project_id: null,
        owning_dept_id: 'dept-hyd-sub1',
        dept_lead_subtree_read: actor.id === DEPT_LEAD_ID,
        acl_chain: [{ id: FILE_ID, depth: 0, aclInherit: false }],
        acl_rules: [],
      })
    );

    // Ancestor dept_lead gets read/preview/download, but NOT write
    const leadRead = await authorize(db, parentLead, 'download', { resourceId: FILE_ID });
    expect(leadRead.allowed).toBe(true);
    const leadWrite = await authorize(db, parentLead, 'write', { resourceId: FILE_ID });
    expect(leadWrite.allowed).toBe(false);

    // Ordinary member of parent department gets zero downward inheritance
    const memberRead = await authorize(db, parentMember, 'read', { resourceId: FILE_ID });
    expect(memberRead.allowed).toBe(false);
  });

  it('enforces Decision #1 & #2: pinned version grant V3 vs V5 isolation, granter losing access persistence, and MAC live overrides', async () => {
    const recipient: FileActor = {
      id: EXTERNAL_USER_ID,
      login: 'functional_hr',
      displayName: '职能部门同事',
      roles: ['employee'],
      clearanceLevel: 'internal',
    };

    const pinnedV3Grant: MatchedGrantSummary = {
      id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      versionId: V3_ID,
      subjectType: 'conversation',
      subjectId: 'conv-func-01',
      actions: ['preview', 'download'],
      accessTier: 'download_watermarked',
      watermark: true,
      sourceType: 'message',
      sourceId: 'msg-seq-5',
      sourceSeq: 5,
      projectId: null,
      grantedByLogin: 'former_member', // Granter already lost project access — grant remains valid!
    };

    let sensitivityLevel: 'internal' | 'controlled' = 'internal';
    let noExternalShare = false;

    const versions = {
      [V3_ID]: {
        id: V3_ID,
        version: 3,
        storage_key: 'blobs/dam-v3.pdf',
        size_bytes: '256',
        sha256: null,
        etag: '"v3-etag"',
        mime_type: 'application/pdf',
        retention_state: 'standard',
        created_at: new Date('2026-12-19T00:00:00.000Z'),
      },
      [V5_ID]: {
        id: V5_ID,
        version: 5,
        storage_key: 'blobs/dam-v5.pdf',
        size_bytes: '512',
        sha256: null,
        etag: '"v5-etag"',
        mime_type: 'application/pdf',
        retention_state: 'standard',
        created_at: new Date('2026-12-20T00:00:00.000Z'),
      },
    };

    const db = makeQueryMock(
      () =>
        makeBaseNode({
          sensitivity_level: sensitivityLevel,
          no_external_share: noExternalShare,
          db_actor_clearance: 'internal',
          matched_grants: [pinnedV3Grant],
        }),
      versions
    );

    // 1. Pinned V3 is accessible with watermark even though granter lost access and file is now at V5
    const v3Decision = await authorize(db, recipient, 'download', { resourceId: FILE_ID, versionId: V3_ID });
    expect(v3Decision.allowed).toBe(true);
    expect(v3Decision.effectiveTier).toBe('download_watermarked');
    expect(v3Decision.watermark).toBe(true);
    expect(v3Decision.watermarkText).toContain('职能部门同事 (SW-0108)');
    expect(v3Decision.watermarkText).toContain('来自通讯');

    // 2. Requesting V5 with only a V3-pinned grant is strictly FORBIDDEN!
    const v5Decision = await authorize(db, recipient, 'read', { resourceId: FILE_ID, versionId: V5_ID });
    expect(v5Decision.allowed).toBe(false);

    // 3. MAC live override #1: toggling noExternalShare=true immediately blocks the external conversation grant
    noExternalShare = true;
    const blockedExternal = await explainResourceAccess(db, recipient, FILE_ID, V3_ID);
    expect(blockedExternal?.allowed).toBe(false);
    expect(blockedExternal?.deniedBy?.constraint).toBe('external_share_blocked');

    // 4. MAC live override #2: elevating sensitivityLevel='controlled' blocks 'internal'-clearance user
    noExternalShare = false;
    sensitivityLevel = 'controlled';
    const blockedClearance = await explainResourceAccess(db, recipient, FILE_ID, V3_ID);
    expect(blockedClearance?.allowed).toBe(false);
    expect(blockedClearance?.deniedBy?.constraint).toBe('clearance');
  });

  it('produces valid server-side byte watermarks for PDF, PNG, DXF, and plain text', () => {
    const stamp = '水工李工 SW-0108 · 2026-12-22 12:00 UTC · 通讯';

    // PDF watermark: valid header + appended diagonal vector content stream + updated startxref
    const rawPdf = makeMinimalValidPdf('HYDRO-CALC-SHEET');
    const wmPdf = watermarkPdfBuffer(rawPdf, stamp);
    const wmPdfStr = wmPdf.toString('latin1');
    expect(wmPdfStr.startsWith('%PDF-1.4')).toBe(true);
    expect(wmPdfStr).toContain('/FSwCjk');
    expect(wmPdfStr).toContain('SW-0108');
    expect(wmPdf.length).toBeGreaterThan(rawPdf.length);

    // PNG watermark: valid PNG signature + diagonal glyph pixels burned into IDAT
    const rawPng = makeSolidRgbaPng(240, 140);
    const wmPng = watermarkPngBuffer(rawPng, stamp);
    expect(wmPng.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
    expect(wmPng.equals(rawPng)).toBe(false);

    // DXF watermark: injects WATERMARK layer & TEXT entity inside ENTITIES section
    const rawDxf = Buffer.from('0\nHEADER\n0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n', 'utf8');
    const wmDxf = watermarkDxfBuffer(rawDxf, stamp);
    expect(wmDxf.toString('utf8')).toContain('SWHI_WATERMARK');
    expect(wmDxf.toString('utf8')).toContain('SW-0108');

    // Text watermark: prepends traceable header banner
    const wmTxt = watermarkPlainTextBuffer(Buffer.from('渗流坡降 J = 0.18\n', 'utf8'), stamp);
    expect(wmTxt.toString('utf8')).toContain(stamp);
    expect(wmTxt.toString('utf8')).toContain('渗流坡降 J = 0.18');
  });

  it('enforces preview_only exfiltration blocks (no download=1, no Range 206, no archive, no copy), serves watermarked inline preview, and allows owner third-party grant revocation', async () => {
    const rawPdfBytes = makeMinimalValidPdf('CONFIDENTIAL-SPILLWAY');
    const recipientToken = 'recipient-session-token-0123456789abcdef';
    const ownerToken = 'owner-session-token-0123456789abcdef0000';
    const recipientHash = sha256Hex(recipientToken);
    const ownerHash = sha256Hex(ownerToken);

    let grantRevoked = false;
    const grantId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';

    const pool = {
      query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
        const sql = rawSql.replace(/\s+/g, ' ').trim();
        if (sql.includes('FROM fs_business_sessions') && sql.includes('token_hash = $1')) {
          if (params[0] === recipientHash) {
            return {
              rows: [
                {
                  id: 'sess-rec',
                  platform_business_session_id: 'pbs-rec',
                  user_id: EXTERNAL_USER_ID,
                  user_login: 'preview_guest',
                  user_display_name: '外部审查专家',
                  user_roles: ['employee'],
                  granted_capabilities: [],
                  expires_at: new Date(Date.now() + 3600_000),
                },
              ],
            };
          }
          if (params[0] === ownerHash) {
            return {
              rows: [
                {
                  id: 'sess-own',
                  platform_business_session_id: 'pbs-own',
                  user_id: OWNER_ID,
                  user_login: 'owner_lead',
                  user_display_name: '专业负责人',
                  user_roles: ['employee'],
                  granted_capabilities: [],
                  expires_at: new Date(Date.now() + 3600_000),
                },
              ],
            };
          }
          return { rows: [] };
        }
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT pg_advisory_xact_lock')) {
          return { rows: [] };
        }
        if (sql === 'SELECT location_id FROM fs_nodes WHERE id = $1') {
          return { rows: [{ location_id: 'space.project' }] };
        }
        if (sql.includes('FROM fs_locations l') && sql.includes('WHERE l.id = $1 AND l.enabled')) {
          return {
            rows: [
              {
                id: 'space.personal',
                name: '个人空间',
                category: 'personal',
                adapter_kind: 'managed_posix',
                read_only: false,
                permission: 'write',
              },
            ],
          };
        }
        if (sql.includes('WITH RECURSIVE anc AS')) {
          const actorId = String(params[1]);
          if (actorId === OWNER_ID) {
            return {
              rows: [
                makeBaseNode({
                  membership: 'admin',
                  size_bytes: String(rawPdfBytes.length),
                }),
              ],
            };
          }
          return {
            rows: [
              makeBaseNode({
                size_bytes: String(rawPdfBytes.length),
                max_access_tier: 'preview_only',
                matched_grants: grantRevoked
                  ? []
                  : [
                      {
                        id: grantId,
                        versionId: null,
                        subjectType: 'user',
                        subjectId: EXTERNAL_USER_ID,
                        actions: ['preview'],
                        accessTier: 'preview_only',
                        watermark: true,
                        sourceType: 'share',
                        sourceId: 'manual:third_party_sharer',
                        sourceSeq: null,
                        projectId: 'proj-ydjm',
                        grantedByLogin: 'third_party_sharer',
                      },
                    ],
              }),
            ],
          };
        }
        if (sql.includes('FROM fs_grants g') && sql.includes('WHERE g.resource_id = $1')) {
          return {
            rows: grantRevoked
              ? []
              : [
                  {
                    id: grantId,
                    resource_id: FILE_ID,
                    version_id: null,
                    pinned_version: null,
                    subject_type: 'user',
                    subject_id: EXTERNAL_USER_ID,
                    subject_label: '外部审查专家',
                    actions: ['preview'],
                    access_tier: 'preview_only',
                    watermark: true,
                    source_type: 'share',
                    source_id: 'manual:third_party_sharer',
                    source_seq: null,
                    project_id: 'proj-ydjm',
                    granted_by_user_id: HYD_ID,
                    granted_by_login: 'third_party_sharer',
                    granted_at: new Date('2026-12-21T00:00:00.000Z'),
                    expires_at: null,
                  },
                ],
          };
        }
        if (sql.includes('SELECT id, granted_by_user_id, granted_by_login, subject_type, subject_id, source_type FROM fs_grants')) {
          return {
            rows: [
              {
                id: grantId,
                granted_by_user_id: HYD_ID, // Created by another sharer, NOT owner!
                granted_by_login: 'third_party_sharer',
                subject_type: 'user',
                subject_id: EXTERNAL_USER_ID,
                source_type: 'share',
              },
            ],
          };
        }
        if (sql.startsWith('UPDATE fs_grants SET revoked_at = now()')) {
          grantRevoked = true;
          return { rows: [], rowCount: 1 };
        }
        if (sql.startsWith('INSERT INTO fs_audit_events') || sql.startsWith('INSERT INTO fs_outbox_events')) {
          return { rows: [{ seq: '1', id: FILE_ID }] };
        }
        return { rows: [] };
      }),
      connect: vi.fn(async () => ({
        query: (rawSql: string, params?: unknown[]) => pool.query(rawSql, params),
        release: () => {},
      })),
    } as unknown as Pool;

    const adapters = {
      managed: {
        mode: 'managed',
        readOnly: false,
        ensureReady: vi.fn(async () => {}),
        stat: vi.fn(async () => ({ exists: true, sizeBytes: rawPdfBytes.length, mtimeMs: 0, fingerprint: 'fp' })),
        openReadStream: vi.fn(async () => ({
          stream: Readable.from(rawPdfBytes),
          totalSize: rawPdfBytes.length,
          start: 0,
          end: rawPdfBytes.length - 1,
          isPartial: false,
        })),
      },
      externalNas: null,
    } as unknown as FileRouteAdapters;

    const platformClient: PlatformAuthClient = {
      redeemLaunchTicket: vi.fn(async () => null),
      checkBusinessSessionStatus: vi.fn(async () => ({
        status: 'active' as const,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      })),
    };

    const app = await buildApp({
      pool,
      config: CONFIG,
      platformClient,
      adapters,
      enableBackgroundWorkers: false,
      logger: false,
    });

    const recipientHeaders = {
      origin: ORIGIN,
      cookie: `${SESSION_COOKIE}=${recipientToken}`,
      'x-csrf-token': fileCsrfToken(recipientToken, CONFIG),
    };
    const ownerHeaders = {
      origin: ORIGIN,
      cookie: `${SESSION_COOKIE}=${ownerToken}`,
      'x-csrf-token': fileCsrfToken(ownerToken, CONFIG),
    };

    try {
      // 1. Inline preview succeeds with server-side watermarked PDF bytes and NO Accept-Ranges
      const inlineRes = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${FILE_ID}/content`,
        headers: { cookie: `${SESSION_COOKIE}=${recipientToken}` },
      });
      expect(inlineRes.statusCode).toBe(200);
      expect(inlineRes.headers['accept-ranges']).toBeUndefined();
      expect(inlineRes.headers['cache-control']).toBe('private, no-store');
      expect(inlineRes.body).toContain('/FSwCjk');

      // 2. HTTP Range byte probing NEVER returns 206 raw storage slices — ignores Range and returns 200 full watermarked PDF
      const rangeRes = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${FILE_ID}/content`,
        headers: {
          cookie: `${SESSION_COOKIE}=${recipientToken}`,
          range: 'bytes=0-15',
        },
      });
      expect(rangeRes.statusCode).toBe(200);
      expect(rangeRes.headers['content-range']).toBeUndefined();
      expect(rangeRes.headers['accept-ranges']).toBeUndefined();
      expect(rangeRes.body).toContain('/FSwCjk');

      // 3. Explicit download=1 is rejected (403)
      const downloadRes = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${FILE_ID}/content?download=1`,
        headers: { cookie: `${SESSION_COOKIE}=${recipientToken}` },
      });
      expect(downloadRes.statusCode).toBe(403);

      // 4. ZIP archive download (GET) and create-archive-to-space (POST) are both rejected (403)
      const archiveDownloadRes = await app.inject({
        method: 'GET',
        url: `/api/v1/files/archive?ids=${FILE_ID}`,
        headers: { cookie: `${SESSION_COOKIE}=${recipientToken}` },
      });
      expect(archiveDownloadRes.statusCode).toBe(403);

      const archiveCreateRes = await app.inject({
        method: 'POST',
        url: '/api/v1/files/archive',
        headers: recipientHeaders,
        payload: { ids: [FILE_ID], locationId: 'space.personal', parentId: null, name: 'steal.zip' },
      });
      expect(archiveCreateRes.statusCode).toBe(403);

      // 5. Copy-to-personal exfiltration is rejected (403)
      const copyRes = await app.inject({
        method: 'POST',
        url: `/api/v1/nodes/${FILE_ID}/copy`,
        headers: recipientHeaders,
        payload: { locationId: 'space.personal', parentId: null },
      });
      expect(copyRes.statusCode).toBe(403);

      // 6. Access explanation endpoint returns structured grant + preview_only tier
      const explainRes = await app.inject({
        method: 'GET',
        url: `/api/v1/resources/${FILE_ID}/access-explain`,
        headers: { cookie: `${SESSION_COOKIE}=${recipientToken}` },
      });
      expect(explainRes.statusCode).toBe(200);
      expect(explainRes.json()).toMatchObject({
        allowed: true,
        effectiveTier: 'preview_only',
        watermark: true,
      });

      // 7. Owner/Admin can inspect & revoke a grant originally created by a third-party sharer (Decision #2 safeguard)
      const listGrantsRes = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${FILE_ID}/share`,
        headers: { cookie: `${SESSION_COOKIE}=${ownerToken}` },
      });
      expect(listGrantsRes.statusCode).toBe(200);
      expect(listGrantsRes.json().allGrants).toHaveLength(1);
      expect(listGrantsRes.json().canManageAllGrants).toBe(true);

      const revokeRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/nodes/${FILE_ID}/share/${grantId}`,
        headers: ownerHeaders,
      });
      expect(revokeRes.statusCode).toBe(200);

      // Recipient immediately loses preview access after owner revocation
      const afterRevokeRes = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${FILE_ID}/content`,
        headers: { cookie: `${SESSION_COOKIE}=${recipientToken}` },
      });
      expect(afterRevokeRes.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });

  it('deduplicates identical blobs post-receive by SHA-256 without pre-upload hash probing', async () => {
    let insertedStorageKey = '';
    const orphanedDuplicateKeys: string[] = [];
    const activeBackendId = '77777777-7777-4777-8777-777777777777';
    const canonicalBlobRow = {
      id: '88888888-8888-4888-8888-888888888888',
      backend_id: activeBackendId,
      storage_key: 'blobs/canonical-existing-object',
      sha256: 'abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234',
      size_bytes: '4096',
      canonical: true,
      state: 'active' as const,
      orphaned_at: null,
      delete_attempts: 0,
      next_retry_at: null,
      last_error: null,
      destroyed_at: null,
      destroyed_by_user_id: null,
      destroy_reason: null,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const client = {
      query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
        const sql = rawSql.replace(/\s+/g, ' ').trim();
        if (sql.includes('FROM fs_locations l') && sql.includes('WHERE l.id = $1 AND l.enabled')) {
          return {
            rows: [
              {
                id: 'space.personal',
                name: '个人空间',
                category: 'personal',
                adapter_kind: 'managed_posix',
                read_only: false,
                permission: 'write',
              },
            ],
          };
        }
        if (sql.includes('FROM fs_storage_backends WHERE state =')) {
          return {
            rows: [
              {
                id: activeBackendId,
                kind: 'posix',
                label: '本地托管持久卷 (POSIX)',
                identity_key: 'posix:default',
                config_ref: {},
                state: 'active',
                created_at: new Date(),
                updated_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes('FROM fs_blobs') && sql.includes('AND sha256 = $2')) {
          return { rows: [canonicalBlobRow] };
        }
        if (sql.startsWith('UPDATE fs_blobs SET state =')) {
          return { rows: [canonicalBlobRow] };
        }
        if (sql.includes("INSERT INTO fs_blobs") && sql.includes("'orphaned'")) {
          orphanedDuplicateKeys.push(String(params[1]));
          return { rows: [] };
        }
        if (sql.startsWith('INSERT INTO fs_nodes')) {
          insertedStorageKey = String(params[5]);
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as PoolClient;

    const session = {
      user: { id: OWNER_ID, login: 'owner_lead', displayName: '负责人', roles: ['employee'] },
    } as unknown as AuthenticatedFileSession;

    const nodeId = await publishManagedUpload(
      client,
      session,
      FILE_ID,
      {
        locationId: 'space.personal',
        parentId: null,
        name: '重复规范.pdf',
        mime: 'application/pdf',
        conflict: 'fail',
      },
      {
        storageKey: 'blobs/newly-uploaded-duplicate',
        sizeBytes: 4096,
        sha256: 'abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234',
        etag: '"abcd1234"',
      },
      'req-dedup-1'
    );

    expect(nodeId).toBe(FILE_ID);
    expect(insertedStorageKey).toBe('blobs/canonical-existing-object');
    expect(orphanedDuplicateKeys).toEqual(['blobs/newly-uploaded-duplicate']);
  });

  it('retains departed conversation member access for in-tenure files, blocks post-leave files, and preserves prior windows across rejoin', () => {
    const convId = 'conv-tenure-01';
    const baseActor = {
      actorId: EXTERNAL_USER_ID,
      actorLogin: 'departed_eng',
      actorRoles: ['employee'],
    };

    // Departed member who was active from seq 5 through seq 10
    const departedMemberships = [
      {
        principalType: 'conversation' as const,
        principalId: convId,
        visibleFromSeq: 5,
        visibleUntilSeq: 10,
        active: false,
      },
    ];
    expect(
      grantSubjectMatchesActor({
        ...baseActor,
        subjectType: 'conversation',
        subjectId: convId,
        sourceSeq: 4,
        memberships: departedMemberships,
      })
    ).toBe(false);
    expect(
      grantSubjectMatchesActor({
        ...baseActor,
        subjectType: 'conversation',
        subjectId: convId,
        sourceSeq: 8,
        memberships: departedMemberships,
      })
    ).toBe(true);
    expect(
      grantSubjectMatchesActor({
        ...baseActor,
        subjectType: 'conversation',
        subjectId: convId,
        sourceSeq: 11,
        memberships: departedMemberships,
      })
    ).toBe(false);

    // Rejoined at seq 16 with prior tenure [5, 10] preserved
    const rejoinedMemberships = [
      {
        principalType: 'conversation' as const,
        principalId: convId,
        visibleFromSeq: 16,
        visibleUntilSeq: null,
        active: true,
        retainedWindows: [{ fromSeq: 5, untilSeq: 10 }],
      },
    ];
    expect(
      grantSubjectMatchesActor({
        ...baseActor,
        subjectType: 'conversation',
        subjectId: convId,
        sourceSeq: 8,
        memberships: rejoinedMemberships,
      })
    ).toBe(true);
    expect(
      grantSubjectMatchesActor({
        ...baseActor,
        subjectType: 'conversation',
        subjectId: convId,
        sourceSeq: 12,
        memberships: rejoinedMemberships,
      })
    ).toBe(false);
    expect(
      grantSubjectMatchesActor({
        ...baseActor,
        subjectType: 'conversation',
        subjectId: convId,
        sourceSeq: 18,
        memberships: rejoinedMemberships,
      })
    ).toBe(true);
  });

  it('auto-watermarks read-only viewers without edit permission on controlled files while exempting editors', () => {
    const readOnlyControlled = evaluateMandatoryConstraints({
      candidateActions: new Set(['browse', 'preview', 'download']),
      candidateTier: 'full',
      candidateWatermark: false,
      hasOwnershipOrContainerAccess: true,
      hasOnlyExternalGrantAccess: false,
      isOwnerOrManager: false,
      isArchivist: false,
      locationCategory: 'project',
      locationReadOnly: false,
      projectArchived: false,
      isFormalDelivery: false,
      policy: { sensitivityLevel: 'controlled', noExternalShare: false, maxAccessTier: 'full' },
      actorClearance: 'controlled',
    });
    expect(readOnlyControlled.effectiveTier).toBe('download_watermarked');
    expect(readOnlyControlled.watermark).toBe(true);

    const editorControlled = evaluateMandatoryConstraints({
      candidateActions: new Set(['browse', 'preview', 'download', 'edit']),
      candidateTier: 'full',
      candidateWatermark: false,
      hasOwnershipOrContainerAccess: true,
      hasOnlyExternalGrantAccess: false,
      isOwnerOrManager: false,
      isArchivist: false,
      locationCategory: 'project',
      locationReadOnly: false,
      projectArchived: false,
      isFormalDelivery: false,
      policy: { sensitivityLevel: 'controlled', noExternalShare: false, maxAccessTier: 'full' },
      actorClearance: 'controlled',
    });
    expect(editorControlled.effectiveTier).toBe('full');
    expect(editorControlled.watermark).toBe(false);
  });

  it('defaults /internal/grants/message to download_watermarked (no reshare), grants share only on full (Option A), and supports access-request + save-to-personal', async () => {
    const insertedGrants: Array<{ actions: string[]; tier: string; watermark: boolean; expiresAt: string | null }> = [];
    const pool = {
      query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
        const sql = rawSql.replace(/\s+/g, ' ').trim();
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT pg_advisory_xact_lock')) {
          return { rows: [] };
        }
        if (sql.includes('INSERT INTO fs_platform_users') || sql.includes('SELECT user_login, user_roles FROM fs_platform_users')) {
          return { rows: [{ user_login: 'owner_lead', user_roles: ['employee'] }] };
        }
        if (sql.includes('WITH RECURSIVE anc AS') && sql.includes('matched_grants')) {
          const actorId = String(params[1]);
          if (actorId === OWNER_ID) {
            return { rows: [makeBaseNode({ membership: 'admin' })] };
          }
          return {
            rows: [
              makeBaseNode({
                matched_grants: [
                  {
                    id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9',
                    versionId: V5_ID,
                    subjectType: 'conversation',
                    subjectId: '33333333-3333-4333-8333-333333333333',
                    actions: ['preview', 'download'],
                    accessTier: 'download_watermarked',
                    watermark: true,
                    sourceType: 'message',
                    sourceId: '44444444-4444-4444-8444-444444444441',
                    sourceSeq: 1,
                    projectId: 'proj-ydjm',
                    grantedByLogin: 'owner_lead',
                  },
                ],
              }),
            ],
          };
        }
        if (sql.includes('WITH RECURSIVE anc AS') && sql.includes('owning_dept_id')) {
          return {
            rows: [
              {
                id: FILE_ID,
                location_id: 'space.project',
                name: '大坝渗流计算书.pdf',
                status: 'active',
                owner_user_id: OWNER_ID,
                owning_project_id: 'proj-ydjm',
                owning_dept_id: null,
              },
            ],
          };
        }
        if (sql.includes('FROM fs_file_versions') && sql.includes('WHERE node_id = $1 AND id = $2')) {
          return {
            rows: [
              {
                id: V5_ID,
                version: 5,
                storage_key: 'blobs/dam-v5.pdf',
                size_bytes: '512',
                sha256: 'abc',
                etag: '"v5"',
                mime_type: 'application/pdf',
                retention_state: 'standard',
                created_at: new Date('2026-12-20T00:00:00.000Z'),
              },
            ],
          };
        }
        if (sql.startsWith('INSERT INTO fs_grants')) {
          insertedGrants.push({
            actions: params[4] as string[],
            tier: String(params[5]),
            watermark: Boolean(params[6]),
            expiresAt: (params[12] as string | null) ?? null,
          });
          return { rows: [{ id: String(params[0]) }] };
        }
        if (sql.startsWith('INSERT INTO fs_nodes')) {
          return { rows: [{ id: '99999999-9999-4999-8999-999999999998' }] };
        }
        return { rows: [] };
      }),
      connect: vi.fn(async () => ({
        query: (rawSql: string, params?: unknown[]) => pool.query(rawSql, params),
        release: () => {},
      })),
    } as unknown as Pool;

    const app = await buildApp({
      pool,
      config: CONFIG,
      platformClient: {
        redeemLaunchTicket: vi.fn(async () => null),
        checkBusinessSessionStatus: vi.fn(async () => ({ status: 'active' as const, expiresAt: new Date(Date.now() + 3600_000).toISOString() })),
      },
      adapters: {
        managed: {
          mode: 'managed',
          readOnly: false,
          ensureReady: vi.fn(async () => {}),
          stat: vi.fn(async () => ({ exists: true, sizeBytes: 512, mtimeMs: 0, fingerprint: 'fp' })),
          openReadStream: vi.fn(),
        },
        externalNas: null,
      } as unknown as FileRouteAdapters,
      enableBackgroundWorkers: false,
      logger: false,
    });

    const authHeader = { authorization: `Bearer ${PROVIDER_TOKEN}` };
    try {
      // 1. Default message grant (accessTier omitted) -> download_watermarked, watermark=true, no share
      const defaultRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/message',
        headers: authHeader,
        payload: {
          actorUserId: OWNER_ID,
          conversationId: '33333333-3333-4333-8333-333333333333',
          messageId: '44444444-4444-4444-8444-444444444441',
          messageSeq: 1,
          attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
        },
      });
      expect(defaultRes.statusCode, defaultRes.body).toBe(201);
      expect(insertedGrants[0]).toEqual({
        actions: ['preview', 'download'],
        tier: 'download_watermarked',
        watermark: true,
        expiresAt: null,
      });

      // 2. Explicit accessTier='full' -> grants 'share' so recipient can forward (Option A)
      const fullRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/grants/message',
        headers: authHeader,
        payload: {
          actorUserId: OWNER_ID,
          actorLogin: 'owner_lead',
          conversationId: '33333333-3333-4333-8333-333333333333',
          messageId: '44444444-4444-4444-8444-444444444442',
          messageSeq: 2,
          accessTier: 'full',
          attachments: [{ v: 1, resourceId: FILE_ID, revision: { mode: 'latest' } }],
        },
      });
      expect(fullRes.statusCode, fullRes.body).toBe(201);
      expect(insertedGrants[1]).toEqual({
        actions: ['preview', 'download', 'share'],
        tier: 'full',
        watermark: false,
        expiresAt: null,
      });

      // 3. Recipient with download_watermarked grant can zero-copy save-to-personal
      const saveRes = await app.inject({
        method: 'POST',
        url: `/api/v1/internal/files/${FILE_ID}/save-to-personal`,
        headers: authHeader,
        payload: { actorUserId: EXTERNAL_USER_ID, actorLogin: 'guest', versionId: V5_ID },
      });
      expect(saveRes.statusCode, saveRes.body).toBe(201);
      expect(saveRes.json()).toMatchObject({ ok: true, name: '大坝渗流计算书.pdf' });

      // 4. Access request resolves owner approver without leaking to browser
      const reqRes = await app.inject({
        method: 'POST',
        url: `/api/v1/internal/resources/${FILE_ID}/access-request`,
        headers: authHeader,
        payload: {
          actorUserId: EXTERNAL_USER_ID,
          actorDisplayName: '外部工程师',
          reason: '需要校核参考',
        },
      });
      expect(reqRes.statusCode, reqRes.body).toBe(200);
      expect(reqRes.json().approverUserIds).toContain(OWNER_ID);
    } finally {
      await app.close();
    }
  });
});
