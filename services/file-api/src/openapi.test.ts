import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { ApiErrorEnvelopeSchema } from '@swhi/system-contracts';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { fileCsrfToken, sha256Hex } from './auth/session.js';
import type { FileApiConfig } from './config/env.js';
import { ManagedPosixStorageAdapter, MountedDirectoryAdapter } from './storage/adapter.js';
import type { FileRouteAdapters } from './storage/registry.js';

const ORIGIN = 'http://127.0.0.1:3083';
const SESSION_COOKIE_NAME = 'swhi_files_session';
const PROVIDER_TOKEN = 'p'.repeat(40);
const RAW_TOKEN = 't'.repeat(40);
const TOKEN_HASH = sha256Hex(RAW_TOKEN);
const CSRF_TOKEN = fileCsrfToken(RAW_TOKEN, makeSyntheticConfig());
const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const PLATFORM_SESSION_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';

function makeSyntheticConfig(overrides: Partial<FileApiConfig> = {}): FileApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3003,
    databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_openapi_test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    serviceId: 'files.workspace',
    serviceSecret: 's'.repeat(40),
    appId: 'files.workspace',
    audienceOrigin: ORIGIN,
    providerToken: PROVIDER_TOKEN,
    sessionCookieName: SESSION_COOKIE_NAME,
    trustedOrigins: [ORIGIN],
    managedStorageRoot: '/nonexistent-offline-openapi-root/managed',
    externalNasRoot: '/nonexistent-offline-openapi-root/external',
    externalNasRequireMount: false,
    externalMounts: {},
    remoteLocations: [],
    maxUploadBytes: 10 * 1024 * 1024,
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
  };
}

function makeActivePlatformClient(): PlatformAuthClient {
  return {
    redeemLaunchTicket: vi.fn(async () => null),
    checkBusinessSessionStatus: vi.fn(async () => ({
      status: 'active' as const,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    })),
  };
}

function makeStubAdapters(): { adapters: FileRouteAdapters; ensureReady: ReturnType<typeof vi.fn> } {
  const ensureReady = vi.fn(async () => {});
  const adapters = {
    managed: {
      mode: 'managed',
      ensureReady,
    },
    externalNas: {
      mode: 'external_ro',
    },
    mounts: new Map(),
  } as unknown as FileRouteAdapters;
  return { adapters, ensureReady };
}

function makeSessionRow() {
  return {
    id: SESSION_ID,
    platform_business_session_id: PLATFORM_SESSION_ID,
    user_id: USER_ID,
    user_login: 'alice',
    user_display_name: 'Alice',
    user_roles: ['employee'],
    granted_capabilities: ['window:title'],
    expires_at: new Date(Date.now() + 3_600_000),
  };
}

function makeAuthHeaders() {
  return {
    origin: ORIGIN,
    cookie: `${SESSION_COOKIE_NAME}=${RAW_TOKEN}`,
    'x-csrf-token': CSRF_TOKEN,
  };
}

interface SwaggerOperation {
  operationId?: string;
  summary?: string;
  tags?: string[];
  parameters?: Array<{ in?: string; name?: string; schema?: Record<string, unknown> }>;
  requestBody?: {
    required?: boolean;
    content?: Record<string, { schema?: Record<string, unknown> }>;
  };
  responses?: Record<
    string,
    {
      description?: string;
      headers?: Record<string, unknown>;
      content?: Record<string, { schema?: Record<string, unknown> }>;
    }
  >;
}

describe('@swhi/file-api OpenAPI 3.1 contract, error handling & non-JSON runtime verification', () => {
  it('exports a valid OpenAPI 3.1.0 document offline with 67 public operations, 0 internal paths, 0 DB queries, 0 disk I/O, and clean shutdown', async () => {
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
    const { adapters, ensureReady } = makeStubAdapters();

    const app = await buildApp({
      pool: failClosedPool,
      config: makeSyntheticConfig(),
      platformClient,
      adapters,
      enableBackgroundWorkers: false,
      logger: false,
    });

    try {
      await app.ready();
      const doc = app.swagger() as {
        openapi?: string;
        info?: { title?: string; version?: string };
        components?: { securitySchemes?: Record<string, unknown> };
        paths?: Record<string, Record<string, SwaggerOperation>>;
      };

      expect(ensureReady).toHaveBeenCalledTimes(1);
      expect(query).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
      expect(end).not.toHaveBeenCalled();
      expect(platformClient.redeemLaunchTicket).not.toHaveBeenCalled();
      expect(platformClient.checkBusinessSessionStatus).not.toHaveBeenCalled();

      expect(doc.openapi).toBe('3.1.0');
      expect(doc.info?.title).toBe('SWHI File API');
      expect(doc.info?.version).toBe('1.0.0');
      expect(doc.components?.securitySchemes).toHaveProperty('sessionCookie');
      expect(doc.components?.securitySchemes).toHaveProperty('csrfToken');

      const paths = Object.keys(doc.paths ?? {}).sort();
      expect(paths.filter((p) => p.includes('/internal/'))).toEqual([]);
      expect(paths).toEqual([
        '/api/v1/acl/principals',
        '/api/v1/auth/logout',
        '/api/v1/auth/me',
        '/api/v1/auth/redeem-ticket',
        '/api/v1/dependencies/{dependencyId}',
        '/api/v1/downloads',
        '/api/v1/downloads/{id}',
        '/api/v1/events',
        '/api/v1/files/archive',
        '/api/v1/files/upload',
        '/api/v1/files/{id}/content',
        '/api/v1/files/{id}/extract',
        '/api/v1/files/{id}/preview/{representation}',
        '/api/v1/files/{id}/versions/{versionId}/content',
        '/api/v1/files/{id}/versions/{versionId}/preview/{representation}',
        '/api/v1/folder-shortcuts',
        '/api/v1/folder-shortcuts/{id}',
        '/api/v1/folders',
        '/api/v1/locations',
        '/api/v1/locations/{locationId}/connect',
        '/api/v1/locations/{locationId}/sync',
        '/api/v1/locations/{locationId}/test',
        '/api/v1/nodes',
        '/api/v1/nodes/{id}',
        '/api/v1/nodes/{id}/acl',
        '/api/v1/nodes/{id}/copy',
        '/api/v1/nodes/{id}/dependencies',
        '/api/v1/nodes/{id}/impact',
        '/api/v1/nodes/{id}/lock',
        '/api/v1/nodes/{id}/lock/checkin',
        '/api/v1/nodes/{id}/lock/checkout',
        '/api/v1/nodes/{id}/lock/release',
        '/api/v1/nodes/{id}/lock/renew',
        '/api/v1/nodes/{id}/policy',
        '/api/v1/nodes/{id}/relocate',
        '/api/v1/nodes/{id}/restore',
        '/api/v1/nodes/{id}/share',
        '/api/v1/nodes/{id}/share/{grantId}',
        '/api/v1/nodes/{id}/sources',
        '/api/v1/nodes/{id}/storage-policy',
        '/api/v1/nodes/{id}/tags',
        '/api/v1/nodes/{id}/versions',
        '/api/v1/nodes/{id}/versions/{version}',
        '/api/v1/nodes/{id}/versions/{version}/restore',
        '/api/v1/project-spaces/{projectId}',
        '/api/v1/references',
        '/api/v1/references/holds/{holdId}/release',
        '/api/v1/references/resolve',
        '/api/v1/references/{resourceId}/links',
        '/api/v1/resources/{id}/access-explain',
        '/api/v1/uploads',
        '/api/v1/uploads/instant',
        '/api/v1/uploads/{id}',
        '/api/v1/uploads/{id}/complete',
        '/api/v1/uploads/{id}/parts/{partIndex}',
        '/health/live',
        '/health/ready',
      ]);

      const operations = Object.values(doc.paths ?? {}).flatMap((methods) =>
        Object.values(methods)
      );
      expect(operations).toHaveLength(70);
      for (const op of operations) {
        expect(typeof op.operationId).toBe('string');
        expect(typeof op.summary).toBe('string');
        expect(Array.isArray(op.tags) && op.tags.length > 0).toBe(true);
        expect(Object.keys(op.responses ?? {}).length).toBeGreaterThan(0);
      }

      // Verify all 5 non-JSON endpoints declare their exact OpenAPI 3.1 media types
      // 1. POST /api/v1/files/upload
      const uploadOp = doc.paths?.['/api/v1/files/upload']?.post;
      expect(uploadOp?.requestBody?.content?.['multipart/form-data']?.schema).toMatchObject({
        type: 'object',
        required: ['file'],
        properties: {
          file: { type: 'string', format: 'binary' },
        },
      });
      expect(uploadOp?.responses?.['201']?.content?.['application/json']).toBeDefined();

      // 2. GET /api/v1/files/{id}/content
      const contentOp = doc.paths?.['/api/v1/files/{id}/content']?.get;
      expect(contentOp?.responses?.['200']?.content?.['application/octet-stream']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(contentOp?.responses?.['206']?.content?.['application/octet-stream']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(contentOp?.responses?.['206']?.headers).toHaveProperty('Content-Range');
      expect(contentOp?.responses?.['200']?.headers).toHaveProperty('Accept-Ranges');
      expect(contentOp?.responses?.['200']?.headers).toHaveProperty('ETag');
      expect(contentOp?.responses?.['304']).toBeDefined();

      // 2b. GET /api/v1/files/{id}/versions/{versionId}/content
      const versionContentOp = doc.paths?.['/api/v1/files/{id}/versions/{versionId}/content']?.get;
      expect(versionContentOp?.responses?.['200']?.content?.['application/octet-stream']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(versionContentOp?.responses?.['206']?.headers).toHaveProperty('Content-Range');
      expect(versionContentOp?.responses?.['410']).toBeDefined();

      // 3. GET /api/v1/files/archive
      const archiveGetOp = doc.paths?.['/api/v1/files/archive']?.get;
      expect(archiveGetOp?.responses?.['200']?.content?.['application/zip']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(archiveGetOp?.responses?.['200']?.headers).toHaveProperty('Content-Disposition');

      // 4. GET /api/v1/files/{id}/preview/{representation}
      const previewOp = doc.paths?.['/api/v1/files/{id}/preview/{representation}']?.get;
      expect(previewOp?.responses?.['200']?.content?.['application/pdf']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(previewOp?.responses?.['200']?.content?.['application/dxf']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(previewOp?.responses?.['200']?.content?.['application/json']?.schema).toMatchObject({
        type: 'object',
      });

      // 4b. GET /api/v1/files/{id}/versions/{versionId}/preview/{representation}
      const versionPreviewOp =
        doc.paths?.['/api/v1/files/{id}/versions/{versionId}/preview/{representation}']?.get;
      expect(versionPreviewOp?.responses?.['200']?.content?.['application/pdf']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(versionPreviewOp?.responses?.['410']).toBeDefined();

      // 5. PATCH /api/v1/uploads/{id}
      const patchUploadOp = doc.paths?.['/api/v1/uploads/{id}']?.patch;
      expect(patchUploadOp?.requestBody?.content?.['application/octet-stream']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(patchUploadOp?.responses?.['200']?.content?.['application/json']).toBeDefined();

      // 6. PUT /api/v1/uploads/{id}/parts/{partIndex} & DELETE /api/v1/uploads/{id}
      const putPartOp = doc.paths?.['/api/v1/uploads/{id}/parts/{partIndex}']?.put;
      expect(putPartOp?.requestBody?.content?.['application/octet-stream']?.schema).toMatchObject({
        type: 'string',
        format: 'binary',
      });
      expect(putPartOp?.responses?.['200']?.content?.['application/json']).toBeDefined();
      expect(doc.paths?.['/api/v1/uploads/{id}']?.delete?.responses?.['200']).toBeDefined();

      // 7. GET /api/v1/events (text/event-stream)
      const eventsOp = doc.paths?.['/api/v1/events']?.get;
      expect(eventsOp?.responses?.['200']?.content?.['text/event-stream']?.schema).toMatchObject({
        type: 'string',
      });
    } finally {
      await app.close();
    }
  });

  it('standardizes Zod validation errors, invalid JSON, 404, 409 duplicate sibling constraint, 413 payload limit, and 500 internal errors to ApiErrorEnvelopeSchema', async () => {
    let throwDuplicateConstraint = false;

    const fakeClient = {
      query: vi.fn(async (sql: string) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
        if (sql.includes('SELECT id FROM fs_locations')) return { rows: [{ id: 'space.personal' }], rowCount: 1 };
        if (sql.includes('FROM fs_locations l')) {
          return {
            rows: [
              {
                id: 'space.personal',
                name: '个人文件',
                category: 'personal',
                mode: 'managed',
                read_only: false,
                adapter_kind: 'managed_posix',
                permission: 'write',
              },
            ],
            rowCount: 1,
          };
        }
        if (sql.includes('INSERT INTO fs_nodes') && throwDuplicateConstraint) {
          const dupErr = Object.assign(new Error('duplicate key value violates unique constraint'), {
            constraint: 'fs_nodes_active_sibling_name',
          });
          throw dupErr;
        }
        return { rows: [], rowCount: 0 };
      }),
      release: vi.fn(),
    };

    const sessionPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM fs_business_sessions') && params?.[0] === TOKEN_HASH) {
          return { rows: [makeSessionRow()], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
      connect: vi.fn(async () => fakeClient),
    } as unknown as Pool;

    const { adapters } = makeStubAdapters();
    const app = await buildApp({
      pool: sessionPool,
      config: makeSyntheticConfig(),
      platformClient: makeActivePlatformClient(),
      adapters,
      enableBackgroundWorkers: false,
      logger: false,
    });

    try {
      await app.ready();
      const headers = makeAuthHeaders();

      // 1. Body Zod validation error -> 400 VALIDATION_ERROR + fieldErrors
      const badRedeem = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/redeem-ticket',
        headers: { origin: ORIGIN },
        payload: { ticket: 'short' },
      });
      expect(badRedeem.statusCode).toBe(400);
      const badRedeemEnv = ApiErrorEnvelopeSchema.parse(badRedeem.json());
      expect(badRedeemEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badRedeemEnv.error.fieldErrors?.ticket?.length).toBeGreaterThan(0);

      // 2. Params Zod validation error -> 400 VALIDATION_ERROR + fieldErrors
      const badNodeId = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes/not-a-uuid',
        headers: { cookie: headers.cookie },
      });
      expect(badNodeId.statusCode).toBe(400);
      const badNodeIdEnv = ApiErrorEnvelopeSchema.parse(badNodeId.json());
      expect(badNodeIdEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badNodeIdEnv.error.fieldErrors?.id?.length).toBeGreaterThan(0);

      // 3. Querystring Zod refine error -> 400 VALIDATION_ERROR + fieldErrors
      const badNodesQuery = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?imageStep=next',
        headers: { cookie: headers.cookie },
      });
      expect(badNodesQuery.statusCode).toBe(400);
      const badNodesEnv = ApiErrorEnvelopeSchema.parse(badNodesQuery.json());
      expect(badNodesEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badNodesEnv.error.fieldErrors?.focusId?.length).toBeGreaterThan(0);

      // 4. Archive querystring transform+pipe validation error -> 400 VALIDATION_ERROR
      const badArchiveQuery = await app.inject({
        method: 'GET',
        url: '/api/v1/files/archive?ids=not-a-uuid',
        headers: { cookie: headers.cookie },
      });
      expect(badArchiveQuery.statusCode).toBe(400);
      expect(ApiErrorEnvelopeSchema.parse(badArchiveQuery.json()).error.code).toBe('VALIDATION_ERROR');

      // 5. Hidden internal provider route enforces runtime Zod validation after Bearer check
      const badInternal = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/providers/widget-summary',
        headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
        payload: { userRoles: 'not-an-array' },
      });
      expect(badInternal.statusCode).toBe(400);
      const badInternalEnv = ApiErrorEnvelopeSchema.parse(badInternal.json());
      expect(badInternalEnv.error.code).toBe('VALIDATION_ERROR');
      expect(badInternalEnv.error.fieldErrors?.userRoles?.length).toBeGreaterThan(0);

      // 6. Untrusted origin runs before schema validation -> 403 FORBIDDEN_ORIGIN
      const badOrigin = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: { origin: 'https://evil.example.com' },
        payload: { locationId: '', name: '' },
      });
      expect(badOrigin.statusCode).toBe(403);
      expect(ApiErrorEnvelopeSchema.parse(badOrigin.json()).error.code).toBe('FORBIDDEN_ORIGIN');

      // 7. Malformed JSON -> 400 INVALID_JSON
      const malformedJson = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: { ...headers, 'content-type': 'application/json' },
        payload: '{"locationId":',
      });
      expect(malformedJson.statusCode).toBe(400);
      expect(ApiErrorEnvelopeSchema.parse(malformedJson.json()).error.code).toBe('INVALID_JSON');

      // 8. Empty JSON body with application/json content-type -> 400 INVALID_JSON
      const emptyJson = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: { ...headers, 'content-type': 'application/json' },
        payload: '',
      });
      expect(emptyJson.statusCode).toBe(400);
      expect(ApiErrorEnvelopeSchema.parse(emptyJson.json()).error.code).toBe('INVALID_JSON');

      // 9. Unknown route -> 404 NOT_FOUND
      const notFound = await app.inject({
        method: 'GET',
        url: '/api/v1/does-not-exist',
      });
      expect(notFound.statusCode).toBe(404);
      expect(ApiErrorEnvelopeSchema.parse(notFound.json()).error.code).toBe('NOT_FOUND');

      // 10. Oversized JSON payload (> 2 MiB) -> 413 PAYLOAD_TOO_LARGE
      const oversized = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: { ...headers, 'content-type': 'application/json' },
        payload: JSON.stringify({ locationId: 'space.personal', name: 'x'.repeat(2_200_000) }),
      });
      expect(oversized.statusCode).toBe(413);
      expect(ApiErrorEnvelopeSchema.parse(oversized.json()).error.code).toBe('PAYLOAD_TOO_LARGE');

      // 11. Duplicate sibling constraint -> 409 DUPLICATE_NAME
      throwDuplicateConstraint = true;
      const dupRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers,
        payload: { locationId: 'space.personal', name: 'existing-folder' },
      });
      expect(dupRes.statusCode).toBe(409);
      expect(ApiErrorEnvelopeSchema.parse(dupRes.json()).error.code).toBe('DUPLICATE_NAME');
    } finally {
      await app.close();
    }

    // 12. Unhandled 500 internal error -> 500 INTERNAL_ERROR without leaking secrets or stack traces
    const secretMarker = 'SENSITIVE_FILE_API_DB_PASSWORD_XYZ';
    const crashingApp = await buildApp({
      pool: {
        query: vi.fn(async () => {
          throw new Error(`FATAL: ${secretMarker}`);
        }),
      } as unknown as Pool,
      config: makeSyntheticConfig(),
      platformClient: makeActivePlatformClient(),
      adapters: makeStubAdapters().adapters,
      enableBackgroundWorkers: false,
      logger: false,
    });

    try {
      await crashingApp.ready();
      const crashRes = await crashingApp.inject({
        method: 'GET',
        url: '/api/v1/locations',
        headers: { cookie: `${SESSION_COOKIE_NAME}=${RAW_TOKEN}` },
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

  it('preserves full runtime behavior for all 5 non-JSON endpoints (multipart upload, Range content stream, ZIP archive stream, polymorphic preview stream, octet-stream chunk upload)', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-file-openapi-nonjson-'));
    const managedRoot = path.join(tmpDir, 'managed');
    const externalRoot = path.join(tmpDir, 'external');
    await fsp.mkdir(externalRoot, { recursive: true });
    const previewSocketPath = path.join(tmpDir, 'preview.sock');

    // Real local Unix-socket mock sidecar server for polymorphic preview testing
    const previewServer = http.createServer((req, res) => {
      req.resume();
      req.once('end', () => {
        if (req.url === '/docx') {
          res.writeHead(200, { 'Content-Type': 'application/pdf' });
          res.end(Buffer.from('%PDF-1.7-MOCK'));
          return;
        }
        if (req.url === '/drawing/dwg') {
          res.writeHead(200, { 'Content-Type': 'application/dxf' });
          res.end(Buffer.from('0\nSECTION\n2\nENTITIES\n0\nEOF\n'));
          return;
        }
        if (req.url === '/worksheet/xlsx') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ sheets: [{ name: 'Sheet1', rows: [['A1', 'B1']] }] }));
          return;
        }
        res.writeHead(415);
        res.end();
      });
    });
    await new Promise<void>((resolve) => previewServer.listen(previewSocketPath, resolve));

    const managed = new ManagedPosixStorageAdapter(managedRoot);
    await managed.ensureReady();
    const externalNas = new MountedDirectoryAdapter(externalRoot, false);

    // Pre-store 3 sample files on real ManagedPosixStorageAdapter for content/archive/preview tests
    const sampleDocxId = 'aaaaaaaa-1111-4111-8111-111111111111';
    const sampleDwgId = 'bbbbbbbb-2222-4222-8222-222222222222';
    const sampleXlsxId = 'cccccccc-3333-4333-8333-333333333333';
    const resumableUploadId = 'dddddddd-4444-4444-8444-444444444444';

    const { Readable } = await import('node:stream');
    const storedDocx = await managed.putStream(Readable.from([Buffer.from('0123456789abcdef')]), 1024);
    const storedDwg = await managed.putStream(Readable.from([Buffer.from('AC1027-MOCK-DWG')]), 1024);
    const storedXlsx = await managed.putStream(Readable.from([Buffer.from('PK-MOCK-XLSX')]), 1024);

    const now = new Date();
    const nodes = new Map<
      string,
      {
        id: string;
        location_id: string;
        parent_id: string | null;
        kind: 'file' | 'folder';
        name: string;
        virtual_path: string;
        storage_key: string;
        external_identity: string | null;
        external_fingerprint: string | null;
        mime_type: string;
        extension: string;
        size_bytes: string;
        sha256: string | null;
        etag: string;
        version: number;
        owner_login: string;
        status: 'active';
        created_at: Date;
        updated_at: Date;
        trashed_at: Date | null;
        location_read_only: boolean;
        location_adapter_kind: string;
        location_category: string;
        membership: null;
        purge_started_at: Date | null;
        is_favorite: boolean;
        tags: never[];
      }
    >();

    const makeNodeRow = (
      id: string,
      name: string,
      ext: string,
      mime: string,
      stored: { storageKey: string; sizeBytes: number; sha256: string | null; etag: string }
    ) => ({
      id,
      location_id: 'space.personal',
      parent_id: null,
      kind: 'file' as const,
      name,
      virtual_path: `/${name}`,
      storage_key: stored.storageKey,
      external_identity: null,
      external_fingerprint: null,
      mime_type: mime,
      extension: ext,
      size_bytes: String(stored.sizeBytes),
      sha256: stored.sha256,
      etag: stored.etag,
      version: 1,
      owner_login: 'alice',
      status: 'active' as const,
      created_at: now,
      updated_at: now,
      trashed_at: null,
      location_read_only: false,
      location_adapter_kind: 'managed_posix',
      location_category: 'personal',
      membership: null,
      purge_started_at: null,
      hidden_by_parent: false,
      directly_shared: false,
      is_favorite: false,
      tags: [],
    });

    nodes.set(sampleDocxId, makeNodeRow(sampleDocxId, 'design.docx', 'docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', storedDocx));
    nodes.set(sampleDwgId, makeNodeRow(sampleDwgId, 'plan.dwg', 'dwg', 'application/acad', storedDwg));
    nodes.set(sampleXlsxId, makeNodeRow(sampleXlsxId, 'budget.xlsx', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', storedXlsx));

    let uploadedBytes = 0;

    const handleSql = async (sql: string, params: unknown[] = []) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('FROM fs_business_sessions') && params[0] === TOKEN_HASH) {
        return { rows: [makeSessionRow()], rowCount: 1 };
      }
      if (sql.includes('SELECT 1 FROM fs_business_sessions')) {
        return { rows: [{ '?column?': 1 }], rowCount: 1 };
      }
      if (sql.includes('FROM fs_locations l')) {
        return {
          rows: [
            {
              id: 'space.personal',
              name: '个人文件',
              category: 'personal',
              mode: 'managed',
              read_only: false,
              adapter_kind: 'managed_posix',
              permission: 'write',
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('SELECT id FROM fs_locations')) {
        return { rows: [{ id: 'space.personal' }], rowCount: 1 };
      }
      if (sql.includes('FROM fs_pending_uploads')) {
        return { rows: [{ '?column?': 1, id: params[0] }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO fs_pending_uploads') || sql.includes('DELETE FROM fs_pending_uploads')) {
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO fs_nodes')) {
        const [id, , , name, virtualPath, storageKey, mimeType, ext, sizeBytes, sha256, etag] = params as [
          string,
          string,
          string | null,
          string,
          string,
          string,
          string,
          string,
          number,
          string,
          string,
        ];
        nodes.set(id, {
          ...makeNodeRow(id, name, ext, mimeType, {
            storageKey,
            sizeBytes,
            sha256,
            etag,
          }),
          virtual_path: virtualPath,
        });
        return { rows: [{ id }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO fs_file_versions') || sql.includes('INSERT INTO fs_audit_events') || sql.includes('INSERT INTO fs_user_recent_resources')) {
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('FROM fs_nodes n') && sql.includes('WHERE n.id = $1')) {
        const node = nodes.get(String(params[0]));
        return { rows: node ? [node] : [], rowCount: node ? 1 : 0 };
      }
      if (sql.includes('FROM fs_nodes n') && sql.includes('WHERE n.id = $2')) {
        const node = nodes.get(String(params[1]));
        return { rows: node ? [node] : [], rowCount: node ? 1 : 0 };
      }
      if (sql.includes('WITH RECURSIVE nodes AS') && sql.includes('ARRAY[name] AS segments')) {
        const ids = (params[0] as string[]) ?? [];
        const matched = ids.map((id) => nodes.get(id)).filter((n): n is NonNullable<typeof n> => Boolean(n));
        return {
          rows: matched.map((n) => ({
            id: n.id,
            kind: n.kind,
            segments: [n.name],
          })),
          rowCount: matched.length,
        };
      }
      if (sql.includes('FROM fs_resumable_uploads')) {
        if (params[0] !== resumableUploadId) return { rows: [], rowCount: 0 };
        return {
          rows: [
            {
              id: resumableUploadId,
              location_id: 'space.personal',
              parent_id: null,
              replace_id: null,
              name: 'chunked.bin',
              mime_type: 'application/octet-stream',
              size_bytes: '12',
              uploaded_bytes: String(uploadedBytes),
              completed_node_id: null,
              publish_token: null,
              publish_until: null,
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('UPDATE fs_resumable_uploads SET uploaded_bytes')) {
        uploadedBytes = Number(params[1]);
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    };

    const mockClient = {
      query: vi.fn(handleSql),
      release: vi.fn(),
    };
    const mockPool = {
      query: vi.fn(handleSql),
      connect: vi.fn(async () => mockClient),
    } as unknown as Pool;

    const app = await buildApp({
      pool: mockPool,
      config: makeSyntheticConfig({
        managedStorageRoot: managedRoot,
        externalNasRoot: externalRoot,
        officePreviewSocket: previewSocketPath,
        maxUploadBytes: 1024 * 1024,
      }),
      platformClient: makeActivePlatformClient(),
      adapters: { managed, externalNas },
      enableBackgroundWorkers: false,
      logger: false,
    });

    try {
      await app.ready();
      const headers = makeAuthHeaders();

      // 1. POST /api/v1/files/upload (multipart/form-data -> 201 JSON)
      const boundary = 'openapi-nonjson-boundary';
      const uploadRes = await app.inject({
        method: 'POST',
        url: '/api/v1/files/upload?locationId=space.personal',
        headers: {
          ...headers,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        payload: [
          `--${boundary}`,
          'Content-Disposition: form-data; name="file"; filename="hello.txt"',
          'Content-Type: text/plain',
          '',
          'hello multipart world',
          `--${boundary}--`,
          '',
        ].join('\r\n'),
      });
      expect(uploadRes.statusCode, uploadRes.body).toBe(201);
      expect(uploadRes.json().node).toMatchObject({
        name: 'hello.txt',
        sizeBytes: 21,
      });

      // 2. GET /api/v1/files/:id/content (200 full + 206 Range + 416 invalid Range)
      const fullContent = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${sampleDocxId}/content?download=1&recordRecent=0`,
        headers: { cookie: headers.cookie },
      });
      expect(fullContent.statusCode).toBe(200);
      expect(fullContent.headers['content-type']).toBe('application/octet-stream');
      expect(fullContent.headers['accept-ranges']).toBe('bytes');
      expect(fullContent.headers['etag']).toBe(storedDocx.etag);
      expect(fullContent.body).toBe('0123456789abcdef');

      const partialContent = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${sampleDocxId}/content?download=1&recordRecent=0`,
        headers: { cookie: headers.cookie, range: 'bytes=0-4' },
      });
      expect(partialContent.statusCode).toBe(206);
      expect(partialContent.headers['content-range']).toBe('bytes 0-4/16');
      expect(partialContent.body).toBe('01234');

      const invalidRange = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${sampleDocxId}/content?download=1&recordRecent=0`,
        headers: { cookie: headers.cookie, range: 'bytes=100-200' },
      });
      expect(invalidRange.statusCode).toBe(416);
      expect(ApiErrorEnvelopeSchema.parse(invalidRange.json()).error.code).toBe('INVALID_RANGE');

      // 3. GET /api/v1/files/archive (streaming application/zip)
      const zipRes = await app.inject({
        method: 'GET',
        url: `/api/v1/files/archive?ids=${sampleDocxId}`,
        headers: { cookie: headers.cookie },
      });
      expect(zipRes.statusCode).toBe(200);
      expect(zipRes.headers['content-type']).toBe('application/zip');
      expect(zipRes.headers['content-disposition']).toContain('SWHI-Files.zip');
      expect(zipRes.rawPayload.subarray(0, 2).toString('utf8')).toBe('PK');
      expect(zipRes.rawPayload.includes(Buffer.from('design.docx'))).toBe(true);

      // 4. GET /api/v1/files/:id/preview/:representation (polymorphic pdf / dxf / json streams)
      const pdfPreview = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${sampleDocxId}/preview/office`,
        headers: { cookie: headers.cookie },
      });
      expect(pdfPreview.statusCode, pdfPreview.body).toBe(200);
      expect(pdfPreview.headers['content-type']).toBe('application/pdf');
      expect(pdfPreview.body).toBe('%PDF-1.7-MOCK');

      const dxfPreview = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${sampleDwgId}/preview/drawing`,
        headers: { cookie: headers.cookie },
      });
      expect(dxfPreview.statusCode, dxfPreview.body).toBe(200);
      expect(dxfPreview.headers['content-type']).toBe('application/dxf');
      expect(dxfPreview.body).toContain('SECTION');

      const sheetPreview = await app.inject({
        method: 'GET',
        url: `/api/v1/files/${sampleXlsxId}/preview/worksheet`,
        headers: { cookie: headers.cookie },
      });
      expect(sheetPreview.statusCode, sheetPreview.body).toBe(200);
      expect(sheetPreview.headers['content-type']).toContain('application/json');
      expect(sheetPreview.json()).toEqual({ sheets: [{ name: 'Sheet1', rows: [['A1', 'B1']] }] });

      // 5. PATCH /api/v1/uploads/:id (raw application/octet-stream Buffer -> 200 JSON { offset })
      const chunkRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/uploads/${resumableUploadId}?offset=0`,
        headers: {
          ...headers,
          'content-type': 'application/octet-stream',
        },
        payload: Buffer.from('chunk1'),
      });
      expect(chunkRes.statusCode, chunkRes.body).toBe(200);
      expect(chunkRes.json()).toEqual({ offset: 6 });

      // Oversized multipart upload hits 413 PAYLOAD_TOO_LARGE standard envelope
      const smallLimitApp = await buildApp({
        pool: mockPool,
        config: makeSyntheticConfig({
          managedStorageRoot: managedRoot,
          externalNasRoot: externalRoot,
          maxUploadBytes: 8,
        }),
        platformClient: makeActivePlatformClient(),
        adapters: { managed, externalNas },
        enableBackgroundWorkers: false,
        logger: false,
      });
      try {
        await smallLimitApp.ready();
        const tooBig = await smallLimitApp.inject({
          method: 'POST',
          url: '/api/v1/files/upload?locationId=space.personal',
          headers: {
            ...headers,
            'content-type': `multipart/form-data; boundary=${boundary}`,
          },
          payload: [
            `--${boundary}`,
            'Content-Disposition: form-data; name="file"; filename="big.bin"',
            'Content-Type: application/octet-stream',
            '',
            '0123456789abcdef',
            `--${boundary}--`,
            '',
          ].join('\r\n'),
        });
        expect(tooBig.statusCode).toBe(413);
        expect(ApiErrorEnvelopeSchema.parse(tooBig.json()).error.code).toBe('PAYLOAD_TOO_LARGE');
      } finally {
        await smallLimitApp.close();
      }
    } finally {
      await app.close();
      await new Promise<void>((resolve) => previewServer.close(() => resolve()));
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
