import path from 'node:path';
import type { Readable } from 'node:stream';
import type {
  ManagedS3Profile,
  ManagedStorageBackendConfig,
  ManagedStorageBackendKind,
  RegisterDomainS3BackendInput,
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
import {
  buildBackendIdentityKey,
  getActiveStorageBackend,
  type StorageBackendRecord,
} from './blobs.js';
import { registerDomainS3BucketBackend } from './domain-bucket-manager.js';
import { invalidateStorageHealth, type StorageHealth } from './health.js';
import { deriveNasEncryptionKey } from './remote/crypto.js';
import { S3StorageAdapter, type S3StorageConfig } from './s3-adapter.js';
import {
  probeCandidateManagedBackend,
  resolveCandidateS3Selection,
} from './s3-profile-resolver.js';
import { WG_OSS_KEY_PREFIX, WgOssStorageAdapter } from './wg-oss-adapter.js';

export class DynamicManagedStorageAdapter implements ManagedStorageAdapter {
  readonly mode = 'managed' as const;
  readonly readOnly = false as const;

  private currentKind: ManagedStorageBackendKind;
  private activeS3Profile: ManagedS3Profile;
  private activeBackendId: string | null = null;
  private readonly primaryS3Config: S3StorageConfig | null;
  private readonly primaryS3Adapter: S3StorageAdapter | null;
  private customS3Config: S3StorageConfig | null = null;
  private customS3Adapter: S3StorageAdapter | null = null;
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
    this.primaryS3Config = config.s3 ?? null;
    this.primaryS3Adapter = this.primaryS3Config ? new S3StorageAdapter(this.primaryS3Config) : null;
    this.activeS3Profile = this.primaryS3Config ? 'primary' : 'custom';
    if (this.primaryS3Config && this.primaryS3Adapter) {
      this.s3AdaptersByIdentity.set(
        buildBackendIdentityKey('s3', this.primaryS3Config),
        this.primaryS3Adapter
      );
    }

    if (config.managedBackend === 'wg_oss' && this.wgOssAdapter) {
      this.currentKind = 'wg_oss';
    } else if (config.managedBackend === 's3' && this.primaryS3Adapter) {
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

  private get activeS3Config(): S3StorageConfig | null {
    return this.activeS3Profile === 'primary' ? this.primaryS3Config : this.customS3Config;
  }

  private get activeS3Adapter(): S3StorageAdapter | null {
    return this.activeS3Profile === 'primary' ? this.primaryS3Adapter : this.customS3Adapter;
  }

  private get activeAdapter(): ManagedStorageAdapter {
    if (this.currentKind === 'wg_oss' && this.wgOssAdapter) return this.wgOssAdapter;
    if (this.currentKind === 's3' && this.activeS3Adapter) return this.activeS3Adapter;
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
    if (storageUploadId && this.activeS3Adapter) return this.activeS3Adapter;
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
    const activeS3 = this.activeS3Adapter;
    if (activeS3 && !s3Candidates.includes(activeS3)) {
      s3Candidates.unshift(activeS3);
    }
    if (this.currentKind === 's3' && activeS3) {
      return [activeS3, ...s3Candidates.filter((a) => a !== activeS3), this.posixAdapter];
    }
    return [this.posixAdapter, ...s3Candidates];
  }

  async loadPersistedSettings(): Promise<void> {
    const loaded = await loadPersistedStorageState(
      this.pool,
      this.encryptionKey,
      this.primaryS3Config
    );
    for (const [idKey, inst] of loaded.hydratedS3Adapters.entries()) {
      this.s3AdaptersByIdentity.set(idKey, inst);
    }
    if (loaded.customS3Config) {
      this.customS3Config = loaded.customS3Config;
      const idKey = buildBackendIdentityKey('s3', loaded.customS3Config);
      this.customS3Adapter =
        this.s3AdaptersByIdentity.get(idKey) ?? new S3StorageAdapter(loaded.customS3Config);
      this.s3AdaptersByIdentity.set(idKey, this.customS3Adapter);
    }
    if (loaded.activeS3Profile) {
      this.activeS3Profile = loaded.activeS3Profile;
    }
    if (loaded.activeBackend === 'wg_oss' && this.wgOssAdapter) {
      this.currentKind = 'wg_oss';
    } else if (loaded.activeBackend === 's3') {
      if (this.activeS3Profile === 'custom' && this.customS3Adapter) {
        this.currentKind = 's3';
      } else if (this.primaryS3Adapter) {
        this.activeS3Profile = 'primary';
        this.currentKind = 's3';
      } else if (this.customS3Adapter) {
        this.activeS3Profile = 'custom';
        this.currentKind = 's3';
      }
    } else if (loaded.activeBackend === 'posix') {
      this.currentKind = 'posix';
    }
    invalidateStorageHealth(this);
  }

  getBackendConfigSnapshot(): ManagedStorageBackendConfig {
    return buildManagedBackendConfigSnapshot({
      activeBackend: this.currentKind,
      activeS3Profile: this.activeS3Profile,
      config: this.config,
      wgOssConfigured: Boolean(this.wgOssAdapter),
      primaryS3Config: this.primaryS3Config,
      customS3Config: this.customS3Config,
    });
  }

  testCandidateBackend(input: TestManagedStorageBackendInput): Promise<StorageConnectionTestResult> {
    return probeCandidateManagedBackend({
      input,
      config: this.config,
      pool: this.pool,
      encryptionKey: this.encryptionKey,
      wgOssAdapter: this.wgOssAdapter,
      posixAdapter: this.posixAdapter,
      primaryS3Config: this.primaryS3Config,
      currentCustomS3Config: this.customS3Config,
      currentActiveS3Profile: this.activeS3Profile,
    });
  }

  registerDomainS3Bucket(
    input: RegisterDomainS3BackendInput,
    actorUserId?: string | null
  ): Promise<StorageBackendRecord> {
    return registerDomainS3BucketBackend({
      pool: this.pool,
      encryptionKey: this.encryptionKey,
      primaryS3Config: this.primaryS3Config,
      customS3Config: this.customS3Config,
      registerAdapter: (identityKey, inst) => {
        this.s3AdaptersByIdentity.set(identityKey, inst);
        invalidateStorageHealth(this);
      },
      onSetAsDefault: ({ isPrimary, targetConfig, adapter, backendId }) => {
        this.currentKind = 's3';
        this.activeS3Profile = isPrimary ? 'primary' : 'custom';
        if (!isPrimary) {
          this.customS3Config = targetConfig;
          this.customS3Adapter = adapter;
        }
        this.activeBackendId = backendId;
        invalidateStorageHealth(this);
      },
      input,
      actorUserId,
    });
  }

  async updateBackendSettings(
    input: UpdateManagedStorageBackendInput,
    actorUserId?: string | null
  ): Promise<void> {
    if (input.activeBackend === 'wg_oss' && !this.wgOssAdapter) {
      throw new StorageError(
        'STORAGE_ERROR',
        '当前环境未配置企业 wg-api 网关地址，无法切换到应急存储',
        400
      );
    }

    let nextProfile = this.activeS3Profile;
    let nextCustomCfg = this.customS3Config;
    let nextCustomAdapter = this.customS3Adapter;

    if (input.s3 || input.backendId || input.s3Profile || input.activeBackend === 's3') {
      const resolved = await resolveCandidateS3Selection({
        pool: this.pool,
        encryptionKey: this.encryptionKey,
        primaryS3Config: this.primaryS3Config,
        currentCustomS3Config: this.customS3Config,
        currentActiveS3Profile: this.activeS3Profile,
        s3Profile: input.s3Profile,
        backendId: input.backendId,
        input: input.s3,
      });
      nextProfile = resolved.profile;
      nextCustomCfg = resolved.nextCustomConfig;
      const candidate =
        resolved.profile === 'primary' && this.primaryS3Adapter
          ? this.primaryS3Adapter
          : new S3StorageAdapter(resolved.targetConfig);
      if (input.activeBackend === 's3') {
        const h = await candidate.health();
        if (h.status !== 'online') {
          throw new StorageError(
            'MOUNT_UNAVAILABLE',
            `S3 存储桶 "${resolved.targetConfig.bucket}" 连通校验未通过，已阻止切换以免影响文件上传`,
            503
          );
        }
      }
      await candidate.ensureReady();
      if (resolved.profile === 'custom') {
        nextCustomAdapter = candidate;
      }
    }

    if (input.activeBackend === 'wg_oss' && this.wgOssAdapter) {
      await this.wgOssAdapter.ensureReady();
    }

    const synced = await persistStorageSettingsSnapshot(this.pool, {
      activeBackend: input.activeBackend,
      activeS3Profile: nextProfile,
      primaryS3Config: this.primaryS3Config,
      customS3Config: nextCustomCfg,
      encryptionKey: this.encryptionKey,
      actorUserId: actorUserId ?? null,
    });

    this.customS3Config = nextCustomCfg;
    this.customS3Adapter = nextCustomAdapter;
    if (nextCustomCfg && nextCustomAdapter) {
      this.s3AdaptersByIdentity.set(
        buildBackendIdentityKey('s3', nextCustomCfg),
        nextCustomAdapter
      );
    }
    this.activeS3Profile = nextProfile;
    if (synced) this.activeBackendId = synced.id;
    this.currentKind = input.activeBackend;
    invalidateStorageHealth(this);
  }

  async ensureReady(): Promise<void> {
    await this.posixAdapter.ensureReady();
    await this.loadPersistedSettings();
    if (this.wgOssAdapter) await this.wgOssAdapter.ensureReady();
    if (this.currentKind === 's3' && this.activeS3Adapter) {
      await this.activeS3Adapter.ensureReady();
    }
    if (this.primaryS3Config) {
      const isPrimaryActive = this.currentKind === 's3' && this.activeS3Profile === 'primary';
      await syncActiveBackendToRegistry(this.pool, {
        kind: 's3',
        s3: this.primaryS3Config,
        isPrimaryS3: true,
        activate: isPrimaryActive,
        preserveOtherActive: true,
        onlySetDefaultIfMissing: true,
        encryptionKey: this.encryptionKey,
      }).catch((err: unknown) => {
        if (err && typeof err === 'object' && 'code' in err && err.code === '42P01') return null;
        throw err;
      });
    }
    const synced = await syncActiveBackendToRegistry(this.pool, {
      kind: this.currentKind,
      s3: this.activeS3Config,
      isPrimaryS3: this.activeS3Profile === 'primary' && Boolean(this.primaryS3Config),
      preserveOtherActive: true,
      onlySetDefaultIfMissing: true,
      encryptionKey: this.encryptionKey,
    }).catch((err: unknown) => {
      if (err && typeof err === 'object' && 'code' in err && err.code === '42P01') return null;
      throw err;
    });
    const activeDefault = await getActiveStorageBackend(this.pool).catch(() => null);
    this.activeBackendId = activeDefault?.id ?? synced?.id ?? null;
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
