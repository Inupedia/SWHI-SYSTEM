import type { Readable } from 'node:stream';
import type {
  ManagedStorageBackendConfig,
  ManagedStorageBackendKind,
  StorageConnectionTestResult,
  TestManagedStorageBackendInput,
  UpdateManagedStorageBackendInput,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import {
  ManagedPosixStorageAdapter,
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
import type { UpstreamOssTokenResolver } from './actor-context.js';
import { assertSafeResolvedStorageUrl } from './endpoint-guard.js';
import { invalidateStorageHealth, type StorageHealth } from './health.js';
import {
  decryptNasSecret,
  deriveNasEncryptionKey,
  encryptNasSecret,
} from './remote/crypto.js';
import { S3StorageAdapter, type S3StorageConfig } from './s3-adapter.js';
import { WG_OSS_KEY_PREFIX, WgOssStorageAdapter } from './wg-oss-adapter.js';

interface StorageSettingsRow {
  active_backend: ManagedStorageBackendKind;
  s3_endpoint: string | null;
  s3_bucket: string | null;
  s3_region: string | null;
  s3_access_key_id: string | null;
  s3_secret_ciphertext: string | null;
  s3_secret_iv: string | null;
  s3_secret_tag: string | null;
  s3_force_path_style: boolean;
}

const S3_SECRET_AAD = Buffer.from('v1:system:storage_settings:s3_secret', 'utf8');

export class DynamicManagedStorageAdapter implements ManagedStorageAdapter {
  readonly mode = 'managed' as const;
  readonly readOnly = false as const;

  private currentKind: ManagedStorageBackendKind;
  private s3Config: S3StorageConfig | null;
  private s3Adapter: S3StorageAdapter | null;
  private readonly posixAdapter: ManagedPosixStorageAdapter;
  private readonly wgOssAdapter: WgOssStorageAdapter | null;
  private readonly encryptionKey: Buffer;

  constructor(
    private readonly config: FileApiConfig,
    private readonly pool: Pool,
    tokens: UpstreamOssTokenResolver
  ) {
    this.encryptionKey = deriveNasEncryptionKey(config.nasCredentialsSecret || config.serviceSecret);
    this.posixAdapter = new ManagedPosixStorageAdapter(config.managedStorageRoot);
    this.wgOssAdapter = config.enterprise
      ? new WgOssStorageAdapter(config.enterprise, tokens, pool)
      : null;
    this.s3Config = config.s3 ?? null;
    this.s3Adapter = this.s3Config ? new S3StorageAdapter(this.s3Config) : null;

    if (config.managedBackend === 'wg_oss' && this.wgOssAdapter) {
      this.currentKind = 'wg_oss';
    } else if (config.managedBackend === 's3' && this.s3Adapter) {
      this.currentKind = 's3';
    } else {
      this.currentKind = 'posix';
    }
  }

  get backendKind(): ManagedStorageBackendKind {
    return this.currentKind;
  }

  private get activeAdapter(): ManagedStorageAdapter {
    if (this.currentKind === 'wg_oss' && this.wgOssAdapter) return this.wgOssAdapter;
    if (this.currentKind === 's3' && this.s3Adapter) return this.s3Adapter;
    return this.posixAdapter;
  }

  private resolveMultipartAdapter(
    storageKey?: string | null,
    storageUploadId?: string | null
  ): ManagedStorageAdapter {
    if (storageKey?.startsWith(WG_OSS_KEY_PREFIX)) {
      if (!this.wgOssAdapter) {
        throw new StorageError('MOUNT_UNAVAILABLE', '企业 wg-api 对象存储网关未配置，无法完成分片上传', 503);
      }
      return this.wgOssAdapter;
    }
    if (storageUploadId && this.s3Adapter) return this.s3Adapter;
    return this.posixAdapter;
  }

  private resolveObjectReadCandidates(storageKey: string): ManagedStorageAdapter[] {
    if (storageKey.startsWith(WG_OSS_KEY_PREFIX)) {
      if (!this.wgOssAdapter) {
        throw new StorageError('MOUNT_UNAVAILABLE', '企业 wg-api 对象存储网关未配置，无法读取该文件', 503);
      }
      return [this.wgOssAdapter];
    }
    if (this.currentKind === 's3' && this.s3Adapter) {
      return [this.s3Adapter, this.posixAdapter];
    }
    return this.s3Adapter ? [this.posixAdapter, this.s3Adapter] : [this.posixAdapter];
  }

  async loadPersistedSettings(): Promise<void> {
    const res = await this.pool
      .query<StorageSettingsRow>('SELECT * FROM fs_storage_settings WHERE singleton_id = 1')
      .catch(() => ({ rows: [] as StorageSettingsRow[] }));
    const row = res.rows[0];
    if (!row) return;

    if (
      row.s3_endpoint &&
      row.s3_bucket &&
      row.s3_region &&
      row.s3_access_key_id &&
      row.s3_secret_ciphertext &&
      row.s3_secret_iv &&
      row.s3_secret_tag
    ) {
      try {
        const secretAccessKey = decryptNasSecret(
          {
            ciphertext: row.s3_secret_ciphertext,
            iv: row.s3_secret_iv,
            tag: row.s3_secret_tag,
            keyVersion: 1,
          },
          this.encryptionKey,
          S3_SECRET_AAD
        );
        this.s3Config = {
          endpoint: row.s3_endpoint,
          bucket: row.s3_bucket,
          region: row.s3_region,
          accessKeyId: row.s3_access_key_id,
          secretAccessKey,
          forcePathStyle: row.s3_force_path_style,
        };
        this.s3Adapter = new S3StorageAdapter(this.s3Config);
      } catch {
        // Keep boot S3 config if persisted ciphertext cannot be decrypted
      }
    }

    if (row.active_backend === 'wg_oss' && this.wgOssAdapter) {
      this.currentKind = 'wg_oss';
    } else if (row.active_backend === 's3' && this.s3Adapter) {
      this.currentKind = 's3';
    } else if (row.active_backend === 'posix') {
      this.currentKind = 'posix';
    }
    invalidateStorageHealth(this);
  }

  getBackendConfigSnapshot(): ManagedStorageBackendConfig {
    let wgOssEndpointHost: string | null = null;
    if (this.config.enterprise?.resourceBaseUrl) {
      try {
        const u = new URL(this.config.enterprise.resourceBaseUrl);
        wgOssEndpointHost = `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
      } catch {
        wgOssEndpointHost = this.config.enterprise.resourceBaseUrl;
      }
    }
    return {
      activeBackend: this.currentKind,
      wgOssConfigured: Boolean(this.wgOssAdapter),
      wgOssEndpointHost,
      s3Configured: Boolean(this.s3Config),
      s3Endpoint: this.s3Config?.endpoint ?? null,
      s3Bucket: this.s3Config?.bucket ?? null,
      s3Region: this.s3Config?.region ?? null,
      s3AccessKeyId: this.s3Config?.accessKeyId ?? null,
      s3HasSecretAccessKey: Boolean(this.s3Config?.secretAccessKey),
      s3ForcePathStyle: this.s3Config?.forcePathStyle ?? true,
    };
  }

  private async buildCandidateS3Config(
    input?: UpdateManagedStorageBackendInput['s3']
  ): Promise<S3StorageConfig> {
    if (!input && this.s3Config) return this.s3Config;
    if (!input) {
      throw new StorageError('STORAGE_ERROR', '切换到 S3 对象存储前请填写完整的 Endpoint、Bucket 与访问密钥', 400);
    }
    const cleanEndpoint = await assertSafeResolvedStorageUrl(input.endpoint, 'S3 Endpoint');
    const secretAccessKey = input.secretAccessKey?.trim() || this.s3Config?.secretAccessKey;
    if (!secretAccessKey) {
      throw new StorageError('STORAGE_ERROR', '首次配置 S3 对象存储必须提供 Secret Access Key', 400);
    }
    return {
      endpoint: cleanEndpoint,
      bucket: input.bucket.trim(),
      region: input.region.trim() || 'us-east-1',
      accessKeyId: input.accessKeyId.trim(),
      secretAccessKey,
      forcePathStyle: input.forcePathStyle,
    };
  }

  async testCandidateBackend(
    input: TestManagedStorageBackendInput
  ): Promise<StorageConnectionTestResult> {
    if (input.activeBackend === 'wg_oss') {
      if (!this.wgOssAdapter) {
        return {
          ok: false,
          status: 'offline',
          message: '当前环境未配置 ENTERPRISE_BASE_URL（wg-api 网关地址），无法启用企业对象存储。',
        };
      }
      const h = await this.wgOssAdapter.health();
      return {
        ok: h.status === 'online',
        status: h.status,
        message:
          h.status === 'online'
            ? `已连通企业 wg-api 对象存储网关（${this.config.enterprise?.resourceBaseUrl}）`
            : '无法连通企业 wg-api 对象存储网关，请检查内网路由或服务状态。',
      };
    }

    if (input.activeBackend === 's3') {
      const candidateCfg = await this.buildCandidateS3Config(input.s3);
      const candidate = new S3StorageAdapter(candidateCfg);
      const h = await candidate.health();
      return {
        ok: h.status === 'online',
        status: h.status,
        message:
          h.status === 'online'
            ? `S3 兼容存储桶 "${candidateCfg.bucket}" 连通校验通过`
            : `无法访问 S3 存储桶 "${candidateCfg.bucket}"，请检查 Endpoint、Bucket 名称与 AK/SK 权限`,
      };
    }

    const h = await this.posixAdapter.health();
    return {
      ok: h.status === 'online',
      status: h.status,
      message: h.status === 'online' ? '服务器本地托管持久卷读写正常' : '本地托管目录不可写或离线',
      ...(h.capacityBytes !== undefined ? { capacityBytes: h.capacityBytes } : {}),
      ...(h.availableBytes !== undefined ? { availableBytes: h.availableBytes } : {}),
    };
  }

  async updateBackendSettings(
    input: UpdateManagedStorageBackendInput,
    actorUserId?: string | null
  ): Promise<void> {
    if (input.activeBackend === 'wg_oss' && !this.wgOssAdapter) {
      throw new StorageError('STORAGE_ERROR', '当前环境未配置企业 wg-api 网关地址，无法切换到 wg-api 存储', 400);
    }

    let nextS3 = this.s3Config;
    if (input.s3 || input.activeBackend === 's3') {
      nextS3 = await this.buildCandidateS3Config(input.s3);
      const candidate = new S3StorageAdapter(nextS3);
      if (input.activeBackend === 's3') {
        const h = await candidate.health();
        if (h.status !== 'online') {
          throw new StorageError(
            'MOUNT_UNAVAILABLE',
            `S3 存储桶 "${nextS3.bucket}" 连通校验未通过，已阻止切换以免影响文件上传`,
            503
          );
        }
      }
      await candidate.ensureReady();
      this.s3Config = nextS3;
      this.s3Adapter = candidate;
    }

    if (input.activeBackend === 'wg_oss' && this.wgOssAdapter) {
      await this.wgOssAdapter.ensureReady();
    }

    const encrypted = nextS3
      ? encryptNasSecret(nextS3.secretAccessKey, this.encryptionKey, S3_SECRET_AAD)
      : null;

    await this.pool.query(
      `INSERT INTO fs_storage_settings (
         singleton_id, active_backend, s3_endpoint, s3_bucket, s3_region,
         s3_access_key_id, s3_secret_ciphertext, s3_secret_iv, s3_secret_tag,
         s3_force_path_style, updated_by_user_id, updated_at
       ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::uuid, now())
       ON CONFLICT (singleton_id) DO UPDATE SET
         active_backend = EXCLUDED.active_backend,
         s3_endpoint = EXCLUDED.s3_endpoint,
         s3_bucket = EXCLUDED.s3_bucket,
         s3_region = EXCLUDED.s3_region,
         s3_access_key_id = EXCLUDED.s3_access_key_id,
         s3_secret_ciphertext = EXCLUDED.s3_secret_ciphertext,
         s3_secret_iv = EXCLUDED.s3_secret_iv,
         s3_secret_tag = EXCLUDED.s3_secret_tag,
         s3_force_path_style = EXCLUDED.s3_force_path_style,
         updated_by_user_id = EXCLUDED.updated_by_user_id,
         updated_at = now()`,
      [
        input.activeBackend,
        nextS3?.endpoint ?? null,
        nextS3?.bucket ?? null,
        nextS3?.region ?? null,
        nextS3?.accessKeyId ?? null,
        encrypted?.ciphertext ?? null,
        encrypted?.iv ?? null,
        encrypted?.tag ?? null,
        nextS3?.forcePathStyle ?? true,
        actorUserId ?? null,
      ]
    );

    this.currentKind = input.activeBackend;
    invalidateStorageHealth(this);
  }

  async ensureReady(): Promise<void> {
    await this.posixAdapter.ensureReady();
    await this.loadPersistedSettings();
    if (this.wgOssAdapter) await this.wgOssAdapter.ensureReady();
    if (this.currentKind === 's3' && this.s3Adapter) await this.s3Adapter.ensureReady();
  }

  health(): Promise<StorageHealth> {
    return this.activeAdapter.health();
  }

  putStream(source: Readable, maxBytes: number, id?: string): Promise<StoredObjectResult> {
    return this.activeAdapter.putStream(source, maxBytes, id);
  }

  putBuffer(buffer: Buffer): Promise<StoredObjectResult> {
    return this.activeAdapter.putBuffer(buffer);
  }

  async stat(storageKey: string): Promise<StorageStatResult> {
    const candidates = this.resolveObjectReadCandidates(storageKey);
    let last: StorageStatResult = { exists: false, sizeBytes: 0, mtimeMs: 0, fingerprint: '' };
    for (const candidate of candidates) {
      last = await candidate.stat(storageKey);
      if (last.exists) return last;
    }
    return last;
  }

  async openReadStream(storageKey: string, range?: ByteRangeRequest): Promise<ReadStreamResult> {
    const candidates = this.resolveObjectReadCandidates(storageKey);
    for (let i = 0; i < candidates.length - 1; i++) {
      const candidate = candidates[i]!;
      const st = await candidate.stat(storageKey);
      if (st.exists) return candidate.openReadStream(storageKey, range);
    }
    return candidates[candidates.length - 1]!.openReadStream(storageKey, range);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const candidates = this.resolveObjectReadCandidates(storageKey);
    await candidates[0]!.deleteObject(storageKey);
    for (const fallback of candidates.slice(1)) {
      await fallback.deleteObject(storageKey).catch(() => {});
    }
  }

  putUploadChunk(id: string, offset: number, bytes: Buffer): Promise<void> {
    return this.activeAdapter.putUploadChunk(id, offset, bytes);
  }

  readResumableUpload(id: string): Readable {
    return this.activeAdapter.readResumableUpload(id);
  }

  hasResumableUpload(id: string, expectedBytes: number): Promise<boolean> {
    return this.activeAdapter.hasResumableUpload(id, expectedBytes);
  }

  removeResumableUpload(id: string): Promise<void> {
    return this.activeAdapter.removeResumableUpload(id);
  }

  async discardUpload(id: string): Promise<void> {
    await this.activeAdapter.discardUpload(id);
    if (this.activeAdapter !== this.posixAdapter) {
      await this.posixAdapter.discardUpload(id).catch(() => {});
    }
  }

  initMultipartUpload(
    uploadId: string,
    objectId: string,
    mimeType: string
  ): Promise<{ storageUploadId: string | null; storageKey: string }> {
    return this.activeAdapter.initMultipartUpload(uploadId, objectId, mimeType);
  }

  uploadPartStream(input: UploadPartStreamInput): Promise<UploadedPartResult> {
    return this.resolveMultipartAdapter(input.storageKey, input.storageUploadId).uploadPartStream(
      input
    );
  }

  verifyMultipartPartsPresent(
    uploadId: string,
    storageKey: string,
    storageUploadId: string | null,
    parts: Array<{ partIndex: number; sizeBytes: number; tempKey: string | null }>
  ): Promise<boolean> {
    return this.resolveMultipartAdapter(storageKey, storageUploadId).verifyMultipartPartsPresent(
      uploadId,
      storageKey,
      storageUploadId,
      parts
    );
  }

  completeMultipartUpload(input: CompleteMultipartUploadInput): Promise<StoredObjectResult> {
    return this.resolveMultipartAdapter(
      input.storageKey,
      input.storageUploadId
    ).completeMultipartUpload(input);
  }

  abortMultipartUpload(
    uploadId: string,
    storageKey?: string | null,
    storageUploadId?: string | null
  ): Promise<void> {
    return this.resolveMultipartAdapter(storageKey, storageUploadId).abortMultipartUpload(
      uploadId,
      storageKey,
      storageUploadId
    );
  }
}
