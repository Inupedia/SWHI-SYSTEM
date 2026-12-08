import path from 'node:path';
import { z } from 'zod';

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
  sessionCookieName: string;
  trustedOrigins: string[];
  managedStorageRoot: string;
  externalNasRoot: string;
  externalNasRequireMount?: boolean;
  externalMounts?: z.infer<typeof MountsSchema>;
  remoteLocations?: RemoteLocationConfig[];
  officePreviewSocket?: string;
  maxUploadBytes: number;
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

  return {
    nodeEnv,
    host: process.env.FILE_API_HOST?.trim() || '0.0.0.0',
    port: Number(process.env.FILE_API_PORT || 3003),
    databaseUrl: requiredEnv('DATABASE_URL'),
    platformApiInternalUrl: requiredEnv('PLATFORM_API_INTERNAL_URL').replace(/\/+$/, ''),
    serviceId: process.env.SWHI_SERVICE_ID?.trim() || 'files.workspace',
    serviceSecret: requiredEnv('SWHI_SERVICE_SECRET'),
    nasCredentialsSecret: process.env.NAS_CREDENTIALS_SECRET?.trim() || undefined,
    appId: process.env.SWHI_APP_ID?.trim() || 'files.workspace',
    audienceOrigin,
    providerToken: requiredEnv('PROVIDER_TOKEN'),
    sessionCookieName: process.env.SESSION_COOKIE_NAME?.trim() || 'swhi_files_session',
    trustedOrigins,
    managedStorageRoot: path.resolve(
      process.env.FILE_MANAGED_ROOT?.trim() || path.join(dataBase, 'SWHI-Managed')
    ),
    externalNasRoot: path.resolve(
      process.env.FILE_EXTERNAL_NAS_ROOT?.trim() || path.join(dataBase, 'Enterprise-Shared')
    ),
    externalNasRequireMount: process.env.FILE_EXTERNAL_NAS_REQUIRE_MOUNT === '1',
    externalMounts: MountsSchema.parse(JSON.parse(process.env.FILE_NAS_MOUNTS?.trim() || '{}')),
    remoteLocations,
    officePreviewSocket: process.env.FILE_PREVIEW_SOCKET?.trim() || undefined,
    maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 256 * 1024 * 1024),
  };
}
