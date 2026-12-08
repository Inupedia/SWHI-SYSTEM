import path from 'node:path';
import { z } from 'zod';

const MountsSchema = z.record(
  z.string().min(1).max(80),
  z.object({ root: z.string().refine(path.isAbsolute), requireMount: z.boolean().default(true) })
);

export interface FileApiConfig {
  nodeEnv: 'development' | 'production' | 'test';
  host: string;
  port: number;
  databaseUrl: string;
  platformApiInternalUrl: string;
  serviceId: string;
  serviceSecret: string;
  appId: string;
  audienceOrigin: string;
  providerToken: string;
  sessionCookieName: string;
  trustedOrigins: string[];
  managedStorageRoot: string;
  externalNasRoot: string;
  externalNasRequireMount?: boolean;
  externalMounts?: z.infer<typeof MountsSchema>;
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

  return {
    nodeEnv,
    host: process.env.FILE_API_HOST?.trim() || '0.0.0.0',
    port: Number(process.env.FILE_API_PORT || 3003),
    databaseUrl: requiredEnv('DATABASE_URL'),
    platformApiInternalUrl: requiredEnv('PLATFORM_API_INTERNAL_URL').replace(/\/+$/, ''),
    serviceId: process.env.SWHI_SERVICE_ID?.trim() || 'files.workspace',
    serviceSecret: requiredEnv('SWHI_SERVICE_SECRET'),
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
    officePreviewSocket: process.env.FILE_PREVIEW_SOCKET?.trim() || undefined,
    maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 256 * 1024 * 1024),
  };
}
