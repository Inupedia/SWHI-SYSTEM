import { createHash } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import {
  StorageError,
  type CompleteMultipartUploadInput,
  type StoredObjectResult,
  type UploadPartStreamInput,
  type UploadedPartResult,
} from './adapter.js';
import {
  EMPTY_SHA256,
  escapeXml,
  extractXmlTag,
  fetchWithS3Timeout,
  sanitizeStorageKey,
  sha256Hex,
  unescapeXml,
  type SignedS3Request,
} from './s3-signing.js';

const STREAM_MULTIPART_THRESHOLD_BYTES = 8 * 1024 * 1024;

export interface S3MultipartContext {
  fetchImpl: typeof fetch;
  requestTimeoutMs: number;
  uploadTimeoutMs: number;
  sign(options: {
    method: string;
    key?: string;
    query?: Record<string, string>;
    headers?: Record<string, string>;
    payloadHash: string;
  }): SignedS3Request;
  putBuffer(buffer: Buffer, explicitStorageKey?: string): Promise<StoredObjectResult>;
}

export async function createS3MultipartUpload(
  ctx: S3MultipartContext,
  storageKey: string,
  contentType = 'application/octet-stream'
): Promise<string> {
  const cleanKey = sanitizeStorageKey(storageKey);
  const signed = ctx.sign({
    method: 'POST',
    key: cleanKey,
    query: { uploads: '' },
    headers: { 'content-type': contentType },
    payloadHash: EMPTY_SHA256,
  });
  const res = await fetchWithS3Timeout(
    ctx.fetchImpl,
    signed.url,
    { method: 'POST', headers: signed.headers },
    ctx.requestTimeoutMs,
    'S3 CreateMultipartUpload'
  );
  const bodyText = await res.text();
  if (!res.ok) {
    throw new StorageError(
      'STORAGE_ERROR',
      `S3 CreateMultipartUpload failed (${res.status}): ${bodyText.slice(0, 200)}`,
      502
    );
  }
  const uploadId = extractXmlTag(bodyText, 'UploadId');
  if (!uploadId) {
    throw new StorageError('STORAGE_ERROR', 'S3 CreateMultipartUpload returned no UploadId', 502);
  }
  return uploadId;
}

export async function uploadS3PartBuffer(
  ctx: S3MultipartContext,
  storageKey: string,
  storageUploadId: string,
  partIndex: number,
  bytes: Buffer
): Promise<UploadedPartResult> {
  const partNumber = partIndex + 1;
  const partSha256 = sha256Hex(bytes);
  const signed = ctx.sign({
    method: 'PUT',
    key: storageKey,
    query: { partNumber: String(partNumber), uploadId: storageUploadId },
    headers: {
      'content-length': String(bytes.byteLength),
    },
    payloadHash: partSha256,
  });
  const res = await fetchWithS3Timeout(
    ctx.fetchImpl,
    signed.url,
    {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    },
    ctx.uploadTimeoutMs,
    `S3 UploadPart ${partNumber}`
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new StorageError(
      'STORAGE_ERROR',
      `S3 UploadPart ${partNumber} failed (${res.status}): ${detail.slice(0, 200)}`,
      502
    );
  }
  const rawEtag = res.headers.get('etag')?.trim() || `"${partSha256.slice(0, 24)}-${bytes.byteLength}"`;
  return {
    sizeBytes: bytes.byteLength,
    sha256: partSha256,
    etag: rawEtag,
    tempKey: `part-${partNumber}`,
  };
}

export async function uploadS3PartStream(
  ctx: S3MultipartContext,
  input: UploadPartStreamInput
): Promise<UploadedPartResult> {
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
        const tooLarge = new StorageError(
          'PAYLOAD_TOO_LARGE',
          'Upload part exceeds maximum part size',
          413
        );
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

  const signed = ctx.sign({
    method: 'PUT',
    key: cleanKey,
    query: { partNumber: String(partNumber), uploadId: input.storageUploadId },
    headers: extraHeaders,
    payloadHash: 'UNSIGNED-PAYLOAD',
  });

  try {
    const webBody = Readable.toWeb(meter) as unknown as NonNullable<RequestInit['body']>;
    const res = await fetchWithS3Timeout(
      ctx.fetchImpl,
      signed.url,
      {
        method: 'PUT',
        headers: signed.headers,
        body: webBody,
        signal: controller.signal,
        ...({ duplex: 'half' } as Record<string, unknown>),
      },
      ctx.uploadTimeoutMs,
      `S3 UploadPart ${partNumber}`
    );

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
      throw new StorageError(
        'STORAGE_ERROR',
        `S3 UploadPart ${partNumber} failed (${res.status}): ${detail.slice(0, 200)}`,
        502
      );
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

export async function completeS3MultipartUpload(
  ctx: S3MultipartContext,
  input: CompleteMultipartUploadInput
): Promise<StoredObjectResult> {
  const cleanKey = sanitizeStorageKey(input.storageKey);
  if (input.totalSize === 0) {
    if (input.storageUploadId) {
      await abortS3MultipartUpload(ctx, input.uploadId, cleanKey, input.storageUploadId).catch(
        () => {}
      );
    }
    return await ctx.putBuffer(Buffer.alloc(0), cleanKey);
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

  const signed = ctx.sign({
    method: 'POST',
    key: cleanKey,
    query: { uploadId: input.storageUploadId },
    headers: {
      'content-type': 'application/xml',
      'content-length': String(bodyBuf.byteLength),
    },
    payloadHash: sha256Hex(bodyBuf),
  });

  const res = await fetchWithS3Timeout(
    ctx.fetchImpl,
    signed.url,
    {
      method: 'POST',
      headers: signed.headers,
      body: new Uint8Array(bodyBuf.buffer, bodyBuf.byteOffset, bodyBuf.byteLength),
    },
    ctx.requestTimeoutMs,
    'S3 CompleteMultipartUpload'
  );
  const text = await res.text();
  if (!res.ok) {
    throw new StorageError(
      'STORAGE_ERROR',
      `S3 CompleteMultipartUpload failed (${res.status}): ${text.slice(0, 200)}`,
      502
    );
  }

  const rawXmlEtag = extractXmlTag(text, 'ETag');
  const rawEtag = (rawXmlEtag ? unescapeXml(rawXmlEtag) : null) || res.headers.get('etag')?.trim();
  // Single-part uploads carry the exact whole-file SHA-256; multi-part parallel uploads
  // leave sha256 = null so background blob-hasher computes the authentic whole-file hash
  // instead of polluting metadata with a composite hash-of-hashes.
  const exactSha256 = sortedParts.length === 1 ? sortedParts[0]!.sha256 : null;
  const fallbackTagSeed =
    exactSha256 ?? sha256Hex(sortedParts.map((p) => p.etag ?? p.sha256).join(':'));

  return {
    storageKey: cleanKey,
    sizeBytes: input.totalSize,
    sha256: exactSha256,
    etag: rawEtag || `"${fallbackTagSeed.slice(0, 24)}-${input.totalSize}-${sortedParts.length}"`,
  };
}

export async function abortS3MultipartUpload(
  ctx: S3MultipartContext,
  _uploadId: string,
  storageKey?: string | null,
  storageUploadId?: string | null
): Promise<void> {
  if (!storageKey || !storageUploadId) return;
  const cleanKey = sanitizeStorageKey(storageKey);
  const signed = ctx.sign({
    method: 'DELETE',
    key: cleanKey,
    query: { uploadId: storageUploadId },
    payloadHash: EMPTY_SHA256,
  });
  const res = await fetchWithS3Timeout(
    ctx.fetchImpl,
    signed.url,
    { method: 'DELETE', headers: signed.headers },
    ctx.requestTimeoutMs,
    'S3 AbortMultipartUpload'
  );
  if (res.status === 404 || res.status === 204 || res.ok) return;
  const detail = await res.text().catch(() => '');
  throw new StorageError(
    'STORAGE_ERROR',
    `S3 AbortMultipartUpload failed (${res.status}): ${detail.slice(0, 200)}`,
    502
  );
}

export async function putS3Stream(
  ctx: S3MultipartContext,
  source: Readable,
  maxBytes: number,
  id: string
): Promise<StoredObjectResult> {
  const storageKey = `objects/${id.slice(0, 2)}/${id}`;
  const overallHash = createHash('sha256');
  let totalBytes = 0;
  let pendingChunks: Buffer[] = [];
  let pendingSize = 0;
  let multipartUploadId: string | null = null;
  const completedParts: Array<{
    partIndex: number;
    sizeBytes: number;
    sha256: string;
    etag: string;
    tempKey: string;
  }> = [];

  const flushPart = async (partBuffer: Buffer): Promise<void> => {
    if (!multipartUploadId) {
      multipartUploadId = await createS3MultipartUpload(
        ctx,
        storageKey,
        'application/octet-stream'
      );
    }
    const partIndex = completedParts.length;
    const uploaded = await uploadS3PartBuffer(
      ctx,
      storageKey,
      multipartUploadId,
      partIndex,
      partBuffer
    );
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
      return await ctx.putBuffer(finalBuf, storageKey);
    }

    if (pendingSize > 0) {
      await flushPart(Buffer.concat(pendingChunks, pendingSize));
    }

    const completeResult = await completeS3MultipartUpload(ctx, {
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
      await abortS3MultipartUpload(ctx, id, storageKey, multipartUploadId).catch(() => {});
    }
    throw err;
  }
}
