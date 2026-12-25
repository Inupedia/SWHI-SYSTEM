import type {
  ManagedStorageBackendConfig,
  ManagedStorageBackendKind,
  UpdateManagedStorageBackendInput,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import { StorageError } from './adapter.js';
import {
  buildBackendIdentityKey,
  buildDefaultBackendLabel,
  listStorageBackends,
  upsertStorageBackend,
  type DbQueryable,
  type StorageBackendRecord,
} from './blobs.js';
import { assertSafeResolvedStorageUrl } from './endpoint-guard.js';
import { decryptNasSecret, encryptNasSecret } from './remote/crypto.js';
import { S3StorageAdapter, type S3StorageConfig } from './s3-adapter.js';

export const LEGACY_S3_SECRET_AAD = Buffer.from(
  'v1:system:storage_settings:s3_secret',
  'utf8'
);

export interface StorageSettingsRow {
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

export function backendS3SecretAad(identityKey: string): Buffer {
  return Buffer.from(`v1:system:storage_backend:${identityKey}`, 'utf8');
}

export function buildEncryptedS3ConfigRef(
  s3: S3StorageConfig,
  encryptionKey: Buffer,
  identityKey: string
): Record<string, unknown> {
  const encrypted = encryptNasSecret(
    s3.secretAccessKey,
    encryptionKey,
    backendS3SecretAad(identityKey)
  );
  return {
    endpoint: s3.endpoint,
    bucket: s3.bucket,
    region: s3.region,
    accessKeyId: s3.accessKeyId,
    forcePathStyle: s3.forcePathStyle ?? true,
    secretCiphertext: encrypted.ciphertext,
    secretIv: encrypted.iv,
    secretTag: encrypted.tag,
    aadMode: 'backend_identity_v1',
  };
}

export function decryptS3ConfigFromBackendRecord(
  backend: Pick<StorageBackendRecord, 'identityKey' | 'configRef'>,
  encryptionKey: Buffer
): S3StorageConfig | null {
  const ref = backend.configRef;
  const endpoint = typeof ref.endpoint === 'string' ? ref.endpoint.trim() : '';
  const bucket = typeof ref.bucket === 'string' ? ref.bucket.trim() : '';
  const region = typeof ref.region === 'string' ? ref.region.trim() || 'us-east-1' : 'us-east-1';
  const accessKeyId = typeof ref.accessKeyId === 'string' ? ref.accessKeyId.trim() : '';
  const ciphertext = typeof ref.secretCiphertext === 'string' ? ref.secretCiphertext : '';
  const iv = typeof ref.secretIv === 'string' ? ref.secretIv : '';
  const tag = typeof ref.secretTag === 'string' ? ref.secretTag : '';
  const forcePathStyle = typeof ref.forcePathStyle === 'boolean' ? ref.forcePathStyle : true;

  if (!endpoint || !bucket || !accessKeyId || !ciphertext || !iv || !tag) {
    return null;
  }

  const aad =
    ref.aadMode === 'legacy_settings_v1'
      ? LEGACY_S3_SECRET_AAD
      : backendS3SecretAad(backend.identityKey);

  try {
    const secretAccessKey = decryptNasSecret(
      { ciphertext, iv, tag, keyVersion: 1 },
      encryptionKey,
      aad
    );
    return {
      endpoint,
      bucket,
      region,
      accessKeyId,
      secretAccessKey,
      forcePathStyle,
    };
  } catch {
    return null;
  }
}

export async function loadPersistedStorageState(
  pool: Pool,
  encryptionKey: Buffer
): Promise<{
  activeBackend?: ManagedStorageBackendKind;
  s3Config?: S3StorageConfig;
  hydratedS3Adapters: Map<string, S3StorageAdapter>;
}> {
  const hydratedS3Adapters = new Map<string, S3StorageAdapter>();

  const registered = await listStorageBackends(pool).catch(() => [] as StorageBackendRecord[]);
  for (const row of registered) {
    if (row.kind !== 's3') continue;
    const cfg = decryptS3ConfigFromBackendRecord(row, encryptionKey);
    if (cfg) {
      hydratedS3Adapters.set(row.identityKey, new S3StorageAdapter(cfg));
    }
  }

  const res = await pool
    .query<StorageSettingsRow>('SELECT * FROM fs_storage_settings WHERE singleton_id = 1')
    .catch(() => ({ rows: [] as StorageSettingsRow[] }));
  const row = res.rows[0];
  if (!row) {
    return { hydratedS3Adapters };
  }

  let s3Config: S3StorageConfig | undefined;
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
        encryptionKey,
        LEGACY_S3_SECRET_AAD
      );
      s3Config = {
        endpoint: row.s3_endpoint,
        bucket: row.s3_bucket,
        region: row.s3_region,
        accessKeyId: row.s3_access_key_id,
        secretAccessKey,
        forcePathStyle: row.s3_force_path_style,
      };
      const idKey = buildBackendIdentityKey('s3', s3Config);
      hydratedS3Adapters.set(idKey, new S3StorageAdapter(s3Config));
    } catch {
      // Keep boot S3 config if persisted ciphertext cannot be decrypted
    }
  }

  return {
    activeBackend: row.active_backend,
    ...(s3Config ? { s3Config } : {}),
    hydratedS3Adapters,
  };
}

export async function persistStorageSettingsSnapshot(
  pool: Pool,
  params: {
    activeBackend: ManagedStorageBackendKind;
    s3Config: S3StorageConfig | null;
    encryptionKey: Buffer;
    actorUserId?: string | null;
  }
): Promise<StorageBackendRecord | null> {
  const encrypted = params.s3Config
    ? encryptNasSecret(params.s3Config.secretAccessKey, params.encryptionKey, LEGACY_S3_SECRET_AAD)
    : null;

  const runSnapshotWrites = async (db: DbQueryable) => {
    await db.query(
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
        params.activeBackend,
        params.s3Config?.endpoint ?? null,
        params.s3Config?.bucket ?? null,
        params.s3Config?.region ?? null,
        params.s3Config?.accessKeyId ?? null,
        encrypted?.ciphertext ?? null,
        encrypted?.iv ?? null,
        encrypted?.tag ?? null,
        params.s3Config?.forcePathStyle ?? true,
        params.actorUserId ?? null,
      ]
    );

    return syncActiveBackendToRegistry(db, {
      kind: params.activeBackend,
      s3: params.s3Config,
      encryptionKey: params.encryptionKey,
      actorUserId: params.actorUserId ?? null,
    });
  };

  if (typeof pool.connect !== 'function') {
    return runSnapshotWrites(pool);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const synced = await runSnapshotWrites(client);
    await client.query('COMMIT');
    return synced;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function syncActiveBackendToRegistry(
  db: DbQueryable,
  params: {
    kind: ManagedStorageBackendKind;
    s3?: S3StorageConfig | null;
    encryptionKey: Buffer;
    actorUserId?: string | null;
  }
): Promise<StorageBackendRecord | null> {
  if (params.kind === 's3' && !params.s3) return null;
  const identityKey = buildBackendIdentityKey(params.kind, params.s3);
  const label = buildDefaultBackendLabel(params.kind, params.s3);
  const configRef =
    params.kind === 's3' && params.s3
      ? buildEncryptedS3ConfigRef(params.s3, params.encryptionKey, identityKey)
      : {};

  return upsertStorageBackend(db, {
    kind: params.kind,
    identityKey,
    label,
    configRef,
    activate: true,
    actorUserId: params.actorUserId ?? null,
  });
}

export function buildManagedBackendConfigSnapshot(params: {
  activeBackend: ManagedStorageBackendKind;
  config: FileApiConfig;
  wgOssConfigured: boolean;
  s3Config: S3StorageConfig | null;
}): ManagedStorageBackendConfig {
  let wgOssEndpointHost: string | null = null;
  if (params.config.enterprise?.resourceBaseUrl) {
    try {
      const u = new URL(params.config.enterprise.resourceBaseUrl);
      wgOssEndpointHost = `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
    } catch {
      wgOssEndpointHost = params.config.enterprise.resourceBaseUrl;
    }
  }
  return {
    activeBackend: params.activeBackend,
    wgOssConfigured: params.wgOssConfigured,
    wgOssEndpointHost,
    s3Configured: Boolean(params.s3Config),
    s3Endpoint: params.s3Config?.endpoint ?? null,
    s3Bucket: params.s3Config?.bucket ?? null,
    s3Region: params.s3Config?.region ?? null,
    s3AccessKeyId: params.s3Config?.accessKeyId ?? null,
    s3HasSecretAccessKey: Boolean(params.s3Config?.secretAccessKey),
    s3ForcePathStyle: params.s3Config?.forcePathStyle ?? true,
  };
}

export async function resolveCandidateS3Config(params: {
  pool: Pool;
  encryptionKey: Buffer;
  currentS3Config: S3StorageConfig | null;
  backendId?: string;
  input?: UpdateManagedStorageBackendInput['s3'];
}): Promise<S3StorageConfig> {
  const registered = await listStorageBackends(params.pool).catch(
    () => [] as StorageBackendRecord[]
  );

  if (params.backendId) {
    const target = registered.find((r) => r.id === params.backendId && r.kind === 's3');
    if (target) {
      const decrypted = decryptS3ConfigFromBackendRecord(target, params.encryptionKey);
      if (decrypted) return decrypted;
    }
  }

  if (!params.input) {
    if (params.currentS3Config) return params.currentS3Config;
    for (const row of registered) {
      if (row.kind !== 's3') continue;
      const decrypted = decryptS3ConfigFromBackendRecord(row, params.encryptionKey);
      if (decrypted) return decrypted;
    }
    throw new StorageError(
      'STORAGE_ERROR',
      '切换到 S3 对象存储前请填写完整的 Endpoint、Bucket 与访问密钥',
      400
    );
  }

  const cleanEndpoint = await assertSafeResolvedStorageUrl(params.input.endpoint, 'S3 Endpoint');
  const bucket = params.input.bucket.trim();
  const region = params.input.region.trim() || 'us-east-1';
  const accessKeyId = params.input.accessKeyId.trim();
  const targetIdentityKey = buildBackendIdentityKey('s3', { endpoint: cleanEndpoint, bucket });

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
  if (!savedSecret && params.currentS3Config) {
    savedSecret = params.currentS3Config.secretAccessKey;
  }

  const secretAccessKey = params.input.secretAccessKey?.trim() || savedSecret;
  if (!secretAccessKey) {
    throw new StorageError(
      'STORAGE_ERROR',
      '首次配置该 S3 对象存储必须提供 Secret Access Key',
      400
    );
  }

  return {
    endpoint: cleanEndpoint,
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: params.input.forcePathStyle,
  };
}
