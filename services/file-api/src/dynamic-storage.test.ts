import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import type { FileApiConfig } from './config/env.js';
import {
  runWithStorageActorContext,
  UpstreamOssTokenResolver,
} from './storage/actor-context.js';
import { DynamicManagedStorageAdapter } from './storage/dynamic-managed-adapter.js';
import { assertSafeStorageHost, assertSafeStorageUrl } from './storage/endpoint-guard.js';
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
});
