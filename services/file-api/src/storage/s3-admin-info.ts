import { createHmac } from 'node:crypto';
import type { StorageHealth } from './health.js';
import { EMPTY_SHA256, fetchWithS3Timeout, sha256Hex } from './s3-signing.js';

export type S3AdminClusterTelemetry = Pick<
  StorageHealth,
  | 'capacityBytes'
  | 'usedBytes'
  | 'availableBytes'
  | 'usagePercent'
  | 'serverVersion'
  | 'backendType'
  | 'onlineDisks'
  | 'offlineDisks'
  | 'totalBuckets'
  | 'totalObjects'
  | 'clusterObjectBytes'
>;

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function signMinioAdminInfoRequest(params: {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  now?: Date;
}): { url: string; headers: Record<string, string> } {
  const endpointUrl = new URL(params.endpoint);
  const basePath = endpointUrl.pathname.replace(/\/+$/, '');
  const canonicalUri = `${basePath}/minio/admin/v3/info`;
  const canonicalQueryString = 'metrics=false';

  const iso = (params.now ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, '');
  const amzDate = iso;
  const dateStamp = iso.slice(0, 8);

  const canonicalHeaders =
    `host:${endpointUrl.host}\n` +
    `x-amz-content-sha256:${EMPTY_SHA256}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'GET',
    canonicalUri.startsWith('/') ? canonicalUri : `/${canonicalUri}`,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    EMPTY_SHA256,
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

  return {
    url: `${endpointUrl.origin}${canonicalUri.startsWith('/') ? canonicalUri : `/${canonicalUri}`}?${canonicalQueryString}`,
    headers: {
      'x-amz-content-sha256': EMPTY_SHA256,
      'x-amz-date': amzDate,
      authorization:
        `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

function asNonNegativeNumber(val: unknown): number | undefined {
  const n = typeof val === 'number' ? val : typeof val === 'string' ? Number(val) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.min(Number.MAX_SAFE_INTEGER, n) : undefined;
}

/**
 * Best-effort probe of MinIO's AWS-SigV4-authenticated `/minio/admin/v3/info` endpoint.
 * Gracefully returns `null` on non-MinIO S3 providers or bucket-only credentials without `admin:ServerInfo`.
 */
export async function probeMinioAdminInfo(params: {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<S3AdminClusterTelemetry | null> {
  try {
    const signed = signMinioAdminInfoRequest(params);
    const res = await fetchWithS3Timeout(
      params.fetchImpl,
      signed.url,
      { method: 'GET', headers: signed.headers },
      Math.min(params.timeoutMs, 2_000),
      'S3 AdminInfo'
    );
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const raw = (await res.json()) as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return null;
    const info =
      raw.info && typeof raw.info === 'object'
        ? (raw.info as Record<string, unknown>)
        : raw;

    let capacityBytes = 0;
    let usedBytes = 0;
    let availableBytes = 0;
    let hasDriveCapacity = false;

    const seenDrives = new Set<string>();
    const servers = Array.isArray(info.servers) ? info.servers : [];
    let serverVersion: string | null = null;

    for (const srv of servers) {
      if (!srv || typeof srv !== 'object') continue;
      const srvObj = srv as Record<string, unknown>;
      if (!serverVersion && typeof srvObj.version === 'string' && srvObj.version.trim()) {
        serverVersion = srvObj.version.trim();
      }
      const srvEndpoint = typeof srvObj.endpoint === 'string' ? srvObj.endpoint : '';
      const drives = Array.isArray(srvObj.drives) ? srvObj.drives : [];
      for (const drv of drives) {
        if (!drv || typeof drv !== 'object') continue;
        const d = drv as Record<string, unknown>;
        const dedupKey =
          (typeof d.uuid === 'string' && d.uuid) ||
          `${srvEndpoint}:${typeof d.path === 'string' ? d.path : String(d.endpoint ?? '')}`;
        if (dedupKey && seenDrives.has(dedupKey)) continue;
        if (dedupKey) seenDrives.add(dedupKey);

        const total = asNonNegativeNumber(d.totalspace);
        const used = asNonNegativeNumber(d.usedspace);
        const avail = asNonNegativeNumber(d.availspace);
        if (total !== undefined && total > 0) {
          hasDriveCapacity = true;
          capacityBytes += total;
          usedBytes += used ?? (avail !== undefined ? Math.max(0, total - avail) : 0);
          availableBytes += avail ?? (used !== undefined ? Math.max(0, total - used) : 0);
        }
      }
    }

    const backend =
      info.backend && typeof info.backend === 'object'
        ? (info.backend as Record<string, unknown>)
        : null;
    const buckets =
      info.buckets && typeof info.buckets === 'object'
        ? (info.buckets as Record<string, unknown>)
        : null;
    const objects =
      info.objects && typeof info.objects === 'object'
        ? (info.objects as Record<string, unknown>)
        : null;
    const usage =
      info.usage && typeof info.usage === 'object'
        ? (info.usage as Record<string, unknown>)
        : null;

    const onlineDisks = backend ? asNonNegativeNumber(backend.onlineDisks) : undefined;
    const offlineDisks = backend ? asNonNegativeNumber(backend.offlineDisks) : undefined;
    const backendType =
      backend && typeof backend.backendType === 'string' ? backend.backendType : null;
    const totalBuckets = buckets ? asNonNegativeNumber(buckets.count) : undefined;
    const totalObjects = objects ? asNonNegativeNumber(objects.count) : undefined;
    const clusterObjectBytes = usage ? asNonNegativeNumber(usage.size) : undefined;

    if (!hasDriveCapacity && onlineDisks === undefined && totalBuckets === undefined) {
      return null;
    }

    const usagePercent =
      hasDriveCapacity && capacityBytes > 0
        ? Math.min(100, Math.max(0, Number(((usedBytes / capacityBytes) * 100).toFixed(2))))
        : undefined;

    return {
      ...(hasDriveCapacity
        ? {
            capacityBytes,
            usedBytes,
            availableBytes,
            usagePercent,
          }
        : {}),
      ...(serverVersion ? { serverVersion } : {}),
      ...(backendType ? { backendType } : {}),
      ...(onlineDisks !== undefined ? { onlineDisks } : {}),
      ...(offlineDisks !== undefined ? { offlineDisks } : {}),
      ...(totalBuckets !== undefined ? { totalBuckets } : {}),
      ...(totalObjects !== undefined ? { totalObjects } : {}),
      ...(clusterObjectBytes !== undefined ? { clusterObjectBytes } : {}),
    };
  } catch {
    return null;
  }
}
