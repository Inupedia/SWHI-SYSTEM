import { createHash } from 'node:crypto';
import http from 'node:http';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadFileApiConfig } from '../config/env.js';
import { createStorageRegistry } from './registry.js';
import { StorageError } from './adapter.js';
import { S3StorageAdapter } from './s3-adapter.js';
import { signS3Request } from './s3-signing.js';

interface StoredStubObject {
  body: Buffer;
  contentType: string;
  etag: string;
  lastModified: string;
}

interface MultipartStubState {
  key: string;
  contentType: string;
  parts: Map<number, { body: Buffer; etag: string }>;
}

async function readIncomingBody(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe('S3StorageAdapter (SigV4, streaming, Range 206/416, Multipart, fail-closed config)', () => {
  const BUCKET = 'swhi-files-bucket';
  const REGION = 'us-east-1';
  const ACCESS_KEY = 'SWHI_TEST_ACCESS_KEY';
  const SECRET_KEY = 'SWHI_TEST_SECRET_KEY_VALUE_123456';

  const objects = new Map<string, StoredStubObject>();
  const multiparts = new Map<string, MultipartStubState>();
  const abortedUploadIds = new Set<string>();
  const seenAuthHeaders: string[] = [];
  let uploadSeq = 0;

  let server: http.Server;
  let endpoint: string;

  beforeAll(async () => {
    server = http.createServer(async (req, res) => {
      const auth = req.headers.authorization;
      if (typeof auth === 'string') seenAuthHeaders.push(auth);

      // Verify SigV4 authorization header format on every request
      if (!auth || !auth.startsWith(`AWS4-HMAC-SHA256 Credential=${ACCESS_KEY}/`) || !req.headers['x-amz-date'] || !req.headers['x-amz-content-sha256']) {
        res.statusCode = 403;
        res.end('<Error><Code>AccessDenied</Code></Error>');
        return;
      }

      const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
      const segments = url.pathname.replace(/^\/+/, '').split('/').filter(Boolean).map(decodeURIComponent);
      const bucket = segments[0];
      const key = segments.slice(1).join('/');

      if (bucket !== BUCKET) {
        res.statusCode = 404;
        res.end('<Error><Code>NoSuchBucket</Code></Error>');
        return;
      }

      // HEAD Bucket (health probe)
      if (req.method === 'HEAD' && !key) {
        res.statusCode = 200;
        res.end();
        return;
      }

      // CreateMultipartUpload: POST /bucket/key?uploads=
      if (req.method === 'POST' && url.searchParams.has('uploads')) {
        uploadSeq += 1;
        const uploadId = `mpu-${uploadSeq}`;
        multiparts.set(uploadId, {
          key,
          contentType: String(req.headers['content-type'] || 'application/octet-stream'),
          parts: new Map(),
        });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/xml');
        res.end(`<InitiateMultipartUploadResult><Bucket>${BUCKET}</Bucket><Key>${key}</Key><UploadId>${uploadId}</UploadId></InitiateMultipartUploadResult>`);
        return;
      }

      // UploadPart: PUT /bucket/key?partNumber=N&uploadId=ID
      if (req.method === 'PUT' && url.searchParams.has('uploadId') && url.searchParams.has('partNumber')) {
        const uploadId = url.searchParams.get('uploadId')!;
        const partNumber = Number(url.searchParams.get('partNumber'));
        const state = multiparts.get(uploadId);
        if (!state || state.key !== key) {
          res.statusCode = 404;
          res.end('<Error><Code>NoSuchUpload</Code></Error>');
          return;
        }
        const body = await readIncomingBody(req);
        const etag = `"${createHash('md5').update(body).digest('hex')}"`;
        state.parts.set(partNumber, { body, etag });
        res.statusCode = 200;
        res.setHeader('ETag', etag);
        res.end();
        return;
      }

      // CompleteMultipartUpload: POST /bucket/key?uploadId=ID
      if (req.method === 'POST' && url.searchParams.has('uploadId')) {
        const uploadId = url.searchParams.get('uploadId')!;
        const state = multiparts.get(uploadId);
        if (!state || state.key !== key) {
          res.statusCode = 404;
          res.end('<Error><Code>NoSuchUpload</Code></Error>');
          return;
        }
        const xml = (await readIncomingBody(req)).toString('utf8');
        const matches = [...xml.matchAll(/<PartNumber>(\d+)<\/PartNumber>\s*<ETag>([^<]+)<\/ETag>/g)];
        const orderedBuffers: Buffer[] = [];
        for (const match of matches) {
          const pn = Number(match[1]);
          const part = state.parts.get(pn);
          if (!part) {
            res.statusCode = 400;
            res.end('<Error><Code>InvalidPart</Code></Error>');
            return;
          }
          orderedBuffers.push(part.body);
        }
        const combined = Buffer.concat(orderedBuffers);
        const etag = `"${createHash('md5').update(combined).digest('hex')}-${matches.length}"`;
        objects.set(key, {
          body: combined,
          contentType: state.contentType,
          etag,
          lastModified: new Date().toUTCString(),
        });
        multiparts.delete(uploadId);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/xml');
        res.setHeader('ETag', etag);
        res.end(`<CompleteMultipartUploadResult><Bucket>${BUCKET}</Bucket><Key>${key}</Key><ETag>${etag}</ETag></CompleteMultipartUploadResult>`);
        return;
      }

      // AbortMultipartUpload: DELETE /bucket/key?uploadId=ID
      if (req.method === 'DELETE' && url.searchParams.has('uploadId')) {
        const uploadId = url.searchParams.get('uploadId')!;
        multiparts.delete(uploadId);
        abortedUploadIds.add(uploadId);
        res.statusCode = 204;
        res.end();
        return;
      }

      // PUT Object
      if (req.method === 'PUT' && key) {
        const body = await readIncomingBody(req);
        const etag = `"${createHash('md5').update(body).digest('hex')}"`;
        objects.set(key, {
          body,
          contentType: String(req.headers['content-type'] || 'application/octet-stream'),
          etag,
          lastModified: new Date().toUTCString(),
        });
        res.statusCode = 200;
        res.setHeader('ETag', etag);
        res.end();
        return;
      }

      // HEAD Object
      if (req.method === 'HEAD' && key) {
        const obj = objects.get(key);
        if (!obj) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Length', String(obj.body.byteLength));
        res.setHeader('ETag', obj.etag);
        res.setHeader('Last-Modified', obj.lastModified);
        res.end();
        return;
      }

      // GET Object (with RFC 9110 Range 206 / 416)
      if (req.method === 'GET' && key) {
        const obj = objects.get(key);
        if (!obj) {
          res.statusCode = 404;
          res.end('<Error><Code>NoSuchKey</Code></Error>');
          return;
        }
        const rangeHeader = req.headers.range;
        if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
          const [rawStart, rawEnd] = rangeHeader.slice('bytes='.length).split('-');
          const start = Number(rawStart);
          const end = rawEnd ? Math.min(Number(rawEnd), obj.body.byteLength - 1) : obj.body.byteLength - 1;
          if (!Number.isFinite(start) || start < 0 || start >= obj.body.byteLength || end < start) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${obj.body.byteLength}`);
            res.end();
            return;
          }
          const slice = obj.body.subarray(start, end + 1);
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${obj.body.byteLength}`);
          res.setHeader('Content-Length', String(slice.byteLength));
          res.setHeader('ETag', obj.etag);
          res.end(slice);
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Length', String(obj.body.byteLength));
        res.setHeader('ETag', obj.etag);
        res.end(obj.body);
        return;
      }

      // DELETE Object
      if (req.method === 'DELETE' && key) {
        objects.delete(key);
        res.statusCode = 204;
        res.end();
        return;
      }

      res.statusCode = 405;
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind S3 stub server');
    endpoint = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  });

  it('produces deterministic AWS SigV4 signatures with canonical headers and query sorting', () => {
    const signed = signS3Request({
      method: 'PUT',
      endpoint: 'http://minio.internal:9000',
      bucket: 'swhi-files',
      region: 'cn-east-1',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      forcePathStyle: true,
      key: 'objects/ab/file name+1.pdf',
      query: { uploadId: 'u-1', partNumber: '2' },
      headers: { 'content-type': 'application/octet-stream' },
      payloadHash: 'UNSIGNED-PAYLOAD',
      now: new Date('2026-12-17T08:00:00.000Z'),
    });

    expect(signed.url).toBe(
      'http://minio.internal:9000/swhi-files/objects/ab/file%20name%2B1.pdf?partNumber=2&uploadId=u-1'
    );
    expect(signed.headers['x-amz-date']).toBe('20261217T080000Z');
    expect(signed.headers['x-amz-content-sha256']).toBe('UNSIGNED-PAYLOAD');
    expect(signed.headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20261217\/cn-east-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/
    );
  });

  it('supports health probe, putBuffer, putStream, stat, Range 206/416, 404 mapping, and deleteObject', async () => {
    const adapter = new S3StorageAdapter({
      endpoint,
      bucket: BUCKET,
      region: REGION,
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      forcePathStyle: true,
    });

    expect(await adapter.health()).toEqual({ status: 'online', backing: 's3' });

    // putStream (small single PUT)
    const payload = Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz');
    const stored = await adapter.putStream(Readable.from([payload.subarray(0, 10), payload.subarray(10)]), 1024);
    expect(stored.sizeBytes).toBe(payload.byteLength);
    expect(stored.sha256).toBe(createHash('sha256').update(payload).digest('hex'));

    // stat existing and missing
    const st = await adapter.stat(stored.storageKey);
    expect(st.exists).toBe(true);
    expect(st.sizeBytes).toBe(payload.byteLength);

    const missingStat = await adapter.stat('objects/00/does-not-exist');
    expect(missingStat.exists).toBe(false);

    // full read stream
    const full = await adapter.openReadStream(stored.storageKey);
    expect(full.isPartial).toBe(false);
    expect(full.totalSize).toBe(payload.byteLength);
    expect((await streamToBuffer(full.stream)).equals(payload)).toBe(true);

    // Range 206
    const partial = await adapter.openReadStream(stored.storageKey, { start: 10, end: 15 });
    expect(partial.isPartial).toBe(true);
    expect(partial.start).toBe(10);
    expect(partial.end).toBe(15);
    expect(partial.totalSize).toBe(payload.byteLength);
    expect((await streamToBuffer(partial.stream)).toString('utf8')).toBe('abcdef');

    // Invalid Range 416
    await expect(
      adapter.openReadStream(stored.storageKey, { start: 9999, end: 10010 })
    ).rejects.toMatchObject({ code: 'INVALID_RANGE', statusCode: 416 });

    // 404 mapping on openReadStream
    await expect(adapter.openReadStream('objects/00/missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      statusCode: 404,
    });

    // deleteObject & verify gone
    await adapter.deleteObject(stored.storageKey);
    expect((await adapter.stat(stored.storageKey)).exists).toBe(false);
    // idempotent delete
    await expect(adapter.deleteObject(stored.storageKey)).resolves.toBeUndefined();
    expect(seenAuthHeaders.length).toBeGreaterThan(5);
  });

  it('supports parallel multipart upload, completion, and abort cleanly', async () => {
    const adapter = new S3StorageAdapter({
      endpoint,
      bucket: BUCKET,
      region: REGION,
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      forcePathStyle: true,
    });

    const part0 = Buffer.alloc(64 * 1024, 0x41);
    const part1 = Buffer.alloc(64 * 1024, 0x42);
    const part2 = Buffer.from('final-tail-bytes-2026');
    const expectedAll = Buffer.concat([part0, part1, part2]);

    const { storageUploadId, storageKey } = await adapter.initMultipartUpload(
      'upload-session-1',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'application/octet-stream'
    );
    expect(storageUploadId).toBeTruthy();

    // Upload parts concurrently out of order
    const [res2, res0, res1] = await Promise.all([
      adapter.uploadPartStream({
        uploadId: 'upload-session-1',
        storageKey,
        storageUploadId,
        partIndex: 2,
        source: Readable.from([part2]),
        maxBytes: 1024 * 1024,
        expectedSize: part2.byteLength,
      }),
      adapter.uploadPartStream({
        uploadId: 'upload-session-1',
        storageKey,
        storageUploadId,
        partIndex: 0,
        source: Readable.from([part0.subarray(0, 16384), part0.subarray(16384)]),
        maxBytes: 1024 * 1024,
        expectedSize: part0.byteLength,
      }),
      adapter.uploadPartStream({
        uploadId: 'upload-session-1',
        storageKey,
        storageUploadId,
        partIndex: 1,
        source: Readable.from([part1]),
        maxBytes: 1024 * 1024,
        expectedSize: part1.byteLength,
      }),
    ]);

    const completed = await adapter.completeMultipartUpload({
      uploadId: 'upload-session-1',
      objectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      storageKey,
      storageUploadId,
      parts: [
        { partIndex: 2, ...res2 },
        { partIndex: 0, ...res0 },
        { partIndex: 1, ...res1 },
      ],
      totalSize: expectedAll.byteLength,
    });

    expect(completed.sizeBytes).toBe(expectedAll.byteLength);
    // Parallel multi-part S3 uploads must not store a fake composite hash-of-hashes
    expect(completed.sha256).toBeNull();
    const downloaded = await adapter.openReadStream(completed.storageKey);
    const actualBytes = await streamToBuffer(downloaded.stream);
    expect(actualBytes.equals(expectedAll)).toBe(true);

    // Test AbortMultipartUpload
    const aborted = await adapter.initMultipartUpload(
      'upload-session-2',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      'application/octet-stream'
    );
    await adapter.abortMultipartUpload('upload-session-2', aborted.storageKey, aborted.storageUploadId);
    expect(abortedUploadIds.has(aborted.storageUploadId!)).toBe(true);
  });

  it('enforces fail-closed configuration when FILE_MANAGED_BACKEND=s3 has missing variables', () => {
    const saved = { ...process.env };
    try {
      process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/swhi_files_test';
      process.env.PLATFORM_API_INTERNAL_URL = 'http://127.0.0.1:3001';
      process.env.SWHI_SERVICE_SECRET = 'x'.repeat(40);
      process.env.SWHI_AUDIENCE_ORIGIN = 'http://127.0.0.1:3083';
      process.env.PROVIDER_TOKEN = 'p'.repeat(40);

      // Default backend is posix and maxUploadBytes defaults to 5 GiB
      delete process.env.FILE_MANAGED_BACKEND;
      delete process.env.MAX_UPLOAD_BYTES;
      const defaultCfg = loadFileApiConfig();
      expect(defaultCfg.managedBackend).toBe('posix');
      expect(defaultCfg.maxUploadBytes).toBe(5 * 1024 * 1024 * 1024);

      // Invalid backend rejected fail-closed
      process.env.FILE_MANAGED_BACKEND = 'gcs';
      expect(() => loadFileApiConfig()).toThrow(/Invalid FILE_MANAGED_BACKEND/);

      // S3 missing required env vars rejected fail-closed
      process.env.FILE_MANAGED_BACKEND = 's3';
      delete process.env.S3_ENDPOINT;
      delete process.env.S3_BUCKET;
      delete process.env.S3_REGION;
      delete process.env.S3_ACCESS_KEY_ID;
      delete process.env.S3_SECRET_ACCESS_KEY;
      expect(() => loadFileApiConfig()).toThrow(/Missing required environment variable: S3_ENDPOINT/);

      process.env.S3_ENDPOINT = endpoint;
      process.env.S3_BUCKET = BUCKET;
      process.env.S3_REGION = REGION;
      process.env.S3_ACCESS_KEY_ID = ACCESS_KEY;
      process.env.S3_SECRET_ACCESS_KEY = SECRET_KEY;
      process.env.S3_FORCE_PATH_STYLE = '1';

      const s3Cfg = loadFileApiConfig();
      expect(s3Cfg.managedBackend).toBe('s3');
      expect(s3Cfg.s3?.bucket).toBe(BUCKET);
      expect(s3Cfg.s3?.forcePathStyle).toBe(true);

      const registry = createStorageRegistry(s3Cfg);
      expect(registry.managed.backendKind).toBe('s3');
      expect(registry.managed).toBeInstanceOf(S3StorageAdapter);
    } finally {
      for (const k of Object.keys(process.env)) {
        if (!(k in saved)) delete process.env[k];
      }
      Object.assign(process.env, saved);
    }
  });

  it('rejects path traversal keys and oversize streams', async () => {
    const adapter = new S3StorageAdapter({
      endpoint,
      bucket: BUCKET,
      region: REGION,
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
    });

    await expect(adapter.stat('../etc/passwd')).rejects.toBeInstanceOf(StorageError);
    await expect(
      adapter.putStream(Readable.from([Buffer.alloc(2048)]), 1024)
    ).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE', statusCode: 413 });
  });

  it('aborts hung S3 requests with STORAGE_TIMEOUT (504)', async () => {
    const hungFetch: typeof fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(init.signal?.reason ?? new Error('aborted')),
          { once: true }
        );
      });

    const adapter = new S3StorageAdapter({
      endpoint,
      bucket: BUCKET,
      region: REGION,
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      requestTimeoutMs: 60,
      uploadTimeoutMs: 60,
      fetchImpl: hungFetch,
    });

    await expect(adapter.stat('objects/ab/hung-object')).rejects.toMatchObject({
      code: 'STORAGE_TIMEOUT',
      statusCode: 504,
    });
    await expect(adapter.openReadStream('objects/ab/hung-object')).rejects.toMatchObject({
      code: 'STORAGE_TIMEOUT',
      statusCode: 504,
    });
  });

  it('extracts MinIO cluster disk capacity and usage telemetry via SigV4 /minio/admin/v3/info when available', async () => {
    const seenUrls: string[] = [];
    const minioFetch: typeof fetch = async (input, init) => {
      const reqUrl = String(input);
      seenUrls.push(reqUrl);
      const auth = new Headers(init?.headers).get('authorization') ?? '';
      expect(auth).toContain(`AWS4-HMAC-SHA256 Credential=${ACCESS_KEY}/`);

      if (reqUrl.includes('/minio/admin/v3/info?metrics=false')) {
        return new Response(
          JSON.stringify({
            status: 'success',
            info: {
              mode: 'online',
              buckets: { count: 8 },
              objects: { count: 29 },
              usage: { size: 12_820_291 },
              backend: {
                backendType: 'Erasure',
                onlineDisks: 1,
                offlineDisks: 0,
              },
              servers: [
                {
                  state: 'online',
                  endpoint: '10.20.124.11:9000',
                  version: '2025-04-08T15:41:24Z',
                  drives: [
                    {
                      uuid: '56a44031-bb64-4052-b0f2-eb3f2e87450d',
                      path: '/data',
                      state: 'ok',
                      totalspace: 24_000_925_270_016,
                      usedspace: 167_387_451_392,
                      availspace: 23_833_537_818_624,
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(null, { status: 200 });
    };

    const adapter = new S3StorageAdapter({
      endpoint: 'http://10.20.124.11:9000',
      bucket: 'swhi-files',
      region: REGION,
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      fetchImpl: minioFetch,
    });

    const health = await adapter.health();
    expect(seenUrls.some((u) => u.includes('/minio/admin/v3/info?metrics=false'))).toBe(true);
    expect(health).toEqual({
      status: 'online',
      backing: 's3',
      capacityBytes: 24_000_925_270_016,
      usedBytes: 167_387_451_392,
      availableBytes: 23_833_537_818_624,
      usagePercent: 0.7,
      serverVersion: '2025-04-08T15:41:24Z',
      backendType: 'Erasure',
      onlineDisks: 1,
      offlineDisks: 0,
      totalBuckets: 8,
      totalObjects: 29,
      clusterObjectBytes: 12_820_291,
    });
  });
});
