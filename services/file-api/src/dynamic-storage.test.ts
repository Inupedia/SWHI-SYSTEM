import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { loadFileApiConfig, type FileApiConfig } from './config/env.js';
import {
  runWithStorageActorContext,
  UpstreamOssTokenResolver,
} from './storage/actor-context.js';
import { DynamicManagedStorageAdapter } from './storage/dynamic-managed-adapter.js';
import { assertSafeStorageHost, assertSafeStorageUrl } from './storage/endpoint-guard.js';
import { assertStorageQuotaAvailable } from './storage/quota.js';
import { extractWgOssId, parseSafeInt64Json, WgOssStorageAdapter } from './storage/wg-oss-adapter.js';

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe('Dynamic storage switching, WgOssStorageAdapter, and SSRF endpoint guard', () => {
  it('enforces SSRF guards on NAS and S3 endpoints while allowing valid intranet hosts', () => {
    expect(assertSafeStorageUrl('http://10.20.148.86:5000/', '群晖')).toBe(
      'http://10.20.148.86:5000'
    );
    expect(assertSafeStorageHost('10.20.148.86', 'SMB')).toBe('10.20.148.86');

    expect(() => assertSafeStorageUrl('http://127.0.0.1:9000', 'S3')).toThrow();
    expect(() => assertSafeStorageUrl('http://[::ffff:127.0.0.1]:3001', 'S3')).toThrow();
    expect(() => assertSafeStorageUrl('http://[::ffff:169.254.169.254]/latest', 'S3')).toThrow();
    expect(() => assertSafeStorageUrl('http://[fe90::1]:5000', '群晖')).toThrow();
    expect(() => assertSafeStorageUrl('http://169.254.169.254/latest', 'S3')).toThrow();
    expect(() => assertSafeStorageUrl('http://platform-api:3001', 'S3')).toThrow();
    expect(() => assertSafeStorageUrl('http://proxy:8080', 'S3')).toThrow();
    expect(() => assertSafeStorageUrl('http://user:pass@10.20.148.86:5000', '群晖')).toThrow();
    expect(() => assertSafeStorageHost('127.1', 'SMB')).toThrow();
    expect(() => assertSafeStorageHost('0x7f000001', 'SMB')).toThrow();
    expect(() => assertSafeStorageHost('0:0:0:0:0:0:0:1', 'SMB')).toThrow();
    expect(() => assertSafeStorageHost('::ffff:127.0.0.1', 'SMB')).toThrow();
    expect(() => assertSafeStorageHost('fe90::1', 'SMB')).toThrow();
    expect(() => assertSafeStorageHost('postgres', 'SMB')).toThrow();
    expect(() => assertSafeStorageHost('localhost', 'SMB')).toThrow();
  });

  it('preserves 19-digit Snowflake ossId precision and supports full + Range streaming via WgOssStorageAdapter', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-wg-oss-test-'));
    const snowflakeId = '1899876543210987654';
    const rawJson = `{"code":200,"msg":"ok","data":{"ossId":${snowflakeId},"fileName":"报告.pdf"}}`;
    const parsed = parseSafeInt64Json(rawJson) as { data: { ossId: string } };
    expect(parsed.data.ossId).toBe(snowflakeId);

    const pdfContent = Buffer.from('%PDF-1.7-HELLO-WORLD-ENGINEERING-SPEC');
    let uploadedFilename = '';

    const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/resource/oss/upload')) {
        const form = init?.body as FormData;
        const file = form.get('file') as File;
        uploadedFilename = file.name;
        return new Response(rawJson, {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/resource/oss/listByIds/')) {
        return new Response(
          `{"code":200,"data":[{"ossId":${snowflakeId},"fileSize":"${pdfContent.byteLength}"}]}`,
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes(`/resource/oss/download/${snowflakeId}`)) {
        // Simulate upstream ignoring Range and returning 200 full stream so adapter slices cleanly
        return new Response(pdfContent, {
          status: 200,
          headers: {
            'content-type': 'application/octet-stream',
            'content-disposition': 'attachment; filename="report.pdf"',
            'content-length': String(pdfContent.byteLength),
          },
        });
      }
      return new Response('not found', { status: 404 });
    }) as unknown as typeof fetch;

    const tokens = new UpstreamOssTokenResolver({
      redeemLaunchTicket: async () => null,
      checkBusinessSessionStatus: async () => ({
        status: 'active',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
      getUserUpstreamToken: async () => ({
        ok: true,
        accessToken: 'ent-jwt-token',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        enterpriseRealm: 'http://10.20.124.11:30030/wg-api',
      }),
    });

    const adapter = new WgOssStorageAdapter(
      {
        baseUrl: 'http://10.20.124.11:30030/wg-api',
        resourceBaseUrl: 'http://10.20.124.11:30030/wg-api',
        appId: 'swhi-app',
        timeoutMs: 5000,
      },
      tokens,
      undefined,
      { tempDir: tmpDir, fetchImpl: fakeFetch }
    );

    try {
      await runWithStorageActorContext(
        { userId: '33333333-3333-4333-8333-333333333333', uploadFileName: '水工设计说明.pdf' },
        async () => {
          const stored = await adapter.putBuffer(pdfContent);
          expect(stored.storageKey).toBe(`wg-oss/${snowflakeId}`);
          expect(extractWgOssId(stored.storageKey)).toBe(snowflakeId);
          expect(uploadedFilename).toBe('水工设计说明.pdf');

          const rangeRead = await adapter.openReadStream(stored.storageKey, { start: 9, end: 19 });
          expect(rangeRead.isPartial).toBe(true);
          expect(rangeRead.totalSize).toBe(pdfContent.byteLength);
          const slice = await streamToBuffer(rangeRead.stream);
          expect(slice.toString('utf8')).toBe('HELLO-WORLD');

          // Multipart completion also preserves uploadFileName into wg-api
          setUploadName: {
            const init = await adapter.initMultipartUpload('up-mp-1', 'obj-mp-1');
            const part = await adapter.uploadPartStream({
              uploadId: 'up-mp-1',
              storageKey: init.storageKey,
              storageUploadId: init.storageUploadId,
              partIndex: 1,
              source: Readable.from(pdfContent),
              maxBytes: 1024 * 1024,
            });
            const mpStored = await adapter.completeMultipartUpload({
              uploadId: 'up-mp-1',
              objectId: 'obj-mp-1',
              storageKey: init.storageKey,
              storageUploadId: init.storageUploadId,
              parts: [
                {
                  partIndex: 1,
                  sizeBytes: part.sizeBytes,
                  sha256: part.sha256,
                  etag: part.etag,
                  tempKey: part.tempKey,
                },
              ],
              totalSize: pdfContent.byteLength,
            });
            expect(mpStored.storageKey).toBe(`wg-oss/${snowflakeId}`);
            expect(uploadedFilename).toBe('水工设计说明.pdf');
            break setUploadName;
          }
        }
      );
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('defaults to wg_oss when enterprise gateway is configured and preserves POSIX file reads across hot switches', async () => {
    const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-dyn-storage-'));
    const persistedRows: unknown[][] = [];
    const mockPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('INSERT INTO fs_storage_settings') && params) {
          persistedRows.push(params);
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const cfg = {
      serviceSecret: 's'.repeat(40),
      managedStorageRoot: tmpRoot,
      managedBackend: 'wg_oss',
      enterprise: {
        baseUrl: 'http://10.20.124.11:30030/wg-api',
        resourceBaseUrl: 'http://10.20.124.11:30030/wg-api',
        timeoutMs: 5000,
      },
    } as FileApiConfig;

    const tokens = new UpstreamOssTokenResolver({
      redeemLaunchTicket: async () => null,
      checkBusinessSessionStatus: async () => ({
        status: 'active',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    });

    const dynamic = new DynamicManagedStorageAdapter(cfg, mockPool, tokens);
    await dynamic.ensureReady();
    expect(dynamic.backendKind).toBe('wg_oss');

    // Switch to posix, write a local file, then switch back to wg_oss and confirm the POSIX file remains readable
    await dynamic.updateBackendSettings({ activeBackend: 'posix' });
    expect(dynamic.backendKind).toBe('posix');
    const localObj = await dynamic.putBuffer(Buffer.from('legacy-posix-bytes'));
    expect(localObj.storageKey.startsWith('objects/')).toBe(true);

    await dynamic.updateBackendSettings({ activeBackend: 'wg_oss' });
    expect(dynamic.backendKind).toBe('wg_oss');
    const st = await dynamic.stat(localObj.storageKey);
    expect(st.exists).toBe(true);
    const readRes = await dynamic.openReadStream(localObj.storageKey);
    expect((await streamToBuffer(readRes.stream)).toString('utf8')).toBe('legacy-posix-bytes');
    expect(persistedRows.length).toBe(2);

    await fsp.rm(tmpRoot, { recursive: true, force: true });
  });

  it('stages wg_oss multipart uploads under persistent managedStorageRoot/tmp/wg-oss, retains parts on transient 502 for retry, and maps 413 cleanly', async () => {
    const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-wg-persistent-stage-'));
    const staleTmp = path.join(tmpRoot, 'tmp', 'wg-oss', 'stage-stale123.tmp');
    await fsp.mkdir(path.dirname(staleTmp), { recursive: true });
    await fsp.writeFile(staleTmp, 'stale');
    const oldTime = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await fsp.utimes(staleTmp, oldTime, oldTime);

    let mode: '502' | '413' | '200' = '502';
    const fakeFetch = vi.fn(async () => {
      if (mode === '502') {
        return new Response('bad gateway', { status: 502 });
      }
      if (mode === '413') {
        return new Response('<html>413 Request Entity Too Large</html>', { status: 413 });
      }
      return new Response('{"code":200,"data":{"ossId":1900000000000000001}}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    const tokens = new UpstreamOssTokenResolver({
      redeemLaunchTicket: async () => null,
      checkBusinessSessionStatus: async () => ({
        status: 'active',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
      getUserUpstreamToken: async () => ({
        ok: true,
        accessToken: 'ent-jwt-token',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        enterpriseRealm: 'wg',
      }),
    });

    const adapter = new WgOssStorageAdapter(
      {
        baseUrl: 'http://10.20.124.11:30030/wg-api',
        resourceBaseUrl: 'http://10.20.124.11:30030/wg-api',
        timeoutMs: 5000,
      },
      tokens,
      undefined,
      { tempDir: path.join(tmpRoot, 'tmp', 'wg-oss'), fetchImpl: fakeFetch }
    );

    try {
      await adapter.ensureReady();
      await expect(fsp.stat(staleTmp)).rejects.toThrow();

      await runWithStorageActorContext(
        { userId: '33333333-3333-4333-8333-333333333333', uploadFileName: '大坝图纸.dwg' },
        async () => {
          const payload = Buffer.from('DWG-BINARY-CONTENT-123456');
          const init = await adapter.initMultipartUpload('up-retry-1', 'obj-retry-1');
          const part = await adapter.uploadPartStream({
            uploadId: 'up-retry-1',
            storageKey: init.storageKey,
            storageUploadId: init.storageUploadId,
            partIndex: 0,
            source: Readable.from(payload),
            maxBytes: 1024 * 1024,
          });
          expect(part.tempKey?.startsWith(path.join(tmpRoot, 'tmp', 'wg-oss'))).toBe(true);

          const completeInput = {
            uploadId: 'up-retry-1',
            objectId: 'obj-retry-1',
            storageKey: init.storageKey,
            storageUploadId: init.storageUploadId,
            parts: [
              {
                partIndex: 0,
                sizeBytes: part.sizeBytes,
                sha256: part.sha256,
                etag: part.etag,
                tempKey: part.tempKey,
              },
            ],
            totalSize: payload.byteLength,
          };

          // 1. Transient 502 removes assembled.bin immediately, but preserves uploaded parts for retry
          await expect(adapter.completeMultipartUpload(completeInput)).rejects.toMatchObject({
            statusCode: 502,
          });
          await expect(
            fsp.stat(path.join(tmpRoot, 'tmp', 'wg-oss', 'multipart', 'up-retry-1', 'assembled.bin'))
          ).rejects.toThrow();
          expect(
            await adapter.verifyMultipartPartsPresent('up-retry-1', init.storageKey, init.storageUploadId, completeInput.parts)
          ).toBe(true);

          // 2. Upstream Nginx 413 maps cleanly to 413 PAYLOAD_TOO_LARGE
          mode = '413';
          await expect(adapter.completeMultipartUpload(completeInput)).rejects.toMatchObject({
            code: 'PAYLOAD_TOO_LARGE',
            statusCode: 413,
          });

          // 3. Subsequent retry succeeds without re-uploading parts and cleans up multipart directory
          mode = '200';
          const completed = await adapter.completeMultipartUpload(completeInput);
          expect(completed.storageKey).toBe('wg-oss/1900000000000000001');
          await expect(
            fsp.stat(path.join(tmpRoot, 'tmp', 'wg-oss', 'multipart', 'up-retry-1'))
          ).rejects.toThrow();
        }
      );
    } finally {
      await fsp.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('applies 512 MiB default upload cap on wg_oss, 50 GiB default personal quota, and enforces quota limits', async () => {
    const prevEnv = { ...process.env };
    try {
      process.env.SWHI_AUDIENCE_ORIGIN = 'http://127.0.0.1:3083';
      process.env.DATABASE_URL = 'postgresql://u:p@127.0.0.1:5432/swhi_files_test';
      process.env.PLATFORM_API_INTERNAL_URL = 'http://127.0.0.1:3001';
      process.env.SWHI_SERVICE_SECRET = 's'.repeat(40);
      process.env.PROVIDER_TOKEN = 'p'.repeat(32);
      process.env.ENTERPRISE_BASE_URL = 'http://10.20.124.11:30030/wg-api';
      delete process.env.FILE_MANAGED_BACKEND;
      delete process.env.MAX_UPLOAD_BYTES;
      delete process.env.PERSONAL_STORAGE_QUOTA_BYTES;

      const wgCfg = loadFileApiConfig();
      expect(wgCfg.managedBackend).toBe('wg_oss');
      expect(wgCfg.maxUploadBytes).toBe(512 * 1024 * 1024);
      expect(wgCfg.personalQuotaBytes).toBe(50 * 1024 * 1024 * 1024);
    } finally {
      process.env = prevEnv;
    }

    const fakeDb = {
      query: vi.fn(async () => ({ rows: [{ used_bytes: String(95 * 1024 * 1024) }] })),
    };

    await expect(
      assertStorageQuotaAvailable(
        fakeDb,
        { personalQuotaBytes: 100 * 1024 * 1024 },
        {
          locationId: 'space.personal',
          locationCategory: 'personal',
          ownerUserId: '33333333-3333-4333-8333-333333333333',
          incomingBytes: 10 * 1024 * 1024,
        }
      )
    ).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
      statusCode: 413,
    });

    // Within quota passes cleanly
    await expect(
      assertStorageQuotaAvailable(
        fakeDb,
        { personalQuotaBytes: 100 * 1024 * 1024 },
        {
          locationId: 'space.personal',
          locationCategory: 'personal',
          ownerUserId: '33333333-3333-4333-8333-333333333333',
          incomingBytes: 4 * 1024 * 1024,
        }
      )
    ).resolves.toBeUndefined();
  });

  it('prioritizes built-in Primary S3 (9000) as default over wg_oss and isolates custom department S3 from overwriting Primary S3', async () => {
    const prevEnv = { ...process.env };
    try {
      process.env.SWHI_AUDIENCE_ORIGIN = 'http://127.0.0.1:3083';
      process.env.DATABASE_URL = 'postgresql://u:p@127.0.0.1:5432/swhi_files_test';
      process.env.PLATFORM_API_INTERNAL_URL = 'http://127.0.0.1:3001';
      process.env.SWHI_SERVICE_SECRET = 's'.repeat(40);
      process.env.PROVIDER_TOKEN = 'p'.repeat(32);
      process.env.ENTERPRISE_BASE_URL = 'http://10.20.124.11:30030/wg-api';
      process.env.S3_ENDPOINT = 'http://10.20.124.11:9000';
      process.env.S3_BUCKET = 'swhi-files';
      process.env.S3_REGION = 'us-east-1';
      process.env.S3_ACCESS_KEY_ID = 'swhi_files_svc';
      process.env.S3_SECRET_ACCESS_KEY = 'secret-primary-key';
      delete process.env.FILE_MANAGED_BACKEND;
      delete process.env.MAX_UPLOAD_BYTES;

      const cfg = loadFileApiConfig();
      expect(cfg.managedBackend).toBe('s3');
      expect(cfg.maxUploadBytes).toBe(5 * 1024 * 1024 * 1024);
      expect(cfg.s3?.endpoint).toBe('http://10.20.124.11:9000');
      expect(cfg.s3?.bucket).toBe('swhi-files');
    } finally {
      process.env = prevEnv;
    }

    const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-primary-s3-'));
    try {
      const mockPool = { query: vi.fn(async () => ({ rows: [] })) } as unknown as Pool;
      const tokens = new UpstreamOssTokenResolver({
        redeemLaunchTicket: async () => null,
        checkBusinessSessionStatus: async () => ({
          status: 'active',
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        }),
      });
      const dynamic = new DynamicManagedStorageAdapter(
        {
          serviceSecret: 's'.repeat(40),
          managedStorageRoot: tmpRoot,
          managedBackend: 's3',
          s3: {
            endpoint: 'http://10.20.124.11:9000',
            bucket: 'swhi-files',
            region: 'us-east-1',
            accessKeyId: 'swhi_files_svc',
            secretAccessKey: 'secret-primary-key',
            forcePathStyle: true,
          },
          enterprise: {
            baseUrl: 'http://10.20.124.11:30030/wg-api',
            resourceBaseUrl: 'http://10.20.124.11:30030/wg-api',
            timeoutMs: 5000,
          },
        } as FileApiConfig,
        mockPool,
        tokens
      );

      const snap = dynamic.getBackendConfigSnapshot();
      expect(snap.primaryS3Configured).toBe(true);
      expect(snap.primaryS3EndpointHost).toBe('10.20.124.11:9000');
      expect(snap.primaryS3Bucket).toBe('swhi-files');
      expect(snap.activeS3Profile).toBe('primary');
      expect(snap.s3Configured).toBe(false);

      // Guardrail: entering primary 9000 endpoint+bucket into custom department S3 slot is blocked
      await expect(
        dynamic.testCandidateBackend({
          activeBackend: 's3',
          s3Profile: 'custom',
          s3: {
            endpoint: 'http://10.20.124.11:9000',
            bucket: 'swhi-files',
            region: 'us-east-1',
            accessKeyId: 'dup_key',
            secretAccessKey: 'dup_secret',
            forcePathStyle: true,
          },
        })
      ).rejects.toMatchObject({ statusCode: 400 });
    } finally {
      await fsp.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
