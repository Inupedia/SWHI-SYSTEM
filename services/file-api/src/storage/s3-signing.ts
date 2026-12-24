import { createHash, createHmac } from 'node:crypto';
import path from 'node:path';
import { StorageError } from './adapter.js';

export const EMPTY_SHA256 =
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
export const DEFAULT_S3_REQUEST_TIMEOUT_MS = 30_000;
export const DEFAULT_S3_UPLOAD_TIMEOUT_MS = 300_000;
export const DEFAULT_S3_HEALTH_TIMEOUT_MS = 5_000;

export function sha256Hex(data: string | Buffer): string {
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

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function unescapeXml(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

export function extractXmlTag(xml: string, tagName: string): string | null {
  const match = xml.match(new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`, 'i'));
  return match?.[1]?.trim() ?? null;
}

export function extractXmlBlocks(xml: string, tagName: string): string[] {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`, 'gi');
  const blocks: string[] = [];
  for (const match of xml.matchAll(re)) {
    if (match[1] !== undefined) blocks.push(match[1]);
  }
  return blocks;
}

export function sanitizeStorageKey(storageKey: string): string {
  const normalized = path.posix.normalize(storageKey.replace(/\\/g, '/')).replace(/^\/+/, '');
  if (
    !normalized ||
    normalized.includes('\0') ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized.includes('/../')
  ) {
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
    .sort((a, b) =>
      a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1
    );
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

export function parseContentRangeHeader(
  header: string | null
): { start: number; end: number; totalSize: number } | null {
  if (!header) return null;
  const match = header.trim().match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  const totalSize = Number(match[3]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(totalSize)) return null;
  return { start, end, totalSize };
}

export function isTimeoutError(err: unknown): boolean {
  if (err instanceof StorageError && err.code === 'STORAGE_TIMEOUT') return true;
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String(err.name) : '';
  return name === 'TimeoutError';
}

export async function fetchWithS3Timeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  operationLabel: string
): Promise<Response> {
  const timeoutErr = new StorageError(
    'STORAGE_TIMEOUT',
    `${operationLabel} timed out after ${timeoutMs}ms`,
    504
  );
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(timeoutErr);
  }, timeoutMs);
  timer.unref?.();

  const upstreamSignal = init.signal;
  const onUpstreamAbort = () => controller.abort(upstreamSignal?.reason);
  if (upstreamSignal) {
    if (upstreamSignal.aborted) {
      clearTimeout(timer);
      controller.abort(upstreamSignal.reason);
    } else {
      upstreamSignal.addEventListener('abort', onUpstreamAbort, { once: true });
    }
  }

  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut || isTimeoutError(err)) {
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    upstreamSignal?.removeEventListener('abort', onUpstreamAbort);
  }
}
