import { createHash, createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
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

export interface S3StorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
  /** Optional local scratch directory for legacy sequential chunk fallback. */
  tempDir?: string;
  /** Optional custom fetch implementation for unit tests. */
  fetchImpl?: typeof fetch;
}

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const STREAM_MULTIPART_THRESHOLD_BYTES = 8 * 1024 * 1024;

function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeS3Path(key: string): string {
  return key
    .split('/')
    .map((segment) => encodeRfc3986(segment))
    .join('/');
}

function formatAmzDate(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function extractXmlTag(xml: string, tagName: string): string | null {
  const match = xml.match(new RegExp(`<${tagName}[^>]*>([^<]+)</${tagName}>`, 'i'));
  return match?.[1]?.trim() ?? null;
}

function sanitizeStorageKey(storageKey: string): string {
  const normalized = path.posix.normalize(storageKey.replace(/\\/g, '/')).replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0') || normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new StorageError('PATH_TRAVERSAL', 'Invalid storage key', 400);
  }
  return normalized;
}

export interface SignedS3Request {
  url: string;
  headers: Record<string, string>;
}

/**
 * Computes AWS Signature Version 4 headers for an S3 REST API call.
 * Supports both payload-hashed requests and streaming UNSIGNED-PAYLOAD requests.
 */
export function signS3Request(params: {
  method: string;
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  key?: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  payloadHash: string;
  now?: Date;
}): SignedS3Request {
  const endpointUrl = new URL(params.endpoint);
  const basePath = endpointUrl.pathname.replace(/\/+$/, '');
  const cleanKey = params.key ? sanitizeStorageKey(params.key) : '';

  let hostHeader: string;
  let canonicalUri: string;
  let targetOrigin: string;

  if (params.forcePathStyle) {
    hostHeader = endpointUrl.host;
    targetOrigin = endpointUrl.origin;
    const bucketSegment = encodeRfc3986(params.bucket);
    canonicalUri = cleanKey
      ? `${basePath}/${bucketSegment}/${encodeS3Path(cleanKey)}`
      : `${basePath}/${bucketSegment}`;
  } else {
    hostHeader = `${params.bucket}.${endpointUrl.host}`;
    targetOrigin = `${endpointUrl.protocol}//${hostHeader}`;
    canonicalUri = cleanKey ? `${basePath}/${encodeS3Path(cleanKey)}` : `${basePath}/`;
  }

  if (!canonicalUri.startsWith('/')) {
    canonicalUri = `/${canonicalUri}`;
  }

  const queryEntries = Object.entries(params.query ?? {})
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(v)] as const)
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
  const canonicalQueryString = queryEntries.map(([k, v]) => `${k}=${v}`).join('&');

  const { amzDate, dateStamp } = formatAmzDate(params.now ?? new Date());
  const normalizedHeaders = new Map<string, string>();
  normalizedHeaders.set('host', hostHeader);
  normalizedHeaders.set('x-amz-content-sha256', params.payloadHash);
  normalizedHeaders.set('x-amz-date', amzDate);

  for (const [rawKey, rawVal] of Object.entries(params.headers ?? {})) {
    const key = rawKey.toLowerCase().trim();
    if (!key) continue;
    normalizedHeaders.set(key, rawVal.trim().replace(/\s+/g, ' '));
  }

  const sortedHeaderKeys = [...normalizedHeaders.keys()].sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((key) => `${key}:${normalizedHeaders.get(key)!}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    params.method.toUpperCase(),
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    params.payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {};
  for (const [k, v] of normalizedHeaders.entries()) {
    if (k === 'host') continue;
    outHeaders[k] = v;
  }
  outHeaders.authorization = authorization;

  const url = `${targetOrigin}${canonicalUri}${canonicalQueryString ? `?${canonicalQueryString}` : ''}`;
  return { url, headers: outHeaders };
}

function parseContentRangeHeader(header: string | null): { start: number; end: number; totalSize: number } | null {
  if (!header) return null;
  const match = header.trim().match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  const totalSize = Number(match[3]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(totalSize)) return null;
  return { start, end, totalSize };
}

/**
 * Pluggable S3 / MinIO compatible ManagedStorageAdapter built directly on Node 22 native fetch
 * and node:crypto AWS SigV4 (zero heavyweight SDK dependency).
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
  private readonly tempDir: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: S3StorageConfig) {
    if (
      !config.endpoint?.trim() ||
      !config.bucket?.trim() ||
      !config.region?.trim() ||
      !config.accessKeyId?.trim() ||
      !config.secretAccessKey?.trim()
    ) {
      throw new Error('Incomplete S3 storage configuration (endpoint, bucket, region, accessKeyId, secretAccessKey required)');
    }
    // Validate endpoint URL format fail-closed
    new URL(config.endpoint);
    this.endpoint = config.endpoint.replace(/\/+$/, '');
    this.bucket = config.bucket.trim();
    this.region = config.region.trim();
    this.accessKeyId = config.accessKeyId.trim();
    this.secretAccessKey = config.secretAccessKey.trim();
    this.forcePathStyle = config.forcePathStyle ?? true;
    this.tempDir = config.tempDir ?? path.join(os.tmpdir(), 'swhi-files-s3-tmp');
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch;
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
      const res = await this.fetchImpl(signed.url, {
        method: 'HEAD',
        headers: signed.headers,
      });
      if (res.ok) {
        return { status: 'online', backing: 's3' };
      }
      if (res.status === 403) {
        return { status: 'degraded', backing: 's3' };
      }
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
    const res = await this.fetchImpl(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new StorageError('STORAGE_ERROR', `S3 PutObject failed (${res.status}): ${detail.slice(0, 200)}`, 502);
    }
    const rawEtag = res.headers.get('etag')?.trim();
    return {
      storageKey,
      sizeBytes: buffer.byteLength,
      sha256,
      etag: rawEtag || `"${sha256.slice(0, 24)}-${buffer.byteLength}"`,
    };
  }

  async putStream(source: Readable, maxBytes: number, id: string = randomUUID()): Promise<StoredObjectResult> {
    const storageKey = `objects/${id.slice(0, 2)}/${id}`;
    const overallHash = createHash('sha256');
    let totalBytes = 0;
    let pendingChunks: Buffer[] = [];
    let pendingSize = 0;
    let multipartUploadId: string | null = null;
    const completedParts: Array<{ partIndex: number; sizeBytes: number; sha256: string; etag: string; tempKey: string }> = [];

    const flushPart = async (partBuffer: Buffer): Promise<void> => {
      if (!multipartUploadId) {
        multipartUploadId = await this.createMultipartUpload(storageKey, 'application/octet-stream');
      }
      const partIndex = completedParts.length;
      const uploaded = await this.uploadPartBuffer(storageKey, multipartUploadId, partIndex, partBuffer);
      completedParts.push({ partIndex, ...uploaded });
    };

    try {
      for await (const rawChunk of source) {
        const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
        if (chunk.byteLength === 0) continue;
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          throw new StorageError('PAYLOAD_TOO_LARGE', 'File exceeds maximum upload size', 413);
        }
        overallHash.update(chunk);
        pendingChunks.push(chunk);
        pendingSize += chunk.byteLength;

        if (pendingSize >= STREAM_MULTIPART_THRESHOLD_BYTES) {
          const combined = Buffer.concat(pendingChunks, pendingSize);
          const partSlice = combined.subarray(0, STREAM_MULTIPART_THRESHOLD_BYTES);
          const remainder = combined.subarray(STREAM_MULTIPART_THRESHOLD_BYTES);
          pendingChunks = remainder.byteLength > 0 ? [Buffer.from(remainder)] : [];
          pendingSize = remainder.byteLength;
          await flushPart(partSlice);
        }
      }

      if (!multipartUploadId) {
        const finalBuf = pendingSize > 0 ? Buffer.concat(pendingChunks, pendingSize) : Buffer.alloc(0);
        return await this.putBuffer(finalBuf, storageKey);
      }

      if (pendingSize > 0) {
        await flushPart(Buffer.concat(pendingChunks, pendingSize));
      }

      const completeResult = await this.completeMultipartUpload({
        uploadId: id,
        objectId: id,
        storageKey,
        storageUploadId: multipartUploadId,
        parts: completedParts,
        totalSize: totalBytes,
      });
      const exactSha256 = overallHash.digest('hex');
      return {
        storageKey: completeResult.storageKey,
        sizeBytes: totalBytes,
        sha256: exactSha256,
        etag: completeResult.etag || `"${exactSha256.slice(0, 24)}-${totalBytes}"`,
      };
    } catch (err) {
      if (multipartUploadId) {
        await this.abortMultipartUpload(id, storageKey, multipartUploadId).catch(() => {});
      }
      throw err;
    }
  }

  async stat(storageKey: string): Promise<StorageStatResult> {
    const cleanKey = sanitizeStorageKey(storageKey);
    const signed = this.sign({ method: 'HEAD', key: cleanKey, payloadHash: EMPTY_SHA256 });
    const res = await this.fetchImpl(signed.url, {
      method: 'HEAD',
      headers: signed.headers,
    });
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
    const res = await this.fetchImpl(signed.url, {
      method: 'GET',
      headers: signed.headers,
      signal: controller.signal,
    });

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
      throw new StorageError('STORAGE_ERROR', `S3 GetObject failed (${res.status}): ${detail.slice(0, 200)}`, 502);
    }

    const stream = res.body
      ? Readable.fromWeb(res.body as unknown as WebReadableStream)
      : Readable.from([]);

    // Propagate downstream cancellation/close to abort the upstream HTTP stream cleanly
    stream.once('close', () => {
      if (!stream.readableEnded) {
        controller.abort();
      }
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
      return {
        stream,
        totalSize: end + 1,
        start,
        end,
        isPartial: true,
      };
    }

    const totalSize = Number(res.headers.get('content-length') ?? 0);
    return {
      stream,
      totalSize: Number.isFinite(totalSize) ? totalSize : 0,
      start: 0,
      end: Math.max(0, (Number.isFinite(totalSize) ? totalSize : 0) - 1),
      isPartial: false,
    };
  }

  async deleteObject(storageKey: string): Promise<void> {
    const cleanKey = sanitizeStorageKey(storageKey);
    const signed = this.sign({ method: 'DELETE', key: cleanKey, payloadHash: EMPTY_SHA256 });
    const res = await this.fetchImpl(signed.url, {
      method: 'DELETE',
      headers: signed.headers,
    });
    if (res.status === 404 || res.status === 204 || res.ok) return;
    const detail = await res.text().catch(() => '');
    throw new StorageError('STORAGE_ERROR', `S3 DeleteObject failed (${res.status}): ${detail.slice(0, 200)}`, 502);
  }

  async createMultipartUpload(storageKey: string, contentType = 'application/octet-stream'): Promise<string> {
    const cleanKey = sanitizeStorageKey(storageKey);
    const signed = this.sign({
      method: 'POST',
      key: cleanKey,
      query: { uploads: '' },
      headers: { 'content-type': contentType },
      payloadHash: EMPTY_SHA256,
    });
    const res = await this.fetchImpl(signed.url, {
      method: 'POST',
      headers: signed.headers,
    });
    const bodyText = await res.text();
    if (!res.ok) {
      throw new StorageError('STORAGE_ERROR', `S3 CreateMultipartUpload failed (${res.status}): ${bodyText.slice(0, 200)}`, 502);
    }
    const uploadId = extractXmlTag(bodyText, 'UploadId');
    if (!uploadId) {
      throw new StorageError('STORAGE_ERROR', 'S3 CreateMultipartUpload returned no UploadId', 502);
    }
    return uploadId;
  }

  async initMultipartUpload(
    _uploadId: string,
    objectId: string,
    mimeType: string
  ): Promise<{ storageUploadId: string | null; storageKey: string }> {
    const storageKey = `objects/${objectId.slice(0, 2)}/${objectId}`;
    const storageUploadId = await this.createMultipartUpload(storageKey, mimeType || 'application/octet-stream');
    return { storageUploadId, storageKey };
  }

  private async uploadPartBuffer(
    storageKey: string,
    storageUploadId: string,
    partIndex: number,
    bytes: Buffer
  ): Promise<UploadedPartResult> {
    const partNumber = partIndex + 1;
    const partSha256 = sha256Hex(bytes);
    const signed = this.sign({
      method: 'PUT',
      key: storageKey,
      query: { partNumber: String(partNumber), uploadId: storageUploadId },
      headers: {
        'content-length': String(bytes.byteLength),
      },
      payloadHash: partSha256,
    });
    const res = await this.fetchImpl(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new StorageError('STORAGE_ERROR', `S3 UploadPart ${partNumber} failed (${res.status}): ${detail.slice(0, 200)}`, 502);
    }
    const rawEtag = res.headers.get('etag')?.trim() || `"${partSha256.slice(0, 24)}-${bytes.byteLength}"`;
    return {
      sizeBytes: bytes.byteLength,
      sha256: partSha256,
      etag: rawEtag,
      tempKey: `part-${partNumber}`,
    };
  }

  async uploadPartStream(input: UploadPartStreamInput): Promise<UploadedPartResult> {
    if (!input.storageUploadId) {
      throw new StorageError('CONFLICT', 'Missing S3 multipart uploadId', 409);
    }
    const cleanKey = sanitizeStorageKey(input.storageKey);
    const partNumber = input.partIndex + 1;
    const hash = createHash('sha256');
    let sizeBytes = 0;

    const controller = new AbortController();
    const onExternalAbort = () => {
      const abortErr = new StorageError('UPLOAD_ABORTED', 'Part upload aborted by client', 499);
      input.source.destroy(abortErr);
      controller.abort(abortErr);
    };
    if (input.signal?.aborted) {
      onExternalAbort();
      throw new StorageError('UPLOAD_ABORTED', 'Part upload aborted by client', 499);
    }
    input.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const meter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        sizeBytes += chunk.byteLength;
        if (sizeBytes > input.maxBytes) {
          const tooLarge = new StorageError('PAYLOAD_TOO_LARGE', 'Upload part exceeds maximum part size', 413);
          controller.abort(tooLarge);
          done(tooLarge);
          return;
        }
        hash.update(chunk);
        done(null, chunk);
      },
      flush(done) {
        if (input.expectedSize !== undefined && sizeBytes !== input.expectedSize) {
          const mismatch = new StorageError(
            'SIZE_MISMATCH',
            `Part ${input.partIndex} size mismatch (expected ${input.expectedSize} bytes, received ${sizeBytes})`,
            400
          );
          controller.abort(mismatch);
          done(mismatch);
          return;
        }
        done();
      },
    });

    let streamError: unknown = null;
    input.source.on('error', (err) => {
      streamError = err;
      meter.destroy(err);
      controller.abort(err);
    });
    meter.on('error', (err) => {
      streamError = err;
    });

    input.source.pipe(meter);

    const extraHeaders: Record<string, string> = {};
    if (input.expectedSize !== undefined) {
      extraHeaders['content-length'] = String(input.expectedSize);
    }

    const signed = this.sign({
      method: 'PUT',
      key: cleanKey,
      query: { partNumber: String(partNumber), uploadId: input.storageUploadId },
      headers: extraHeaders,
      payloadHash: 'UNSIGNED-PAYLOAD',
    });

    try {
      const webBody = Readable.toWeb(meter) as unknown as NonNullable<RequestInit['body']>;
      const res = await this.fetchImpl(signed.url, {
        method: 'PUT',
        headers: signed.headers,
        body: webBody,
        signal: controller.signal,
        // Node 22 / Undici requires duplex: 'half' for streaming request bodies
        ...({ duplex: 'half' } as Record<string, unknown>),
      });

      if (streamError) throw streamError;
      if (input.expectedSize !== undefined && sizeBytes !== input.expectedSize) {
        throw new StorageError(
          'SIZE_MISMATCH',
          `Part ${input.partIndex} size mismatch (expected ${input.expectedSize} bytes, received ${sizeBytes})`,
          400
        );
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new StorageError('STORAGE_ERROR', `S3 UploadPart ${partNumber} failed (${res.status}): ${detail.slice(0, 200)}`, 502);
      }
      const partSha256 = hash.digest('hex');
      const rawEtag = res.headers.get('etag')?.trim() || `"${partSha256.slice(0, 24)}-${sizeBytes}"`;
      return {
        sizeBytes,
        sha256: partSha256,
        etag: rawEtag,
        tempKey: `part-${partNumber}`,
      };
    } catch (err) {
      if (streamError instanceof StorageError) throw streamError;
      if (err instanceof StorageError) throw err;
      if (input.signal?.aborted) {
        throw new StorageError('UPLOAD_ABORTED', 'Part upload aborted by client', 499);
      }
      throw err;
    } finally {
      input.signal?.removeEventListener('abort', onExternalAbort);
    }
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

  async completeMultipartUpload(input: CompleteMultipartUploadInput): Promise<StoredObjectResult> {
    const cleanKey = sanitizeStorageKey(input.storageKey);
    if (input.totalSize === 0) {
      if (input.storageUploadId) {
        await this.abortMultipartUpload(input.uploadId, cleanKey, input.storageUploadId).catch(() => {});
      }
      return await this.putBuffer(Buffer.alloc(0), cleanKey);
    }

    if (!input.storageUploadId) {
      throw new StorageError('CONFLICT', 'Missing S3 multipart uploadId', 409);
    }

    const sortedParts = [...input.parts].sort((a, b) => a.partIndex - b.partIndex);
    const totalFromParts = sortedParts.reduce((acc, p) => acc + p.sizeBytes, 0);
    if (totalFromParts !== input.totalSize) {
      throw new StorageError(
        'SIZE_MISMATCH',
        `Parts total ${totalFromParts} does not match expected ${input.totalSize}`,
        409
      );
    }

    const xmlParts = sortedParts
      .map(
        (p) =>
          `<Part><PartNumber>${p.partIndex + 1}</PartNumber><ETag>${escapeXml(p.etag ?? '')}</ETag></Part>`
      )
      .join('');
    const xmlBody = `<?xml version="1.0" encoding="UTF-8"?><CompleteMultipartUpload>${xmlParts}</CompleteMultipartUpload>`;
    const bodyBuf = Buffer.from(xmlBody, 'utf8');

    const signed = this.sign({
      method: 'POST',
      key: cleanKey,
      query: { uploadId: input.storageUploadId },
      headers: {
        'content-type': 'application/xml',
        'content-length': String(bodyBuf.byteLength),
      },
      payloadHash: sha256Hex(bodyBuf),
    });

    const res = await this.fetchImpl(signed.url, {
      method: 'POST',
      headers: signed.headers,
      body: new Uint8Array(bodyBuf.buffer, bodyBuf.byteOffset, bodyBuf.byteLength),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new StorageError('STORAGE_ERROR', `S3 CompleteMultipartUpload failed (${res.status}): ${text.slice(0, 200)}`, 502);
    }

    const rawEtag = extractXmlTag(text, 'ETag')?.replaceAll('&quot;', '"') || res.headers.get('etag')?.trim();
    const compositeSha256 =
      sortedParts.length === 1
        ? sortedParts[0]!.sha256
        : sha256Hex(sortedParts.map((p) => p.sha256).join(':'));

    return {
      storageKey: cleanKey,
      sizeBytes: input.totalSize,
      sha256: compositeSha256,
      etag: rawEtag || `"${compositeSha256.slice(0, 24)}-${input.totalSize}"`,
    };
  }

  async abortMultipartUpload(
    _uploadId: string,
    storageKey?: string | null,
    storageUploadId?: string | null
  ): Promise<void> {
    if (!storageKey || !storageUploadId) return;
    const cleanKey = sanitizeStorageKey(storageKey);
    const signed = this.sign({
      method: 'DELETE',
      key: cleanKey,
      query: { uploadId: storageUploadId },
      payloadHash: EMPTY_SHA256,
    });
    const res = await this.fetchImpl(signed.url, {
      method: 'DELETE',
      headers: signed.headers,
    });
    if (res.status === 404 || res.status === 204 || res.ok) return;
    const detail = await res.text().catch(() => '');
    throw new StorageError('STORAGE_ERROR', `S3 AbortMultipartUpload failed (${res.status}): ${detail.slice(0, 200)}`, 502);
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
