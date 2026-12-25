import type {
  ManagedS3Profile,
  StorageConnectionTestResult,
  TestManagedStorageBackendInput,
  UpdateManagedStorageBackendInput,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import { StorageError, type ManagedStorageAdapter } from './adapter.js';
import { decryptS3ConfigFromBackendRecord } from './backend-registry.js';
import {
  buildBackendIdentityKey,
  listStorageBackends,
  type StorageBackendRecord,
} from './blobs.js';
import { assertSafeResolvedStorageUrl } from './endpoint-guard.js';
import { S3StorageAdapter, type S3StorageConfig } from './s3-adapter.js';
import type { WgOssStorageAdapter } from './wg-oss-adapter.js';

export async function resolveCandidateS3Selection(params: {
  pool: Pool;
  encryptionKey: Buffer;
  primaryS3Config: S3StorageConfig | null;
  currentCustomS3Config: S3StorageConfig | null;
  currentActiveS3Profile: ManagedS3Profile;
  s3Profile?: ManagedS3Profile;
  backendId?: string;
  input?: UpdateManagedStorageBackendInput['s3'];
}): Promise<{
  profile: ManagedS3Profile;
  targetConfig: S3StorageConfig;
  nextCustomConfig: S3StorageConfig | null;
}> {
  const primaryIdKey = params.primaryS3Config
    ? buildBackendIdentityKey('s3', params.primaryS3Config)
    : null;
  const registered = await listStorageBackends(params.pool).catch(
    () => [] as StorageBackendRecord[]
  );

  if (params.backendId) {
    const target = registered.find((r) => r.id === params.backendId && r.kind === 's3');
    if (target) {
      if (primaryIdKey && target.identityKey === primaryIdKey && params.primaryS3Config) {
        return {
          profile: 'primary',
          targetConfig: params.primaryS3Config,
          nextCustomConfig: params.currentCustomS3Config,
        };
      }
      const decrypted = decryptS3ConfigFromBackendRecord(target, params.encryptionKey);
      if (decrypted) {
        return {
          profile: 'custom',
          targetConfig: decrypted,
          nextCustomConfig: decrypted,
        };
      }
    }
  }

  const effectiveProfile: ManagedS3Profile =
    params.s3Profile ??
    (params.input
      ? 'custom'
      : params.primaryS3Config && params.currentActiveS3Profile === 'primary'
        ? 'primary'
        : params.primaryS3Config && !params.currentCustomS3Config
          ? 'primary'
          : 'custom');

  if (effectiveProfile === 'primary') {
    if (!params.primaryS3Config) {
      throw new StorageError(
        'STORAGE_ERROR',
        '当前环境未配置平台默认 9000 主存储参数，请使用部门直连 S3 或检查服务器配置',
        400
      );
    }
    return {
      profile: 'primary',
      targetConfig: params.primaryS3Config,
      nextCustomConfig: params.currentCustomS3Config,
    };
  }

  if (!params.input) {
    if (params.currentCustomS3Config) {
      return {
        profile: 'custom',
        targetConfig: params.currentCustomS3Config,
        nextCustomConfig: params.currentCustomS3Config,
      };
    }
    for (const row of registered) {
      if (row.kind !== 's3' || (primaryIdKey && row.identityKey === primaryIdKey)) continue;
      const decrypted = decryptS3ConfigFromBackendRecord(row, params.encryptionKey);
      if (decrypted) {
        return {
          profile: 'custom',
          targetConfig: decrypted,
          nextCustomConfig: decrypted,
        };
      }
    }
    throw new StorageError(
      'STORAGE_ERROR',
      '启用部门直连 S3 存储前，请填写该部门服务器的 Endpoint、Bucket 与访问密钥',
      400
    );
  }

  const cleanEndpoint = await assertSafeResolvedStorageUrl(params.input.endpoint, 'S3 Endpoint');
  const bucket = params.input.bucket.trim();
  const region = params.input.region.trim() || 'us-east-1';
  const accessKeyId = params.input.accessKeyId.trim();
  const targetIdentityKey = buildBackendIdentityKey('s3', { endpoint: cleanEndpoint, bucket });

  if (primaryIdKey && targetIdentityKey === primaryIdKey) {
    throw new StorageError(
      'STORAGE_ERROR',
      '该地址与存储桶已是平台默认主存储（9000），请直接选择「平台默认主存储」卡片，或在部门直连 S3 中填写其他部门服务器的地址与存储桶',
      400
    );
  }

  let savedSecret: string | undefined;
  const matchedRegistered = registered.find(
    (r) => r.kind === 's3' && r.identityKey === targetIdentityKey
  );
  if (matchedRegistered) {
    const decrypted = decryptS3ConfigFromBackendRecord(matchedRegistered, params.encryptionKey);
    if (decrypted && (!accessKeyId || decrypted.accessKeyId === accessKeyId)) {
      savedSecret = decrypted.secretAccessKey;
    }
  }
  if (
    !savedSecret &&
    params.currentCustomS3Config &&
    buildBackendIdentityKey('s3', params.currentCustomS3Config) === targetIdentityKey
  ) {
    savedSecret = params.currentCustomS3Config.secretAccessKey;
  }

  const secretAccessKey = params.input.secretAccessKey?.trim() || savedSecret;
  if (!secretAccessKey) {
    throw new StorageError(
      'STORAGE_ERROR',
      '首次配置该部门直连 S3 存储服务器必须提供 Secret Access Key',
      400
    );
  }

  const customCfg: S3StorageConfig = {
    endpoint: cleanEndpoint,
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: params.input.forcePathStyle,
  };
  return {
    profile: 'custom',
    targetConfig: customCfg,
    nextCustomConfig: customCfg,
  };
}

export async function probeCandidateManagedBackend(params: {
  input: TestManagedStorageBackendInput;
  config: FileApiConfig;
  pool: Pool;
  encryptionKey: Buffer;
  wgOssAdapter: WgOssStorageAdapter | null;
  posixAdapter: ManagedStorageAdapter;
  primaryS3Config: S3StorageConfig | null;
  currentCustomS3Config: S3StorageConfig | null;
  currentActiveS3Profile: ManagedS3Profile;
}): Promise<StorageConnectionTestResult> {
  const { input } = params;
  if (input.activeBackend === 'wg_oss') {
    if (!params.wgOssAdapter) {
      return {
        ok: false,
        status: 'offline',
        message: '当前环境未配置 ENTERPRISE_BASE_URL（wg-api 网关地址），无法启用企业应急存储。',
      };
    }
    const h = await params.wgOssAdapter.health();
    return {
      ok: h.status === 'online',
      status: h.status,
      message:
        h.status === 'online'
          ? `已连通企业 wg-api 应急对象存储网关（${params.config.enterprise?.resourceBaseUrl}）`
          : '无法连通企业 wg-api 对象存储网关，请检查内网路由或服务状态。',
    };
  }

  if (input.activeBackend === 's3') {
    const resolved = await resolveCandidateS3Selection({
      pool: params.pool,
      encryptionKey: params.encryptionKey,
      primaryS3Config: params.primaryS3Config,
      currentCustomS3Config: params.currentCustomS3Config,
      currentActiveS3Profile: params.currentActiveS3Profile,
      s3Profile: input.s3Profile,
      backendId: input.backendId,
      input: input.s3,
    });
    const candidate = new S3StorageAdapter(resolved.targetConfig);
    const h = await candidate.health();
    const title = resolved.profile === 'primary' ? '平台默认主存储 (9000)' : '部门直连 S3 存储桶';
    return {
      ok: h.status === 'online',
      status: h.status,
      message:
        h.status === 'online'
          ? `${title} "${resolved.targetConfig.bucket}" 连通校验通过`
          : `无法访问${title} "${resolved.targetConfig.bucket}"，请检查 Endpoint、Bucket 名称与密钥权限`,
      ...(h.capacityBytes !== undefined ? { capacityBytes: h.capacityBytes } : {}),
      ...(h.usedBytes !== undefined ? { usedBytes: h.usedBytes } : {}),
      ...(h.availableBytes !== undefined ? { availableBytes: h.availableBytes } : {}),
      ...(h.usagePercent !== undefined ? { usagePercent: h.usagePercent } : {}),
      ...(h.onlineDisks !== undefined ? { onlineDisks: h.onlineDisks } : {}),
      ...(h.offlineDisks !== undefined ? { offlineDisks: h.offlineDisks } : {}),
      ...(h.serverVersion !== undefined ? { serverVersion: h.serverVersion } : {}),
    };
  }

  const h = await params.posixAdapter.health();
  return {
    ok: h.status === 'online',
    status: h.status,
    message: h.status === 'online' ? '服务器本地托管持久卷读写正常' : '本地托管目录不可写或离线',
    ...(h.capacityBytes !== undefined ? { capacityBytes: h.capacityBytes } : {}),
    ...(h.usedBytes !== undefined ? { usedBytes: h.usedBytes } : {}),
    ...(h.availableBytes !== undefined ? { availableBytes: h.availableBytes } : {}),
    ...(h.usagePercent !== undefined ? { usagePercent: h.usagePercent } : {}),
  };
}
