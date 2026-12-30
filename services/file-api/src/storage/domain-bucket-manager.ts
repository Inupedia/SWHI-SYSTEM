import type {
  NodeStoragePolicy,
  RegisterDomainS3BackendInput,
  UpdateLocationStoragePolicyInput,
  UpdateNodeStoragePolicyInput,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { StorageError } from './adapter.js';
import {
  buildEncryptedS3ConfigRef,
  decryptS3ConfigFromBackendRecord,
  persistStorageSettingsSnapshot,
} from './backend-registry.js';
import {
  buildBackendIdentityKey,
  buildDefaultBackendLabel,
  getStorageBackendById,
  listStorageBackends,
  upsertStorageBackend,
  type StorageBackendRecord,
} from './blobs.js';
import { getNodeStoragePolicySummary } from './destination-backend.js';
import { assertSafeResolvedStorageUrl } from './endpoint-guard.js';
import { S3StorageAdapter, type S3StorageConfig } from './s3-adapter.js';
import { ensureS3BucketProvisioned } from './s3-bucket-provisioner.js';

export async function registerDomainS3BucketBackend(params: {
  pool: Pool;
  encryptionKey: Buffer;
  primaryS3Config: S3StorageConfig | null;
  customS3Config: S3StorageConfig | null;
  registerAdapter: (identityKey: string, adapter: S3StorageAdapter) => void;
  onSetAsDefault?: (next: {
    isPrimary: boolean;
    targetConfig: S3StorageConfig;
    adapter: S3StorageAdapter;
    backendId: string;
  }) => void;
  input: RegisterDomainS3BackendInput;
  actorUserId?: string | null;
}): Promise<StorageBackendRecord> {
  const bucket = params.input.bucket.trim();
  let targetCfg: S3StorageConfig;

  if (params.input.usePrimaryCredentials !== false && !params.input.s3) {
    const base = params.primaryS3Config ?? params.customS3Config;
    if (!base) {
      throw new StorageError(
        'STORAGE_ERROR',
        '当前环境尚未配置主 S3 存储连接，请先填写 S3 Endpoint 与访问密钥',
        400
      );
    }
    targetCfg = {
      ...base,
      bucket,
    };
  } else {
    if (!params.input.s3) {
      throw new StorageError(
        'STORAGE_ERROR',
        '不使用平台默认 S3 凭据时，必须提供完整的 S3 Endpoint 与 Access Key',
        400
      );
    }
    const cleanEndpoint = await assertSafeResolvedStorageUrl(
      params.input.s3.endpoint,
      'S3 Endpoint'
    );
    const region = params.input.s3.region.trim() || 'us-east-1';
    const accessKeyId = params.input.s3.accessKeyId.trim();
    const candidateIdentity = buildBackendIdentityKey('s3', {
      endpoint: cleanEndpoint,
      bucket,
    });

    let savedSecret = params.input.s3.secretAccessKey?.trim();
    if (!savedSecret) {
      const registered = await listStorageBackends(params.pool).catch(() => []);
      const existing = registered.find(
        (r) => r.kind === 's3' && r.identityKey === candidateIdentity
      );
      if (existing) {
        const dec = decryptS3ConfigFromBackendRecord(existing, params.encryptionKey);
        if (dec && dec.accessKeyId === accessKeyId) {
          savedSecret = dec.secretAccessKey;
        }
      }
    }
    if (!savedSecret) {
      throw new StorageError(
        'STORAGE_ERROR',
        '首次注册独立 S3 域存储桶必须提供 Secret Access Key',
        400
      );
    }
    targetCfg = {
      endpoint: cleanEndpoint,
      bucket,
      region,
      accessKeyId,
      secretAccessKey: savedSecret,
      forcePathStyle: params.input.s3.forcePathStyle,
    };
  }

  await ensureS3BucketProvisioned(targetCfg, {
    createIfMissing: params.input.createBucketIfMissing,
    applyLifecycleRule: params.input.applyLifecycleRule,
  });

  const candidate = new S3StorageAdapter(targetCfg);
  const health = await candidate.health();
  if (health.status !== 'online') {
    throw new StorageError(
      'MOUNT_UNAVAILABLE',
      `S3 存储桶 "${bucket}" 连通校验未通过，请确认存储服务在线及密钥权限`,
      503
    );
  }
  await candidate.ensureReady();

  const identityKey = buildBackendIdentityKey('s3', targetCfg);
  const label =
    params.input.label?.trim() ||
    buildDefaultBackendLabel('s3', targetCfg, {
      isPrimaryS3:
        Boolean(params.primaryS3Config) &&
        buildBackendIdentityKey('s3', params.primaryS3Config!) === identityKey,
    });
  const configRef = buildEncryptedS3ConfigRef(targetCfg, params.encryptionKey, identityKey);

  const saved = await upsertStorageBackend(params.pool, {
    kind: 's3',
    identityKey,
    label,
    configRef,
    activate: true,
    preserveOtherActive: true,
    setAsDefault: params.input.setAsDefault,
    actorUserId: params.actorUserId ?? null,
  });
  if (!saved) {
    throw new StorageError('STORAGE_ERROR', `注册存储桶 "${bucket}" 失败`, 500);
  }

  params.registerAdapter(identityKey, candidate);
  if (params.input.setAsDefault) {
    const isPrimary =
      Boolean(params.primaryS3Config) &&
      buildBackendIdentityKey('s3', params.primaryS3Config!) === identityKey;
    await persistStorageSettingsSnapshot(params.pool, {
      activeBackend: 's3',
      activeS3Profile: isPrimary ? 'primary' : 'custom',
      primaryS3Config: params.primaryS3Config,
      customS3Config: isPrimary ? params.customS3Config : targetCfg,
      encryptionKey: params.encryptionKey,
      actorUserId: params.actorUserId ?? null,
    });
    params.onSetAsDefault?.({
      isPrimary,
      targetConfig: targetCfg,
      adapter: candidate,
      backendId: saved.id,
    });
  }
  return saved;
}

export async function updateLocationStoragePolicy(
  pool: Pool,
  locationId: string,
  input: UpdateLocationStoragePolicyInput
): Promise<void> {
  const locRes = await pool.query<{ id: string; adapter_kind: string; read_only: boolean }>(
    `SELECT id, adapter_kind, read_only FROM fs_locations WHERE id = $1 LIMIT 1`,
    [locationId]
  );
  const loc = locRes.rows[0];
  if (!loc) {
    throw new StorageError('NOT_FOUND', `未找到存储空间 "${locationId}"`, 404);
  }
  if (loc.adapter_kind !== 'managed_posix' || loc.read_only) {
    throw new StorageError('STORAGE_ERROR', '仅托管读写空间支持绑定独立存储桶与配额', 400);
  }

  if (input.storageBackendId) {
    const backend = await getStorageBackendById(pool, input.storageBackendId);
    if (!backend || backend.state !== 'active') {
      throw new StorageError(
        'STORAGE_ERROR',
        '目标存储后端不存在或未处于可写（active）状态',
        400
      );
    }
  }

  if (input.quotaBytes !== undefined) {
    await pool.query(
      `UPDATE fs_locations SET storage_backend_id = $2::uuid, quota_bytes = $3 WHERE id = $1`,
      [locationId, input.storageBackendId, input.quotaBytes]
    );
  } else {
    await pool.query(
      `UPDATE fs_locations SET storage_backend_id = $2::uuid WHERE id = $1`,
      [locationId, input.storageBackendId]
    );
  }
}

export async function updateNodeStoragePolicy(
  pool: Pool,
  nodeId: string,
  input: UpdateNodeStoragePolicyInput
): Promise<NodeStoragePolicy> {
  const nodeRes = await pool.query<{
    id: string;
    kind: string;
    status: string;
    adapter_kind: string;
    read_only: boolean;
  }>(
    `SELECT n.id, n.kind, n.status, l.adapter_kind, l.read_only
     FROM fs_nodes n
     JOIN fs_locations l ON l.id = n.location_id
     WHERE n.id = $1::uuid
     LIMIT 1`,
    [nodeId]
  );
  const node = nodeRes.rows[0];
  if (!node || node.status !== 'active') {
    throw new StorageError('NOT_FOUND', '目标目录不存在或已移入回收站', 404);
  }
  if (node.kind !== 'folder') {
    throw new StorageError('STORAGE_ERROR', '仅文件夹节点支持绑定子树专属存储桶与目录配额', 400);
  }
  if (node.adapter_kind !== 'managed_posix' || node.read_only) {
    throw new StorageError('STORAGE_ERROR', '外部只读挂载目录不支持绑定托管存储桶', 400);
  }

  if (input.storageBackendId) {
    const backend = await getStorageBackendById(pool, input.storageBackendId);
    if (!backend || backend.state !== 'active') {
      throw new StorageError(
        'STORAGE_ERROR',
        '目标存储桶不存在或未处于活跃可写状态，请先在存储管理中注册激活该桶',
        400
      );
    }
  }

  const updateBackend = input.storageBackendId !== undefined;
  const updateQuota = input.quotaBytes !== undefined;
  if (updateBackend || updateQuota) {
    await pool.query(
      `UPDATE fs_nodes
       SET storage_backend_id = CASE WHEN $2::boolean THEN $3::uuid ELSE storage_backend_id END,
           quota_bytes = CASE WHEN $4::boolean THEN $5::bigint ELSE quota_bytes END,
           updated_at = now()
       WHERE id = $1::uuid`,
      [
        nodeId,
        updateBackend,
        input.storageBackendId ?? null,
        updateQuota,
        input.quotaBytes ?? null,
      ]
    );
  }

  const summary = await getNodeStoragePolicySummary(pool, nodeId);
  if (!summary) {
    throw new StorageError('NOT_FOUND', '目录存储策略读取失败', 404);
  }
  return summary;
}
