import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { Pool } from 'pg';
import type { EnterpriseOssGatewayConfig } from '../config/env.js';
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
import { getStorageActorContext, type UpstreamOssTokenResolver } from './actor-context.js';
import type { StorageHealth } from './health.js';
import {
  createRangeSliceStream,
  parseSafeInt64Json,
  WgOssLocalStaging,
} from './wg-oss-staging.js';

export { parseSafeInt64Json };

export const WG_OSS_KEY_PREFIX = 'wg-oss/';

export function extractWgOssId(storageKey: string | null | undefined): string | null {
  if (!storageKey || !storageKey.startsWith(WG_OSS_KEY_PREFIX)) return null;
  const ossId = storageKey.slice(WG_OSS_KEY_PREFIX.length).trim();
  return ossId.length > 0 ? ossId : null;
}

interface WgUploadEnvelope {
  code?: number;
  msg?: string;
  data?: { ossId?: string | number };
}

interface WgListByIdsEnvelope {
  code?: number;
  data?: Array<{ ossId?: string | number; fileSize?: string | number }>;
}

export class WgOssStorageAdapter implements ManagedStorageAdapter {
  readonly mode = 'managed' as const;
  readonly readOnly = false as const;
  readonly backendKind = 'wg_oss' as const;

  private readonly staging: WgOssLocalStaging;
  private readonly sizeCache = new Map<string, { sizeBytes: number; expiresAt: number }>();
  private readonly fetchImpl: typeof fetch;

  private cacheObjectSize(ossId: string, sizeBytes: number): void {
    if (!this.sizeCache.has(ossId) && this.sizeCache.size >= 500) {
      const oldest = this.sizeCache.keys().next().value;
      if (oldest) this.sizeCache.delete(oldest);
    }
    this.sizeCache.set(ossId, { sizeBytes, expiresAt: Date.now() + 30_000 });
  }

  constructor(
    private readonly gateway: EnterpriseOssGatewayConfig,
    private readonly tokens: UpstreamOssTokenResolver,
    private readonly pool?: Pool,
    options?: { tempDir?: string; fetchImpl?: typeof fetch }
  ) {
    const tempDir = options?.tempDir ?? path.join(os.tmpdir(), 'swhi-files-wg-oss-tmp');
    this.staging = new WgOssLocalStaging(tempDir);
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  private buildHeaders(accessToken?: string | null, extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { ...(extra ?? {}) };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (this.gateway.appId) headers.appid = this.gateway.appId;
    if (this.gateway.clientId) headers.clientid = this.gateway.clientId;
    return headers;
  }

  async ensureReady(): Promise<void> {
    await this.staging.ensureDirs();
    await this.staging.pruneStaleStaging().catch(() => 0);
  }

  async health(): Promise<StorageHealth> {
    try {
      const token = await this.tokens.resolveOptionalToken();
      const res = await this.fetchImpl(`${this.gateway.resourceBaseUrl}/resource/oss/listByIds/1`, {
        method: 'GET',
        headers: this.buildHeaders(token, { Accept: 'application/json' }),
        signal: AbortSignal.timeout(2500),
      });
      return { status: res.status >= 500 ? 'degraded' : 'online', backing: 'wg_oss' };
    } catch {
      return { status: 'offline', backing: 'wg_oss' };
    }
  }

  private async findReusableWgOssKey(sizeBytes: number, sha256: string): Promise<string | null> {
    if (!this.pool || !sha256) return null;
    const res = await this.pool
      .query<{ storage_key: string }>(
        `SELECT storage_key
         FROM fs_blobs
         WHERE storage_key LIKE 'wg-oss/%'
           AND sha256 = $1
           AND size_bytes = $2
           AND state = 'active'
         ORDER BY canonical DESC, created_at ASC
         LIMIT 1`,
        [sha256, sizeBytes]
      )
      .catch(() => ({ rows: [] as Array<{ storage_key: string }> }));
    return res.rows[0]?.storage_key ?? null;
  }

  private async uploadFileFromDisk(tmpPath: string, sizeBytes: number, sha256: string): Promise<StoredObjectResult> {
    const existingWgKey = await this.findReusableWgOssKey(sizeBytes, sha256);
    const existingOssId = extractWgOssId(existingWgKey);
    if (existingWgKey && existingOssId) {
      this.cacheObjectSize(existingOssId, sizeBytes);
      return {
        storageKey: existingWgKey,
        sizeBytes,
        sha256,
        etag: `"${sha256}"`,
      };
    }

    const fileName = getStorageActorContext()?.uploadFileName?.trim() || 'document.bin';
    const attempt = async (retryOn401: boolean): Promise<string> => {
      const accessToken = await this.tokens.requireToken();
      const form = new FormData();
      form.set('file', await fs.openAsBlob(tmpPath), fileName);

      const res = await this.fetchImpl(`${this.gateway.resourceBaseUrl}/resource/oss/upload`, {
        method: 'POST',
        headers: this.buildHeaders(accessToken, { Accept: 'application/json' }),
        body: form,
        signal: AbortSignal.timeout(Math.max(600_000, this.gateway.timeoutMs * 10)),
      });
      const text = await res.text();
      let parsed: WgUploadEnvelope | null = null;
      try {
        parsed = text ? (parseSafeInt64Json(text) as WgUploadEnvelope) : null;
      } catch {
        parsed = null;
      }
      if ((res.status === 401 || parsed?.code === 401) && retryOn401) {
        this.tokens.evictCurrentActor();
        return attempt(false);
      }
      const code = parsed?.code ?? res.status;
      const ossId =
        typeof parsed?.data?.ossId === 'string'
          ? parsed.data.ossId.trim()
          : typeof parsed?.data?.ossId === 'number'
            ? String(parsed.data.ossId)
            : '';
      if (!res.ok || (code !== 200 && code !== 0) || !ossId) {
        if (res.status === 413 || code === 413) {
          throw new StorageError(
            'PAYLOAD_TOO_LARGE',
            parsed?.msg || '文件体积超出企业 wg-api 对象存储网关单次上传上限',
            413
          );
        }
        throw new StorageError(
          'STORAGE_ERROR',
          parsed?.msg || `企业 wg-api 对象存储上传失败（HTTP ${res.status}）`,
          res.status === 401 || code === 401 ? 503 : 502
        );
      }
      return ossId;
    };

    const ossId = await attempt(true);
    this.cacheObjectSize(ossId, sizeBytes);
    return {
      storageKey: `${WG_OSS_KEY_PREFIX}${ossId}`,
      sizeBytes,
      sha256,
      etag: `"${sha256}"`,
    };
  }

  async putStream(source: Readable, maxBytes: number, id?: string): Promise<StoredObjectResult> {
    await this.ensureReady();
    const tmpPath = path.join(this.staging.tempDir, `stage-${id ?? randomUUID()}.tmp`);
    const hash = createHash('sha256');
    let sizeBytes = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        sizeBytes += chunk.byteLength;
        if (sizeBytes > maxBytes) {
          cb(new StorageError('PAYLOAD_TOO_LARGE', 'File exceeds maximum upload size', 413));
          return;
        }
        hash.update(chunk);
        cb(null, chunk);
      },
    });
    try {
      await pipeline(source, limiter, fs.createWriteStream(tmpPath, { flags: 'w' }));
      return await this.uploadFileFromDisk(tmpPath, sizeBytes, hash.digest('hex'));
    } finally {
      await fsp.unlink(tmpPath).catch(() => {});
    }
  }

  async putBuffer(buffer: Buffer): Promise<StoredObjectResult> {
    return this.putStream(Readable.from(buffer), buffer.byteLength + 1);
  }

  private async lookupDbSizeBytes(storageKey: string): Promise<number | null> {
    if (!this.pool) return null;
    const res = await this.pool
      .query<{ size_bytes: string }>(
        `SELECT size_bytes::text FROM fs_file_versions WHERE storage_key = $1 ORDER BY created_at DESC LIMIT 1`,
        [storageKey]
      )
      .catch(() => ({ rows: [] as Array<{ size_bytes: string }> }));
    const n = res.rows[0] ? Number(res.rows[0].size_bytes) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  async stat(storageKey: string): Promise<StorageStatResult> {
    const ossId = extractWgOssId(storageKey);
    if (!ossId) return { exists: false, sizeBytes: 0, mtimeMs: 0, fingerprint: '' };

    const cached = this.sizeCache.get(ossId);
    if (cached && cached.expiresAt > Date.now()) {
      return { exists: true, sizeBytes: cached.sizeBytes, mtimeMs: Date.now(), fingerprint: ossId };
    }

    const token = await this.tokens.resolveOptionalToken();
    if (!token) {
      const dbSize = await this.lookupDbSizeBytes(storageKey);
      if (dbSize === null) return { exists: false, sizeBytes: 0, mtimeMs: 0, fingerprint: '' };
      return { exists: true, sizeBytes: dbSize, mtimeMs: Date.now(), fingerprint: ossId };
    }

    const res = await this.fetchImpl(
      `${this.gateway.resourceBaseUrl}/resource/oss/listByIds/${encodeURIComponent(ossId)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(token, { Accept: 'application/json' }),
        signal: AbortSignal.timeout(this.gateway.timeoutMs),
      }
    );
    const text = await res.text();
    let parsed: WgListByIdsEnvelope | null = null;
    try {
      parsed = text ? (parseSafeInt64Json(text) as WgListByIdsEnvelope) : null;
    } catch {
      parsed = null;
    }
    if (res.status === 401 || parsed?.code === 401) {
      this.tokens.evictCurrentActor();
      throw new StorageError('MOUNT_UNAVAILABLE', '企业 wg-api 会话令牌已失效，请重新登录桌面后重试。', 503);
    }
    if (!res.ok || (parsed?.code !== undefined && parsed.code !== 200 && parsed.code !== 0)) {
      throw new StorageError('STORAGE_ERROR', `企业 wg-api 元数据查询失败（HTTP ${res.status}）`, 502);
    }
    const item = Array.isArray(parsed?.data)
      ? parsed.data.find((it) => String(it.ossId ?? '') === ossId) ?? parsed.data[0]
      : undefined;
    if (!item) {
      return { exists: false, sizeBytes: 0, mtimeMs: 0, fingerprint: '' };
    }
    const upstreamSize = Number(item.fileSize ?? 0);
    const sizeBytes =
      Number.isFinite(upstreamSize) && upstreamSize > 0
        ? upstreamSize
        : (await this.lookupDbSizeBytes(storageKey)) ?? 0;
    this.cacheObjectSize(ossId, sizeBytes);
    return { exists: true, sizeBytes, mtimeMs: Date.now(), fingerprint: ossId };
  }

  async openReadStream(storageKey: string, range?: ByteRangeRequest): Promise<ReadStreamResult> {
    const ossId = extractWgOssId(storageKey);
    if (!ossId) throw new StorageError('NOT_FOUND', 'Invalid wg-oss storage key', 404);

    const st = await this.stat(storageKey);
    if (!st.exists) throw new StorageError('NOT_FOUND', 'Underlying wg-api OSS object not found', 404);

    const token = await this.tokens.requireToken();
    const res = await this.fetchImpl(
      `${this.gateway.resourceBaseUrl}/resource/oss/download/${encodeURIComponent(ossId)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(
          token,
          range ? { Range: `bytes=${range.start}-${range.end}` } : undefined
        ),
        signal: AbortSignal.timeout(Math.max(600_000, this.gateway.timeoutMs * 10)),
      }
    );

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const hasDisposition = Boolean(res.headers.get('content-disposition'));
    if (!res.ok || (!hasDisposition && contentType.includes('application/json'))) {
      const errText = await res.text().catch(() => '');
      if (res.status === 401 || errText.includes('"code":401')) {
        this.tokens.evictCurrentActor();
      }
      if (res.status === 404) throw new StorageError('NOT_FOUND', '企业对象存储中未找到该文件', 404);
      throw new StorageError(
        'STORAGE_ERROR',
        `读取企业 wg-api 文件流失败（HTTP ${res.status}）${errText ? `: ${errText.slice(0, 120)}` : ''}`,
        502
      );
    }
    if (!res.body) throw new StorageError('STORAGE_ERROR', '企业 wg-api 返回了空响应流', 502);

    const rawStream = Readable.fromWeb(res.body as unknown as WebReadableStream);
    const totalSize = st.sizeBytes > 0 ? st.sizeBytes : Number(res.headers.get('content-length') ?? 0);

    if (range) {
      const clampedEnd = totalSize > 0 ? Math.min(range.end, totalSize - 1) : range.end;
      if (res.status === 206) {
        return { stream: rawStream, totalSize, start: range.start, end: clampedEnd, isPartial: true };
      }
      const slicer = createRangeSliceStream(range.start, clampedEnd, () => rawStream.destroy());
      rawStream.on('error', (err) => slicer.destroy(err));
      slicer.once('close', () => {
        if (!rawStream.destroyed) rawStream.destroy();
      });
      rawStream.pipe(slicer);
      return { stream: slicer, totalSize, start: range.start, end: clampedEnd, isPartial: true };
    }

    return { stream: rawStream, totalSize, start: 0, end: Math.max(0, totalSize - 1), isPartial: false };
  }

  async deleteObject(storageKey: string): Promise<void> {
    const ossId = extractWgOssId(storageKey);
    if (!ossId) return;
    this.sizeCache.delete(ossId);

    const attempt = async (retryOn401: boolean): Promise<void> => {
      const token = await this.tokens.resolveServiceOrActorToken({
        serviceToken: this.gateway.serviceToken,
        serviceUserId: this.gateway.serviceUserId,
      });
      if (!token) {
        throw new StorageError(
          'MOUNT_UNAVAILABLE',
          '缺少企业 wg-api 服务访问凭证（ENTERPRISE_SERVICE_TOKEN / ENTERPRISE_SERVICE_USER_ID），无法执行物理对象删除',
          503
        );
      }

      const res = await this.fetchImpl(
        `${this.gateway.resourceBaseUrl}/resource/oss/${encodeURIComponent(ossId)}`,
        {
          method: 'DELETE',
          headers: this.buildHeaders(token, { Accept: 'application/json' }),
          signal: AbortSignal.timeout(this.gateway.timeoutMs),
        }
      );
      if (res.status === 404) return;

      const text = await res.text().catch(() => '');
      let parsed: { code?: number; msg?: string } | null = null;
      try {
        parsed = text ? (parseSafeInt64Json(text) as { code?: number; msg?: string }) : null;
      } catch {
        parsed = null;
      }

      if (res.status === 401 || parsed?.code === 401) {
        this.tokens.evictServiceUser(this.gateway.serviceUserId);
        this.tokens.evictCurrentActor();
        if (retryOn401 && this.gateway.serviceUserId) {
          return attempt(false);
        }
        throw new StorageError(
          'MOUNT_UNAVAILABLE',
          '企业 wg-api 删除凭证已失效或无权限',
          503
        );
      }

      if (!res.ok || (parsed?.code !== undefined && parsed.code !== 200 && parsed.code !== 0)) {
        throw new StorageError(
          'STORAGE_ERROR',
          parsed?.msg || `企业 wg-api 物理对象删除失败（HTTP ${res.status}）`,
          502
        );
      }
    };

    await attempt(true);
  }

  putUploadChunk(id: string, offset: number, bytes: Buffer): Promise<void> {
    return this.staging.putUploadChunk(id, offset, bytes);
  }

  readResumableUpload(id: string): Readable {
    return this.staging.readResumableUpload(id);
  }

  hasResumableUpload(id: string, expectedBytes: number): Promise<boolean> {
    return this.staging.hasResumableUpload(id, expectedBytes);
  }

  removeResumableUpload(id: string): Promise<void> {
    return this.staging.removeResumableUpload(id);
  }

  async discardUpload(id: string): Promise<void> {
    await Promise.all([
      this.staging.removeResumableUpload(id),
      this.staging.removeStageTempFile(id),
      this.staging.cleanupMultipartDir(id),
    ]);
  }

  async initMultipartUpload(
    uploadId: string,
    objectId: string
  ): Promise<{ storageUploadId: string | null; storageKey: string }> {
    await this.ensureReady();
    await fsp.mkdir(this.staging.multipartDirPath(uploadId), { recursive: true });
    return { storageUploadId: uploadId, storageKey: `${WG_OSS_KEY_PREFIX}staging-${objectId}` };
  }

  uploadPartStream(input: UploadPartStreamInput): Promise<UploadedPartResult> {
    return this.staging.uploadPartStream(input);
  }

  verifyMultipartPartsPresent(
    uploadId: string,
    _storageKey: string,
    _storageUploadId: string | null,
    parts: Array<{ partIndex: number; sizeBytes: number; tempKey: string | null }>
  ): Promise<boolean> {
    return this.staging.verifyMultipartPartsPresent(uploadId, parts);
  }

  async completeMultipartUpload(input: CompleteMultipartUploadInput): Promise<StoredObjectResult> {
    const { assembledPath, totalWritten, sha256 } = await this.staging.assembleMultipartFile(input);
    try {
      const stored = await this.uploadFileFromDisk(assembledPath, totalWritten, sha256);
      await this.staging.cleanupMultipartDir(input.uploadId);
      return stored;
    } finally {
      await fsp.unlink(assembledPath).catch(() => {});
    }
  }

  abortMultipartUpload(uploadId: string): Promise<void> {
    return this.staging.cleanupMultipartDir(uploadId);
  }
}
