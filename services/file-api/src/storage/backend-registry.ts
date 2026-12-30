import type {
  ManagedS3Profile,
  ManagedStorageBackendConfig,
  ManagedStorageBackendKind,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import {
  buildBackendIdentityKey,
  buildDefaultBackendLabel,
  listStorageBackends,
  upsertStorageBackend,
  type DbQueryable,
  type StorageBackendRecord,
} from './blobs.js';
import { decryptNasSecret, encryptNasSecret } from './remote/crypto.js';
import { S3StorageAdapter, type S3StorageConfig } from './s3-adapter.js';

export const LEGACY_S3_SECRET_AAD = Buffer.from(
  'v1:system:storage_settings:s3_secret',
  'utf8'
);

export interface StorageSettingsRow {
  active_backend: ManagedStorageBackendKind;
  active_s3_profile?: ManagedS3Profile | null;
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
  encryptionKey: Buffer,
  primaryS3Config?: S3StorageConfig | null
): Promise<{
  activeBackend?: ManagedStorageBackendKind;
  activeS3Profile?: ManagedS3Profile;
  customS3Config?: S3StorageConfig;
  hydratedS3Adapters: Map<string, S3StorageAdapter>;
}> {
  const hydratedS3Adapters = new Map<string, S3StorageAdapter>();
  const primaryIdKey = primaryS3Config ? buildBackendIdentityKey('s3', primaryS3Config) : null;

  let defaultRegisteredS3: S3StorageConfig | undefined;
  const registered = await listStorageBackends(pool).catch(() => [] as StorageBackendRecord[]);
  for (const row of registered) {
    if (row.kind !== 's3') continue;
    const cfg = decryptS3ConfigFromBackendRecord(row, encryptionKey);
    if (cfg) {
      hydratedS3Adapters.set(row.identityKey, new S3StorageAdapter(cfg));
      if (row.isDefault && row.state === 'active') {
        defaultRegisteredS3 = cfg;
      }
    }
  }

  const res = await pool
    .query<StorageSettingsRow>('SELECT * FROM fs_storage_settings WHERE singleton_id = 1')
    .catch(() => ({ rows: [] as StorageSettingsRow[] }));
  const row = res.rows[0];
  if (!row) {
    if (defaultRegisteredS3) {
      const isPrimary =
        Boolean(primaryIdKey) &&
        buildBackendIdentityKey('s3', defaultRegisteredS3) === primaryIdKey;
      return {
        activeBackend: 's3',
        activeS3Profile: isPrimary ? 'primary' : 'custom',
        ...(!isPrimary ? { customS3Config: defaultRegisteredS3 } : {}),
        hydratedS3Adapters,
      };
    }
    return { hydratedS3Adapters };
  }

  let decryptedRowS3: S3StorageConfig | undefined;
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
      decryptedRowS3 = {
        endpoint: row.s3_endpoint,
        bucket: row.s3_bucket,
        region: row.s3_region,
        accessKeyId: row.s3_access_key_id,
        secretAccessKey,
        forcePathStyle: row.s3_force_path_style,
      };
      const idKey = buildBackendIdentityKey('s3', decryptedRowS3);
      hydratedS3Adapters.set(idKey, new S3StorageAdapter(decryptedRowS3));
    } catch {
      // Ignore corrupt legacy ciphertext
    }
  }

  const rowMatchesPrimary =
    Boolean(primaryIdKey && decryptedRowS3) &&
    buildBackendIdentityKey('s3', decryptedRowS3!) === primaryIdKey;

  const customS3Config = rowMatchesPrimary ? undefined : decryptedRowS3;
  const activeS3Profile: ManagedS3Profile = rowMatchesPrimary
    ? 'primary'
    : row.active_s3_profile === 'custom' && customS3Config
      ? 'custom'
      : primaryS3Config
        ? 'primary'
        : 'custom';

  return {
    activeBackend: row.active_backend,
    activeS3Profile,
    ...(customS3Config ? { customS3Config } : {}),
    hydratedS3Adapters,
  };
}

export async function persistStorageSettingsSnapshot(
  pool: Pool,
  params: {
    activeBackend: ManagedStorageBackendKind;
    activeS3Profile: ManagedS3Profile;
    primaryS3Config: S3StorageConfig | null;
    customS3Config: S3StorageConfig | null;
    encryptionKey: Buffer;
    actorUserId?: string | null;
  }
): Promise<StorageBackendRecord | null> {
  const encryptedCustom = params.customS3Config
    ? encryptNasSecret(
        params.customS3Config.secretAccessKey,
        params.encryptionKey,
        LEGACY_S3_SECRET_AAD
      )
    : null;

  const effectiveActiveS3 =
    params.activeS3Profile === 'primary' ? params.primaryS3Config : params.customS3Config;

  const runSnapshotWrites = async (db: DbQueryable) => {
    await db.query(
      `INSERT INTO fs_storage_settings (
         singleton_id, active_backend, active_s3_profile, s3_endpoint, s3_bucket, s3_region,
         s3_access_key_id, s3_secret_ciphertext, s3_secret_iv, s3_secret_tag,
         s3_force_path_style, updated_by_user_id, updated_at
       ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::uuid, now())
       ON CONFLICT (singleton_id) DO UPDATE SET
         active_backend = EXCLUDED.active_backend,
         active_s3_profile = EXCLUDED.active_s3_profile,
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
        params.activeS3Profile,
        params.customS3Config?.endpoint ?? null,
        params.customS3Config?.bucket ?? null,
        params.customS3Config?.region ?? null,
        params.customS3Config?.accessKeyId ?? null,
        encryptedCustom?.ciphertext ?? null,
        encryptedCustom?.iv ?? null,
        encryptedCustom?.tag ?? null,
        params.customS3Config?.forcePathStyle ?? true,
        params.actorUserId ?? null,
      ]
    );

    return syncActiveBackendToRegistry(db, {
      kind: params.activeBackend,
      s3: effectiveActiveS3,
      isPrimaryS3: params.activeS3Profile === 'primary' && Boolean(params.primaryS3Config),
      activate: true,
      preserveOtherActive: true,
      setAsDefault: true,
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
    isPrimaryS3?: boolean;
    activate?: boolean;
    preserveOtherActive?: boolean;
    setAsDefault?: boolean;
    onlySetDefaultIfMissing?: boolean;
    encryptionKey: Buffer;
    actorUserId?: string | null;
  }
): Promise<StorageBackendRecord | null> {
  if (params.kind === 's3' && !params.s3) return null;
  const identityKey = buildBackendIdentityKey(params.kind, params.s3);
  const label = buildDefaultBackendLabel(params.kind, params.s3, {
    isPrimaryS3: params.isPrimaryS3,
  });
  const configRef =
    params.kind === 's3' && params.s3
      ? buildEncryptedS3ConfigRef(params.s3, params.encryptionKey, identityKey)
      : {};

  return upsertStorageBackend(db, {
    kind: params.kind,
    identityKey,
    label,
    configRef,
    activate: params.activate ?? true,
    preserveOtherActive: params.preserveOtherActive ?? true,
    ...(params.setAsDefault !== undefined ? { setAsDefault: params.setAsDefault } : {}),
    ...(params.onlySetDefaultIfMissing !== undefined
      ? { onlySetDefaultIfMissing: params.onlySetDefaultIfMissing }
      : {}),
    actorUserId: params.actorUserId ?? null,
  });
}

export function buildManagedBackendConfigSnapshot(params: {
  activeBackend: ManagedStorageBackendKind;
  activeS3Profile: ManagedS3Profile;
  config: FileApiConfig;
  wgOssConfigured: boolean;
  primaryS3Config: S3StorageConfig | null;
  customS3Config: S3StorageConfig | null;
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
  let primaryS3EndpointHost: string | null = null;
  if (params.primaryS3Config?.endpoint) {
    try {
      primaryS3EndpointHost = new URL(params.primaryS3Config.endpoint).host;
    } catch {
      primaryS3EndpointHost = params.primaryS3Config.endpoint;
    }
  }
  return {
    activeBackend: params.activeBackend,
    activeS3Profile: params.activeS3Profile,
    primaryS3Configured: Boolean(params.primaryS3Config),
    primaryS3EndpointHost,
    primaryS3Bucket: params.primaryS3Config?.bucket ?? null,
    wgOssConfigured: params.wgOssConfigured,
    wgOssEndpointHost,
    s3Configured: Boolean(params.customS3Config),
    s3Endpoint: params.customS3Config?.endpoint ?? null,
    s3Bucket: params.customS3Config?.bucket ?? null,
    s3Region: params.customS3Config?.region ?? null,
    s3AccessKeyId: params.customS3Config?.accessKeyId ?? null,
    s3HasSecretAccessKey: Boolean(params.customS3Config?.secretAccessKey),
    s3ForcePathStyle: params.customS3Config?.forcePathStyle ?? true,
  };
}
