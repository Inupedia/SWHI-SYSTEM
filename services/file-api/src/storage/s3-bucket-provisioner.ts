import { createHash } from 'node:crypto';
import { StorageError } from './adapter.js';
import type { S3StorageConfig } from './s3-adapter.js';
import {
  DEFAULT_S3_REQUEST_TIMEOUT_MS,
  EMPTY_SHA256,
  fetchWithS3Timeout,
  sha256Hex,
  signS3Request,
} from './s3-signing.js';

export interface ProvisionS3BucketOptions {
  createIfMissing?: boolean;
  applyLifecycleRule?: boolean;
  abortIncompleteDays?: number;
}

export interface ProvisionS3BucketResult {
  created: boolean;
  lifecycleApplied: boolean;
}

function buildAbortMultipartLifecycleXml(days: number): string {
  const safeDays = Math.max(1, Math.min(Math.trunc(days), 30));
  return [
    '<LifecycleConfiguration>',
    '  <Rule>',
    '    <ID>swhi-abort-incomplete-multipart</ID>',
    '    <Filter><Prefix>objects/</Prefix></Filter>',
    '    <Status>Enabled</Status>',
    '    <AbortIncompleteMultipartUpload>',
    `      <DaysAfterInitiation>${safeDays}</DaysAfterInitiation>`,
    '    </AbortIncompleteMultipartUpload>',
    '  </Rule>',
    '</LifecycleConfiguration>',
  ].join('\n');
}

function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Ensures a target S3/MinIO bucket exists and optionally applies the 2-day
 * `AbortIncompleteMultipartUpload` lifecycle policy via pure AWS Signature V4.
 */
export async function ensureS3BucketProvisioned(
  config: S3StorageConfig,
  options: ProvisionS3BucketOptions = {}
): Promise<ProvisionS3BucketResult> {
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;
  const timeoutMs = Math.max(500, config.requestTimeoutMs ?? DEFAULT_S3_REQUEST_TIMEOUT_MS);
  const endpoint = config.endpoint.replace(/\/+$/, '');
  const bucket = config.bucket.trim();
  const region = config.region.trim() || 'us-east-1';
  const forcePathStyle = config.forcePathStyle ?? true;

  const headSigned = signS3Request({
    method: 'HEAD',
    endpoint,
    bucket,
    region,
    accessKeyId: config.accessKeyId.trim(),
    secretAccessKey: config.secretAccessKey.trim(),
    forcePathStyle,
    payloadHash: EMPTY_SHA256,
  });

  const headRes = await fetchWithS3Timeout(
    fetchImpl,
    headSigned.url,
    { method: 'HEAD', headers: headSigned.headers },
    timeoutMs,
    'S3 HeadBucket'
  );

  let created = false;
  if (headRes.status === 404) {
    if (options.createIfMissing === false) {
      throw new StorageError('NOT_FOUND', `S3 存储桶 "${bucket}" 不存在`, 404);
    }

    const createXml =
      region !== 'us-east-1'
        ? `<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${escapeXmlText(region)}</LocationConstraint></CreateBucketConfiguration>`
        : '';
    const createBuf = Buffer.from(createXml, 'utf8');
    const createHashHex = createBuf.byteLength > 0 ? sha256Hex(createBuf) : EMPTY_SHA256;
    const createHeaders: Record<string, string> = {
      'content-length': String(createBuf.byteLength),
    };
    if (createBuf.byteLength > 0) {
      createHeaders['content-type'] = 'application/xml';
    }

    const createSigned = signS3Request({
      method: 'PUT',
      endpoint,
      bucket,
      region,
      accessKeyId: config.accessKeyId.trim(),
      secretAccessKey: config.secretAccessKey.trim(),
      forcePathStyle,
      headers: createHeaders,
      payloadHash: createHashHex,
    });

    const createRes = await fetchWithS3Timeout(
      fetchImpl,
      createSigned.url,
      {
        method: 'PUT',
        headers: createSigned.headers,
        ...(createBuf.byteLength > 0 ? { body: new Uint8Array(createBuf) } : {}),
      },
      timeoutMs,
      'S3 CreateBucket'
    );

    // 409 BucketAlreadyOwnedByYou is idempotent success under concurrent initialization
    if (!createRes.ok && createRes.status !== 409) {
      const detail = await createRes.text().catch(() => '');
      throw new StorageError(
        'STORAGE_ERROR',
        `创建 S3 存储桶 "${bucket}" 失败 (HTTP ${createRes.status}): ${detail.slice(0, 180)}`,
        502
      );
    }
    created = createRes.ok;
  } else if (!headRes.ok) {
    throw new StorageError(
      'STORAGE_ERROR',
      `探测 S3 存储桶 "${bucket}" 失败 (HTTP ${headRes.status})`,
      headRes.status === 403 ? 403 : 502
    );
  }

  let lifecycleApplied = false;
  if (options.applyLifecycleRule !== false) {
    const lifecycleXml = buildAbortMultipartLifecycleXml(options.abortIncompleteDays ?? 2);
    const xmlBuf = Buffer.from(lifecycleXml, 'utf8');
    const contentMd5 = createHash('md5').update(xmlBuf).digest('base64');
    const lifecycleSigned = signS3Request({
      method: 'PUT',
      endpoint,
      bucket,
      region,
      accessKeyId: config.accessKeyId.trim(),
      secretAccessKey: config.secretAccessKey.trim(),
      forcePathStyle,
      query: { lifecycle: '' },
      headers: {
        'content-type': 'application/xml',
        'content-length': String(xmlBuf.byteLength),
        'content-md5': contentMd5,
      },
      payloadHash: sha256Hex(xmlBuf),
    });

    const lcRes = await fetchWithS3Timeout(
      fetchImpl,
      lifecycleSigned.url,
      {
        method: 'PUT',
        headers: lifecycleSigned.headers,
        body: new Uint8Array(xmlBuf),
      },
      timeoutMs,
      'S3 PutBucketLifecycleConfiguration'
    ).catch(() => null);
    lifecycleApplied = Boolean(lcRes && lcRes.ok);
  }

  return { created, lifecycleApplied };
}
