import path from 'node:path';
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
import {
  buildManagedBackendConfigSnapshot,
  decryptS3ConfigFromBackendRecord,
  loadPersistedStorageState,
  persistStorageSettingsSnapshot,
  syncActiveBackendToRegistry,
} from './backend-registry.js';
import { buildBackendIdentityKey, type StorageBackendRecord } from './blobs.js';
import { assertSafeResolvedStorageUrl } from './endpoint-guard.js';
import { invalidateStorageHealth, type StorageHealth } from './health.js';
import { deriveNasEncryptionKey } from './remote/crypto.js';
import { S3StorageAdapter, type S3StorageConfig } from './s3-adapter.js';
import { WG_OSS_KEY_PREFIX, WgOssStorageAdapter } from './wg-oss-adapter.js';

export class DynamicManagedStorageAdapter implements ManagedStorageAdapter {
  readonly mode = 'managed' as const;
  readonly readOnly = false as const;

  private currentKind: ManagedStorageBackendKind;
  private activeBackendId: string | null = null;
  private s3Config: S3StorageConfig | null;
  private s3Adapter: S3StorageAdapter | null;
  private readonly s3AdaptersByIdentity = new Map<string, S3StorageAdapter>();
  private readonly posixAdapter: ManagedPosixStorageAdapter;
  private readonly wgOssAdapter: WgOssStorageAdapter | null;
  private readonly encryptionKey: Buffer;

  constructor(
    private readonly config: FileApiConfig,
    private readonly pool: Pool,
    tokens: UpstreamOssTokenResolver
  ) {
    this.encryptionKey = deriveNasEncryptionKey(
      config.nasCredentialsSecret || config.serviceSecret
    );
    this.posixAdapter = new ManagedPosixStorageAdapter(config.managedStorageRoot);
    this.wgOssAdapter = config.enterprise
      ? new WgOssStorageAdapter(config.enterprise, tokens, pool, {
          tempDir: path.join(config.managedStorageRoot, 'tmp', 'wg-oss'),
        })
      : null;
    this.s3Config = config.s3 ?? null;
    this.s3Adapter = this.s3Config ? new S3StorageAdapter(this.s3Config) : null;
    if (this.s3Config && this.s3Adapter) {
      this.s3AdaptersByIdentity.set(buildBackendIdentityKey('s3', this.s3Config), this.s3Adapter);
    }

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

  get currentBackendId(): string | null {
    return this.activeBackendId;
  }

  private get activeAdapter(): ManagedStorageAdapter {
    if (this.currentKind === 'wg_oss' && this.wgOssAdapter) return this.wgOssAdapter;
    if (this.currentKind === 's3' && this.s3Adapter) return this.s3Adapter;
    return this.posixAdapter;
  }

  getAdapterForBackendRecord(
    backend: Pick<StorageBackendRecord, 'id' | 'kind' | 'identityKey' | 'configRef'>
  ): ManagedStorageAdapter | null {
    if (backend.kind === 'posix') return this.posixAdapter;
    if (backend.kind === 'wg_oss') return this.wgOssAdapter;

    const cached = this.s3AdaptersByIdentity.get(backend.identityKey);
    if (cached) return cached;

    const hydratedCfg = decryptS3ConfigFromBackendRecord(backend, this.encryptionKey);
    if (hydratedCfg) {
      const inst = new S3StorageAdapter(hydratedCfg);
      this.s3AdaptersByIdentity.set(backend.identityKey, inst);
      return inst;
    }

    if (
      this.s3Config &&
      this.s3Adapter &&
      backend.identityKey === buildBackendIdentityKey('s3', this.s3Config)
    ) {
      return this.s3Adapter;
    }
    return null;
  }

  private resolveMultipartAdapter(
    storageKey?: string | null,
    storageUploadId?: string | null
  ): ManagedStorageAdapter {
    if (storageKey?.startsWith(WG_OSS_KEY_PREFIX)) {
      if (!this.wgOssAdapter) {
        throw new StorageError(
          'MOUNT_UNAVAILABLE',
          '企业 wg-api 对象存储网关未配置，无法完成分片上传',
          503
        );
      }
      return this.wgOssAdapter;
    }
    if (storageUploadId && this.s3Adapter) return this.s3Adapter;
    return this.posixAdapter;
  }

  private resolveObjectReadCandidates(storageKey: string): ManagedStorageAdapter[] {
    if (storageKey.startsWith(WG_OSS_KEY_PREFIX)) {
      if (!this.wgOssAdapter) {
        throw new StorageError(
          'MOUNT_UNAVAILABLE',
          '企业 wg-api 对象存储网关未配置，无法读取该文件',
          503
        );
      }
      return [this.wgOssAdapter];
    }
    const s3Candidates = [...this.s3AdaptersByIdentity.values()];
    if (this.s3Adapter && !s3Candidates.includes(this.s3Adapter)) {
      s3Candidates.unshift(this.s3Adapter);
    }
    if (this.currentKind === 's3' && this.s3Adapter) {
      const ordered = [
        this.s3Adapter,
        ...s3Candidates.filter((a) => a !== this.s3Adapter),
        this.posixAdapter,
      ];
      return ordered;
    }
    return [this.posixAdapter, ...s3Candidates];
  }

  async loadPersistedSettings(): Promise<void> {
    const loaded = await loadPersistedStorageState(this.pool, this.encryptionKey);
    for (const [idKey, inst] of loaded.hydratedS3Adapters.entries()) {
      this.s3AdaptersByIdentity.set(idKey, inst);
    }
    if (loaded.s3Config) {
      this.s3Config = loaded.s3Config;
      const idKey = buildBackendIdentityKey('s3', loaded.s3Config);
      this.s3Adapter = this.s3AdaptersByIdentity.get(idKey) ?? new S3StorageAdapter(loaded.s3Config);
      this.s3AdaptersByIdentity.set(idKey, this.s3Adapter);
    }
    if (loaded.activeBackend === 'wg_oss' && this.wgOssAdapter) {
      this.currentKind = 'wg_oss';
    } else if (loaded.activeBackend === 's3' && this.s3Adapter) {
      this.currentKind = 's3';
    } else if (loaded.activeBackend === 'posix') {
      this.currentKind = 'posix';
    }
    invalidateStorageHealth(this);
  }

  getBackendConfigSnapshot(): ManagedStorageBackendConfig {
    return buildManagedBackendConfigSnapshot({
      activeBackend: this.currentKind,
      config: this.config,
      wgOssConfigured: Boolean(this.wgOssAdapter),
      s3Config: this.s3Config,
    });
  }

  private async buildCandidateS3Config(
    input?: UpdateManagedStorageBackendInput['s3']
  ): Promise<S3StorageConfig> {
    if (!input && this.s3Config) return this.s3Config;
    if (!input) {
      throw new StorageError(
        'STORAGE_ERROR',
        '切换到 S3 对象存储前请填写完整的 Endpoint、Bucket 与访问密钥',
        400
      );
    }
    const cleanEndpoint = await assertSafeResolvedStorageUrl(input.endpoint, 'S3 Endpoint');
    const secretAccessKey = input.secretAccessKey?.trim() || this.s3Config?.secretAccessKey;
    if (!secretAccessKey) {
      throw new StorageError(
        'STORAGE_ERROR',
        '首次配置 S3 对象存储必须提供 Secret Access Key',
        400
      );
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
          message:
            '当前环境未配置 ENTERPRISE_BASE_URL（wg-api 网关地址），无法启用企业对象存储。',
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
        ...(h.capacityBytes !== undefined ? { capacityBytes: h.capacityBytes } : {}),
        ...(h.usedBytes !== undefined ? { usedBytes: h.usedBytes } : {}),
        ...(h.availableBytes !== undefined ? { availableBytes: h.availableBytes } : {}),
        ...(h.usagePercent !== undefined ? { usagePercent: h.usagePercent } : {}),
        ...(h.onlineDisks !== undefined ? { onlineDisks: h.onlineDisks } : {}),
        ...(h.offlineDisks !== undefined ? { offlineDisks: h.offlineDisks } : {}),
        ...(h.serverVersion !== undefined ? { serverVersion: h.serverVersion } : {}),
      };
    }

    const h = await this.posixAdapter.health();
    return {
      ok: h.status === 'online',
      status: h.status,
      message:
        h.status === 'online' ? '服务器本地托管持久卷读写正常' : '本地托管目录不可写或离线',
      ...(h.capacityBytes !== undefined ? { capacityBytes: h.capacityBytes } : {}),
      ...(h.usedBytes !== undefined ? { usedBytes: h.usedBytes } : {}),
      ...(h.availableBytes !== undefined ? { availableBytes: h.availableBytes } : {}),
      ...(h.usagePercent !== undefined ? { usagePercent: h.usagePercent } : {}),
    };
  }

  async updateBackendSettings(
    input: UpdateManagedStorageBackendInput,
    actorUserId?: string | null
  ): Promise<void> {
    if (input.activeBackend === 'wg_oss' && !this.wgOssAdapter) {
      throw new StorageError(
        'STORAGE_ERROR',
        '当前环境未配置企业 wg-api 网关地址，无法切换到 wg-api 存储',
        400
      );
    }

    let nextS3 = this.s3Config;
    let nextS3Adapter = this.s3Adapter;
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
      nextS3Adapter = candidate;
    }

    if (input.activeBackend === 'wg_oss' && this.wgOssAdapter) {
      await this.wgOssAdapter.ensureReady();
    }

    // Persist atomically to PostgreSQL BEFORE mutating in-memory active adapter to prevent split-brain
    const synced = await persistStorageSettingsSnapshot(this.pool, {
      activeBackend: input.activeBackend,
      s3Config: nextS3,
      encryptionKey: this.encryptionKey,
      actorUserId: actorUserId ?? null,
    });

    if (nextS3 && nextS3Adapter) {
      this.s3Config = nextS3;
      this.s3Adapter = nextS3Adapter;
      this.s3AdaptersByIdentity.set(buildBackendIdentityKey('s3', nextS3), nextS3Adapter);
    }
    if (synced) this.activeBackendId = synced.id;

    this.currentKind = input.activeBackend;
    invalidateStorageHealth(this);
  }

  async ensureReady(): Promise<void> {
    await this.posixAdapter.ensureReady();
    await this.loadPersistedSettings();
    if (this.wgOssAdapter) await this.wgOssAdapter.ensureReady();
    if (this.currentKind === 's3' && this.s3Adapter) await this.s3Adapter.ensureReady();
    const synced = await syncActiveBackendToRegistry(this.pool, {
      kind: this.currentKind,
      s3: this.s3Config,
      encryptionKey: this.encryptionKey,
    }).catch((err: unknown) => {
      // Allow boot in lightweight offline unit tests where fs_storage_backends is unmigrated (42P01)
      if (err && typeof err === 'object' && 'code' in err && err.code === '42P01') {
        return null;
      }
      throw err;
    });
    if (synced) this.activeBackendId = synced.id;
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
    if (storageKey.startsWith(WG_OSS_KEY_PREFIX)) {
      if (!this.wgOssAdapter) {
        throw new StorageError(
          'MOUNT_UNAVAILABLE',
          '企业 wg-api 对象存储网关未配置，无法删除该对象',
          503
        );
      }
      await this.wgOssAdapter.deleteObject(storageKey);
      return;
    }
    await this.activeAdapter.deleteObject(storageKey);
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
