import path from 'node:path';
import { resolveCsrfSecret, type ServiceCallerEntry } from '@swhi/service-kit';
import { z } from 'zod';
import type { S3StorageConfig } from '../storage/s3-adapter.js';

export type FileInternalCallerId = 'platform' | 'system.message' | 'production.management';

const MountsSchema = z.record(
  z.string().min(1).max(80),
  z.object({ root: z.string().refine(path.isAbsolute), requireMount: z.boolean().default(true) })
);

export const RemoteLocationConfigSchema = z.discriminatedUnion('protocol', [
  z.object({
    id: z.string().min(1).max(80),
    name: z.string().min(1).max(80),
    description: z.string().max(240).default(''),
    protocol: z.literal('smb'),
    host: z.string().min(1).max(255),
    port: z.number().int().min(1).max(65535).default(445),
    share: z.string().min(1).max(120),
    basePath: z.string().max(512).default(''),
    authMode: z.enum(['guest', 'per_user']).default('guest'),
    defaultDomain: z.string().max(120).default(''),
    sortOrder: z.number().int().default(50),
  }),
  z.object({
    id: z.string().min(1).max(80),
    name: z.string().min(1).max(80),
    description: z.string().max(240).default(''),
    protocol: z.literal('synology'),
    baseUrl: z.string().url(),
    authMode: z.literal('per_user').default('per_user'),
    sortOrder: z.number().int().default(51),
  }),
]);
export type RemoteLocationConfig = z.infer<typeof RemoteLocationConfigSchema>;

const RemoteLocationsListSchema = z.array(RemoteLocationConfigSchema).max(32);

export interface EnterpriseOssGatewayConfig {
  baseUrl: string;
  resourceBaseUrl: string;
  appId?: string;
  clientId?: string;
  serviceToken?: string;
  serviceUserId?: string;
  timeoutMs: number;
}

export interface FileApiConfig {
  nodeEnv: 'development' | 'production' | 'test';
  host: string;
  port: number;
  databaseUrl: string;
  platformApiInternalUrl: string;
  serviceId: string;
  serviceSecret: string;
  nasCredentialsSecret?: string;
  appId: string;
  audienceOrigin: string;
  providerToken: string;
  callerCredentials?: readonly ServiceCallerEntry<FileInternalCallerId>[];
  sessionCookieName: string;
  csrfSecret?: string;
  trustedOrigins: string[];
  managedStorageRoot: string;
  managedBackend?: 'posix' | 's3' | 'wg_oss';
  s3?: S3StorageConfig;
  enterprise?: EnterpriseOssGatewayConfig;
  externalNasRoot: string;
  externalNasRequireMount?: boolean;
  externalMounts?: z.infer<typeof MountsSchema>;
  remoteLocations?: RemoteLocationConfig[];
  officePreviewSocket?: string;
  maxUploadBytes: number;
  personalQuotaBytes?: number;
  spaceQuotaBytes?: number;
}

const DEFAULT_PERSONAL_STORAGE_QUOTA_BYTES = 50 * 1024 * 1024 * 1024; // 50 GiB
const DEFAULT_WG_OSS_MAX_UPLOAD_BYTES = 512 * 1024 * 1024; // 512 MiB
const DEFAULT_STANDARD_MAX_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024; // 5 GiB

function parseOptionalQuotaBytes(
  raw: string | undefined,
  envName: string,
  defaultBytes: number
): number {
  const trimmed = raw?.trim();
  if (!trimmed) return defaultBytes;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
    throw new Error(`Invalid ${envName}: ${raw}`);
  }
  return parsed;
}

function requiredEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

export function loadFileApiConfig(): FileApiConfig {
  const rawNodeEnv = process.env.NODE_ENV ?? 'development';
  const nodeEnv =
    rawNodeEnv === 'production' || rawNodeEnv === 'test' ? rawNodeEnv : 'development';
  const audienceOrigin = requiredEnv('SWHI_AUDIENCE_ORIGIN');
  const trustedOriginsRaw = process.env.TRUSTED_ORIGINS?.trim() || audienceOrigin;
  const trustedOrigins = trustedOriginsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const dataBase = process.env.FILE_STORAGE_BASE?.trim() || '/tmp/swhi-files-data';
  const remoteLocationsRaw = process.env.FILE_REMOTE_LOCATIONS?.trim();
  const remoteLocations = remoteLocationsRaw
    ? RemoteLocationsListSchema.parse(JSON.parse(remoteLocationsRaw))
    : [];

  const enterpriseBaseRaw = process.env.ENTERPRISE_BASE_URL?.trim() || '';
  const enterpriseResourceRaw =
    process.env.ENTERPRISE_RESOURCE_BASE_URL?.trim() || enterpriseBaseRaw;
  let enterprise: EnterpriseOssGatewayConfig | undefined;
  if (enterpriseResourceRaw) {
    try {
      new URL(enterpriseResourceRaw);
    } catch {
      throw new Error(`Invalid ENTERPRISE_RESOURCE_BASE_URL / ENTERPRISE_BASE_URL: ${enterpriseResourceRaw}`);
    }
    const timeoutRaw = Number(process.env.ENTERPRISE_TIMEOUT_MS?.trim() || 15_000);
    enterprise = {
      baseUrl: (enterpriseBaseRaw || enterpriseResourceRaw).replace(/\/+$/, ''),
      resourceBaseUrl: enterpriseResourceRaw.replace(/\/+$/, ''),
      appId: process.env.ENTERPRISE_APP_ID?.trim() || undefined,
      clientId: process.env.ENTERPRISE_CLIENT_ID?.trim() || undefined,
      serviceToken: process.env.ENTERPRISE_SERVICE_TOKEN?.trim() || undefined,
      serviceUserId: process.env.ENTERPRISE_SERVICE_USER_ID?.trim() || undefined,
      timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? timeoutRaw : 15_000,
    };
  }

  const explicitBackendRaw = process.env.FILE_MANAGED_BACKEND?.trim().toLowerCase() || '';
  const hasPrimaryS3Env = Boolean(process.env.S3_ENDPOINT?.trim());
  const rawBackend =
    explicitBackendRaw || (hasPrimaryS3Env ? 's3' : enterprise ? 'wg_oss' : 'posix');
  if (rawBackend !== 'posix' && rawBackend !== 's3' && rawBackend !== 'wg_oss') {
    throw new Error(
      `Invalid FILE_MANAGED_BACKEND "${rawBackend}" (expected "wg_oss", "s3", or "posix")`
    );
  }
  const managedBackend: 'posix' | 's3' | 'wg_oss' = rawBackend;

  let s3: S3StorageConfig | undefined;
  if (managedBackend === 's3' || hasPrimaryS3Env) {
    const endpoint = requiredEnv('S3_ENDPOINT');
    try {
      new URL(endpoint);
    } catch {
      throw new Error(`Invalid S3_ENDPOINT URL: ${endpoint}`);
    }
    const bucket = requiredEnv('S3_BUCKET');
    const region = requiredEnv('S3_REGION');
    const accessKeyId = requiredEnv('S3_ACCESS_KEY_ID');
    const secretAccessKey = requiredEnv('S3_SECRET_ACCESS_KEY');
    const forcePathStyleRaw = process.env.S3_FORCE_PATH_STYLE?.trim();
    const forcePathStyle =
      forcePathStyleRaw === undefined || forcePathStyleRaw === ''
        ? true
        : forcePathStyleRaw === '1' || forcePathStyleRaw.toLowerCase() === 'true';
    s3 = {
      endpoint,
      bucket,
      region,
      accessKeyId,
      secretAccessKey,
      forcePathStyle,
    };
  }

  const defaultMaxUploadBytes =
    managedBackend === 'wg_oss'
      ? DEFAULT_WG_OSS_MAX_UPLOAD_BYTES
      : DEFAULT_STANDARD_MAX_UPLOAD_BYTES;
  const maxUploadBytesRaw = process.env.MAX_UPLOAD_BYTES?.trim();
  const maxUploadBytes = maxUploadBytesRaw ? Number(maxUploadBytesRaw) : defaultMaxUploadBytes;
  if (!Number.isFinite(maxUploadBytes) || maxUploadBytes <= 0) {
    throw new Error(`Invalid MAX_UPLOAD_BYTES: ${maxUploadBytesRaw}`);
  }
  const personalQuotaBytes = parseOptionalQuotaBytes(
    process.env.PERSONAL_STORAGE_QUOTA_BYTES,
    'PERSONAL_STORAGE_QUOTA_BYTES',
    DEFAULT_PERSONAL_STORAGE_QUOTA_BYTES
  );
  const spaceQuotaBytes = parseOptionalQuotaBytes(
    process.env.SPACE_STORAGE_QUOTA_BYTES,
    'SPACE_STORAGE_QUOTA_BYTES',
    0
  );

  const isStrictSecrets =
    nodeEnv === 'production' ||
    process.env.SWHI_STRICT_SECRETS === 'true' ||
    process.env.SWHI_STRICT_SECRETS === '1';
  const databaseUrl = requiredEnv('DATABASE_URL');
  const serviceSecret = requiredEnv('SWHI_SERVICE_SECRET');
  const csrfSecret = resolveCsrfSecret({
    explicitSecret: process.env.SESSION_CSRF_SECRET,
    fallbackMaterial: `${serviceSecret}:${databaseUrl}`,
    domain: 'swhi-files-csrf-v1',
    isProduction: nodeEnv === 'production',
    requireExplicit: isStrictSecrets,
  });

  const callerCredentials: ServiceCallerEntry<FileInternalCallerId>[] = [];
  const platformProviderToken = process.env.FILES_PLATFORM_PROVIDER_TOKEN?.trim() || '';
  const messageProviderToken = process.env.FILES_MESSAGE_PROVIDER_TOKEN?.trim() || '';
  const productionProviderToken = process.env.FILES_PRODUCTION_PROVIDER_TOKEN?.trim() || '';
  if (platformProviderToken) {
    callerCredentials.push({ callerId: 'platform', token: platformProviderToken });
  }
  if (messageProviderToken) {
    callerCredentials.push({ callerId: 'system.message', token: messageProviderToken });
  }
  if (productionProviderToken) {
    callerCredentials.push({
      callerId: 'production.management',
      token: productionProviderToken,
    });
  }
  if (isStrictSecrets && callerCredentials.length === 0) {
    throw new Error(
      'Startup refused: per-caller FILES_PLATFORM_PROVIDER_TOKEN / FILES_MESSAGE_PROVIDER_TOKEN / FILES_PRODUCTION_PROVIDER_TOKEN are required'
    );
  }
  const legacyProviderToken =
    process.env.PROVIDER_TOKEN?.trim() || callerCredentials[0]?.token || '';
  if (!legacyProviderToken) {
    throw new Error('Missing required environment variable: PROVIDER_TOKEN');
  }

  return {
    nodeEnv,
    host: process.env.FILE_API_HOST?.trim() || '0.0.0.0',
    port: Number(process.env.FILE_API_PORT || 3003),
    databaseUrl,
    platformApiInternalUrl: requiredEnv('PLATFORM_API_INTERNAL_URL').replace(/\/+$/, ''),
    serviceId: process.env.SWHI_SERVICE_ID?.trim() || 'files.workspace',
    serviceSecret,
    nasCredentialsSecret: process.env.NAS_CREDENTIALS_SECRET?.trim() || undefined,
    appId: process.env.SWHI_APP_ID?.trim() || 'files.workspace',
    audienceOrigin,
    providerToken: legacyProviderToken,
    callerCredentials,
    sessionCookieName: process.env.SESSION_COOKIE_NAME?.trim() || 'swhi_files_session',
    csrfSecret,
    trustedOrigins,
    managedStorageRoot: path.resolve(
      process.env.FILE_MANAGED_ROOT?.trim() || path.join(dataBase, 'SWHI-Managed')
    ),
    managedBackend,
    s3,
    enterprise,
    externalNasRoot: path.resolve(
      process.env.FILE_EXTERNAL_NAS_ROOT?.trim() || path.join(dataBase, 'Enterprise-Shared')
    ),
    externalNasRequireMount: process.env.FILE_EXTERNAL_NAS_REQUIRE_MOUNT === '1',
    externalMounts: MountsSchema.parse(JSON.parse(process.env.FILE_NAS_MOUNTS?.trim() || '{}')),
    remoteLocations,
    officePreviewSocket: process.env.FILE_PREVIEW_SOCKET?.trim() || undefined,
    maxUploadBytes,
    personalQuotaBytes,
    spaceQuotaBytes,
  };
}
