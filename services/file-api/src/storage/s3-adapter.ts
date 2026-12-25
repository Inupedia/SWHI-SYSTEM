import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import {
  StorageError,
  type ByteRangeRequest,
  type CompleteMultipartUploadInput,
  type ManagedStorageAdapter,
  type ReadStreamResult,
  type StorageStatResult,
  type StoredObjectResult,
  type UploadPartStreamInput,
  type UploadedPartResult,
} from './adapter.js';
import type { StorageHealth } from './health.js';
import { probeMinioAdminInfo } from './s3-admin-info.js';
import {
  abortS3MultipartUpload,
  completeS3MultipartUpload,
  createS3MultipartUpload,
  putS3Stream,
  uploadS3PartStream,
  type S3MultipartContext,
} from './s3-multipart.js';
import {
  DEFAULT_S3_HEALTH_TIMEOUT_MS,
  DEFAULT_S3_REQUEST_TIMEOUT_MS,
  DEFAULT_S3_UPLOAD_TIMEOUT_MS,
  EMPTY_SHA256,
  extractXmlBlocks,
  extractXmlTag,
  fetchWithS3Timeout,
  isTimeoutError,
  parseContentRangeHeader,
  sanitizeStorageKey,
  sha256Hex,
  signS3Request,
  unescapeXml,
  type SignedS3Request,
} from './s3-signing.js';

export interface S3StorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
  /** Timeout (ms) for control/metadata requests and initial response headers. */
  requestTimeoutMs?: number;
  /** Timeout (ms) for buffer/part upload requests. */
  uploadTimeoutMs?: number;
  /** Optional local scratch directory for legacy sequential chunk fallback. */
  tempDir?: string;
  /** Optional custom fetch implementation for unit tests. */
  fetchImpl?: typeof fetch;
}

export interface S3ListedObject {
  key: string;
  sizeBytes: number;
  mtimeMs: number;
  etag: string;
}

/**
 * Pluggable S3 / MinIO compatible ManagedStorageAdapter built directly on Node 22 native fetch
 * and node:crypto AWS SigV4 (zero heavyweight SDK dependency), with mandatory request timeouts.
 */
export class S3StorageAdapter implements ManagedStorageAdapter {
  readonly mode = 'managed' as const;
  readonly readOnly = false as const;
  readonly backendKind = 's3' as const;

  private readonly endpoint: string;
  private readonly bucket: string;
  private readonly region: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly forcePathStyle: boolean;
  private readonly requestTimeoutMs: number;
  private readonly uploadTimeoutMs: number;
  private readonly tempDir: string;
  private readonly fetchImpl: typeof fetch;
  private readonly multipartCtx: S3MultipartContext;

  constructor(config: S3StorageConfig) {
    if (
      !config.endpoint?.trim() ||
      !config.bucket?.trim() ||
      !config.region?.trim() ||
      !config.accessKeyId?.trim() ||
      !config.secretAccessKey?.trim()
    ) {
      throw new Error(
        'Incomplete S3 storage configuration (endpoint, bucket, region, accessKeyId, secretAccessKey required)'
      );
    }
    new URL(config.endpoint);
    this.endpoint = config.endpoint.replace(/\/+$/, '');
    this.bucket = config.bucket.trim();
    this.region = config.region.trim();
    this.accessKeyId = config.accessKeyId.trim();
    this.secretAccessKey = config.secretAccessKey.trim();
    this.forcePathStyle = config.forcePathStyle ?? true;
    this.requestTimeoutMs = Math.max(50, config.requestTimeoutMs ?? DEFAULT_S3_REQUEST_TIMEOUT_MS);
    this.uploadTimeoutMs = Math.max(50, config.uploadTimeoutMs ?? DEFAULT_S3_UPLOAD_TIMEOUT_MS);
    this.tempDir = config.tempDir ?? path.join(os.tmpdir(), 'swhi-files-s3-tmp');
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch;
    this.multipartCtx = {
      fetchImpl: this.fetchImpl,
      requestTimeoutMs: this.requestTimeoutMs,
      uploadTimeoutMs: this.uploadTimeoutMs,
      sign: (opts) => this.sign(opts),
      putBuffer: (buf, key) => this.putBuffer(buf, key),
    };
  }

  private sign(options: {
    method: string;
    key?: string;
    query?: Record<string, string>;
    headers?: Record<string, string>;
    payloadHash: string;
  }): SignedS3Request {
    return signS3Request({
      method: options.method,
      endpoint: this.endpoint,
      bucket: this.bucket,
      region: this.region,
      accessKeyId: this.accessKeyId,
      secretAccessKey: this.secretAccessKey,
      forcePathStyle: this.forcePathStyle,
      key: options.key,
      query: options.query,
      headers: options.headers,
      payloadHash: options.payloadHash,
    });
  }

  async ensureReady(): Promise<void> {
    await fsp.mkdir(this.tempDir, { recursive: true });
  }

  async health(): Promise<StorageHealth> {
    try {
      const signed = this.sign({ method: 'HEAD', payloadHash: EMPTY_SHA256 });
      const timeoutMs = Math.min(this.requestTimeoutMs, DEFAULT_S3_HEALTH_TIMEOUT_MS);
      const [res, telemetry] = await Promise.all([
        fetchWithS3Timeout(
          this.fetchImpl,
          signed.url,
          { method: 'HEAD', headers: signed.headers },
          timeoutMs,
          'S3 HeadBucket'
        ),
        probeMinioAdminInfo({
          endpoint: this.endpoint,
          region: this.region,
          accessKeyId: this.accessKeyId,
          secretAccessKey: this.secretAccessKey,
          fetchImpl: this.fetchImpl,
          timeoutMs,
        }),
      ]);
      if (res.ok) return { status: 'online', backing: 's3', ...(telemetry ?? {}) };
      if (res.status === 403) return { status: 'degraded', backing: 's3' };
      return { status: 'offline', backing: 's3' };
    } catch {
      return { status: 'offline', backing: 's3' };
    }
  }

  async putBuffer(buffer: Buffer, explicitStorageKey?: string): Promise<StoredObjectResult> {
    const id = randomUUID();
    const storageKey = explicitStorageKey
      ? sanitizeStorageKey(explicitStorageKey)
      : `objects/${id.slice(0, 2)}/${id}`;
    const sha256 = sha256Hex(buffer);
    const signed = this.sign({
      method: 'PUT',
      key: storageKey,
      payloadHash: sha256,
      headers: {
        'content-length': String(buffer.byteLength),
        'content-type': 'application/octet-stream',
      },
    });
    const res = await fetchWithS3Timeout(
      this.fetchImpl,
      signed.url,
      {
        method: 'PUT',
        headers: signed.headers,
        body: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength),
      },
      this.uploadTimeoutMs,
      'S3 PutObject'
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new StorageError(
        'STORAGE_ERROR',
        `S3 PutObject failed (${res.status}): ${detail.slice(0, 200)}`,
        502
      );
    }
    const rawEtag = res.headers.get('etag')?.trim();
    return {
      storageKey,
      sizeBytes: buffer.byteLength,
      sha256,
      etag: rawEtag || `"${sha256.slice(0, 24)}-${buffer.byteLength}"`,
    };
  }

  putStream(source: Readable, maxBytes: number, id: string = randomUUID()): Promise<StoredObjectResult> {
    return putS3Stream(this.multipartCtx, source, maxBytes, id);
  }

  async stat(storageKey: string): Promise<StorageStatResult> {
    const cleanKey = sanitizeStorageKey(storageKey);
    const signed = this.sign({ method: 'HEAD', key: cleanKey, payloadHash: EMPTY_SHA256 });
    const res = await fetchWithS3Timeout(
      this.fetchImpl,
      signed.url,
      { method: 'HEAD', headers: signed.headers },
      this.requestTimeoutMs,
      'S3 HeadObject'
    );
    if (res.status === 404) {
      return { exists: false, sizeBytes: 0, mtimeMs: 0, fingerprint: '' };
    }
    if (!res.ok) {
      throw new StorageError('STORAGE_ERROR', `S3 HeadObject failed (${res.status})`, 502);
    }
    const sizeBytes = Number(res.headers.get('content-length') ?? 0);
    const lastModified = res.headers.get('last-modified');
    const mtimeMs = lastModified ? Date.parse(lastModified) || 0 : 0;
    const etag = res.headers.get('etag')?.trim() ?? '';
    return {
      exists: true,
      sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
      mtimeMs,
      fingerprint: etag || `${sizeBytes}:${mtimeMs}`,
    };
  }

  async openReadStream(storageKey: string, range?: ByteRangeRequest): Promise<ReadStreamResult> {
    const cleanKey = sanitizeStorageKey(storageKey);
    const extraHeaders: Record<string, string> = {};
    if (range) {
      if (range.start < 0 || range.end < range.start) {
        throw new StorageError('INVALID_RANGE', 'Requested byte range is not satisfiable', 416);
      }
      extraHeaders.range = `bytes=${range.start}-${range.end}`;
    }

    const signed = this.sign({
      method: 'GET',
      key: cleanKey,
      headers: extraHeaders,
      payloadHash: EMPTY_SHA256,
    });

    const controller = new AbortController();
    const timeoutErr = new StorageError(
      'STORAGE_TIMEOUT',
      `S3 GetObject timed out after ${this.requestTimeoutMs}ms`,
      504
    );
    let timedOut = false;
    const headerTimer = setTimeout(() => {
      timedOut = true;
      controller.abort(timeoutErr);
    }, this.requestTimeoutMs);
    headerTimer.unref?.();

    let res: Response;
    try {
      res = await this.fetchImpl(signed.url, {
        method: 'GET',
        headers: signed.headers,
        signal: controller.signal,
      });
    } catch (err) {
      if (timedOut || isTimeoutError(err)) throw timeoutErr;
      throw err;
    } finally {
      clearTimeout(headerTimer);
    }

    if (res.status === 404) {
      await res.body?.cancel().catch(() => {});
      throw new StorageError('NOT_FOUND', 'Stored file object is missing or moved', 404);
    }
    if (res.status === 416) {
      await res.body?.cancel().catch(() => {});
      throw new StorageError('INVALID_RANGE', 'Requested byte range is not satisfiable', 416);
    }
    if (res.status !== 200 && res.status !== 206) {
      const detail = await res.text().catch(() => '');
      throw new StorageError(
        'STORAGE_ERROR',
        `S3 GetObject failed (${res.status}): ${detail.slice(0, 200)}`,
        502
      );
    }

    const stream = res.body
      ? Readable.fromWeb(res.body as unknown as WebReadableStream)
      : Readable.from([]);

    stream.once('close', () => {
      if (!stream.readableEnded) controller.abort();
    });

    if (res.status === 206) {
      const parsed = parseContentRangeHeader(res.headers.get('content-range'));
      if (parsed) {
        return {
          stream,
          totalSize: parsed.totalSize,
          start: parsed.start,
          end: parsed.end,
          isPartial: true,
        };
      }
      const len = Number(res.headers.get('content-length') ?? 0);
      const start = range?.start ?? 0;
      const end = start + Math.max(0, len - 1);
      return { stream, totalSize: end + 1, start, end, isPartial: true };
    }

    const totalSize = Number(res.headers.get('content-length') ?? 0);
    const cleanTotal = Number.isFinite(totalSize) ? totalSize : 0;
    return {
      stream,
      totalSize: cleanTotal,
      start: 0,
      end: Math.max(0, cleanTotal - 1),
      isPartial: false,
    };
  }

  async deleteObject(storageKey: string): Promise<void> {
    const cleanKey = sanitizeStorageKey(storageKey);
    const signed = this.sign({ method: 'DELETE', key: cleanKey, payloadHash: EMPTY_SHA256 });
    const res = await fetchWithS3Timeout(
      this.fetchImpl,
      signed.url,
      { method: 'DELETE', headers: signed.headers },
      this.requestTimeoutMs,
      'S3 DeleteObject'
    );
    if (res.status === 404 || res.status === 204 || res.ok) return;
    const detail = await res.text().catch(() => '');
    throw new StorageError(
      'STORAGE_ERROR',
      `S3 DeleteObject failed (${res.status}): ${detail.slice(0, 200)}`,
      502
    );
  }

  async listObjects(prefix = 'objects/'): Promise<S3ListedObject[]> {
    const results: S3ListedObject[] = [];
    let continuationToken: string | null = null;
    do {
      const query: Record<string, string> = { 'list-type': '2', 'max-keys': '1000' };
      if (prefix) query.prefix = prefix;
      if (continuationToken) query['continuation-token'] = continuationToken;

      const signed = this.sign({ method: 'GET', query, payloadHash: EMPTY_SHA256 });
      const res = await fetchWithS3Timeout(
        this.fetchImpl,
        signed.url,
        { method: 'GET', headers: signed.headers },
        this.requestTimeoutMs,
        'S3 ListObjectsV2'
      );
      const xml = await res.text();
      if (!res.ok) {
        throw new StorageError(
          'STORAGE_ERROR',
          `S3 ListObjectsV2 failed (${res.status}): ${xml.slice(0, 200)}`,
          502
        );
      }
      for (const contentXml of extractXmlBlocks(xml, 'Contents')) {
        const rawKey = extractXmlTag(contentXml, 'Key');
        if (!rawKey) continue;
        const sizeBytes = Number(extractXmlTag(contentXml, 'Size') ?? 0);
        const lastMod = extractXmlTag(contentXml, 'LastModified');
        const rawEtag = extractXmlTag(contentXml, 'ETag');
        results.push({
          key: unescapeXml(rawKey),
          sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
          mtimeMs: lastMod ? Date.parse(lastMod) || 0 : 0,
          etag: rawEtag ? unescapeXml(rawEtag) : '',
        });
      }
      const isTruncated = extractXmlTag(xml, 'IsTruncated')?.toLowerCase() === 'true';
      const nextToken = extractXmlTag(xml, 'NextContinuationToken');
      continuationToken = isTruncated && nextToken ? unescapeXml(nextToken) : null;
    } while (continuationToken);
    return results;
  }

  createMultipartUpload(storageKey: string, contentType = 'application/octet-stream'): Promise<string> {
    return createS3MultipartUpload(this.multipartCtx, storageKey, contentType);
  }

  async initMultipartUpload(
    _uploadId: string,
    objectId: string,
    mimeType: string
  ): Promise<{ storageUploadId: string | null; storageKey: string }> {
    const storageKey = `objects/${objectId.slice(0, 2)}/${objectId}`;
    const storageUploadId = await this.createMultipartUpload(
      storageKey,
      mimeType || 'application/octet-stream'
    );
    return { storageUploadId, storageKey };
  }

  uploadPartStream(input: UploadPartStreamInput): Promise<UploadedPartResult> {
    return uploadS3PartStream(this.multipartCtx, input);
  }

  async verifyMultipartPartsPresent(
    _uploadId: string,
    _storageKey: string,
    storageUploadId: string | null,
    parts: Array<{ partIndex: number; sizeBytes: number; tempKey: string | null }>
  ): Promise<boolean> {
    if (parts.length === 0) return true;
    return Boolean(storageUploadId);
  }

  completeMultipartUpload(input: CompleteMultipartUploadInput): Promise<StoredObjectResult> {
    return completeS3MultipartUpload(this.multipartCtx, input);
  }

  abortMultipartUpload(
    uploadId: string,
    storageKey?: string | null,
    storageUploadId?: string | null
  ): Promise<void> {
    return abortS3MultipartUpload(this.multipartCtx, uploadId, storageKey, storageUploadId);
  }

  async putUploadChunk(id: string, offset: number, bytes: Buffer): Promise<void> {
    await this.ensureReady();
    const file = await fsp.open(path.join(this.tempDir, `${id}.resume`), 'a+');
    try {
      if ((await file.stat()).size < offset) throw new Error('Resumable upload data is unavailable');
      await file.truncate(offset);
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
  }

  readResumableUpload(id: string): Readable {
    return fs.createReadStream(path.join(this.tempDir, `${id}.resume`));
  }

  async hasResumableUpload(id: string, expectedBytes: number): Promise<boolean> {
    if (expectedBytes === 0) return true;
    try {
      const st = await fsp.stat(path.join(this.tempDir, `${id}.resume`));
      return st.isFile() && st.size >= expectedBytes;
    } catch {
      return false;
    }
  }

  async removeResumableUpload(id: string): Promise<void> {
    await fsp.rm(path.join(this.tempDir, `${id}.resume`), { force: true });
  }

  async discardUpload(id: string): Promise<void> {
    await this.deleteObject(`objects/${id.slice(0, 2)}/${id}`);
  }
}
