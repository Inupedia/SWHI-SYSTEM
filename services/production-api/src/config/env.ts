import { AppIdSchema, SafeOriginSchema } from '@swhi/system-contracts';
import { resolveCsrfSecret } from '@swhi/service-kit';

export const DEFAULT_ENTERPRISE_REQUEST_TIMEOUT_MS = 30_000;
export const DEFAULT_ENTERPRISE_STREAM_TIMEOUT_MS = 300_000;
export const DEFAULT_ENTERPRISE_MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MiB
export const MAX_ENTERPRISE_TOKEN_CACHE_TTL_MS = 15_000;
export const DEFAULT_ENTERPRISE_TOKEN_CACHE_MAX_ENTRIES = 1_000;

export interface EnterpriseUpstreamConfig {
  pmBaseUrl: string | null;
  systemBaseUrl: string | null;
  resourceBaseUrl: string | null;
  appId: string | null;
  clientId: string | null;
  requestTimeoutMs: number;
  streamTimeoutMs: number;
  maxUploadBytes: number;
  tokenCacheTtlMs: number;
  tokenCacheMaxEntries: number;
}

export interface FileApiInternalConfig {
  internalUrl: string;
  providerToken: string;
}

export interface MessageApiInternalConfig {
  internalUrl: string;
  providerToken: string;
}

export interface ProductionApiConfig {
  nodeEnv: 'development' | 'test' | 'production';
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
  csrfSecret?: string;
  trustedOrigins: string[];
  statusRevalidateMs: number;
  diagnosticsEnabled?: boolean;
  enterprise?: EnterpriseUpstreamConfig | null;
  fileApi?: FileApiInternalConfig | null;
  messageApi?: MessageApiInternalConfig | null;
}

function parseOptionalUpstreamBaseUrl(
  raw: string | undefined,
  envName: string,
  isProd: boolean
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const parsed = new URL(trimmed);
  if (
    (parsed.protocol !== 'https:' && (isProd || parsed.protocol !== 'http:')) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error(
      `${envName} must be a clean HTTP(S) base URL without credentials, query, or hash (HTTPS required in production)`
    );
  }
  return parsed.href.replace(/\/+$/, '');
}

function parseClampedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function loadEnterpriseUpstreamConfig(
  env: NodeJS.ProcessEnv,
  isProd: boolean
): EnterpriseUpstreamConfig | null {
  const defaultBaseUrl = parseOptionalUpstreamBaseUrl(
    env.ENTERPRISE_BASE_URL,
    'ENTERPRISE_BASE_URL',
    isProd
  );
  const pmBaseUrl =
    parseOptionalUpstreamBaseUrl(
      env.ENTERPRISE_PM_BASE_URL,
      'ENTERPRISE_PM_BASE_URL',
      isProd
    ) ?? defaultBaseUrl;
  const systemBaseUrl =
    parseOptionalUpstreamBaseUrl(
      env.ENTERPRISE_SYSTEM_BASE_URL,
      'ENTERPRISE_SYSTEM_BASE_URL',
      isProd
    ) ?? defaultBaseUrl;
  const resourceBaseUrl =
    parseOptionalUpstreamBaseUrl(
      env.ENTERPRISE_RESOURCE_BASE_URL,
      'ENTERPRISE_RESOURCE_BASE_URL',
      isProd
    ) ?? defaultBaseUrl;

  const appId = env.ENTERPRISE_APP_ID?.trim() || null;
  const clientId = env.ENTERPRISE_CLIENT_ID?.trim() || null;

  if (!pmBaseUrl && !systemBaseUrl && !resourceBaseUrl) {
    return null;
  }

  return {
    pmBaseUrl,
    systemBaseUrl,
    resourceBaseUrl,
    appId,
    clientId,
    requestTimeoutMs: parseClampedInt(
      env.ENTERPRISE_REQUEST_TIMEOUT_MS,
      DEFAULT_ENTERPRISE_REQUEST_TIMEOUT_MS,
      1_000,
      120_000
    ),
    streamTimeoutMs: parseClampedInt(
      env.ENTERPRISE_STREAM_TIMEOUT_MS,
      DEFAULT_ENTERPRISE_STREAM_TIMEOUT_MS,
      5_000,
      600_000
    ),
    maxUploadBytes: parseClampedInt(
      env.ENTERPRISE_MAX_UPLOAD_BYTES,
      DEFAULT_ENTERPRISE_MAX_UPLOAD_BYTES,
      1_024,
      512 * 1024 * 1024
    ),
    tokenCacheTtlMs: parseClampedInt(
      env.ENTERPRISE_TOKEN_CACHE_TTL_MS,
      MAX_ENTERPRISE_TOKEN_CACHE_TTL_MS,
      0,
      MAX_ENTERPRISE_TOKEN_CACHE_TTL_MS
    ),
    tokenCacheMaxEntries: parseClampedInt(
      env.ENTERPRISE_TOKEN_CACHE_MAX_ENTRIES,
      DEFAULT_ENTERPRISE_TOKEN_CACHE_MAX_ENTRIES,
      16,
      10_000
    ),
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ProductionApiConfig {
  const nodeEnv =
    env.NODE_ENV === 'production'
      ? 'production'
      : env.NODE_ENV === 'test'
        ? 'test'
        : 'development';
  const isProd = nodeEnv === 'production';

  const databaseUrl = env.DATABASE_URL?.trim() ?? '';
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for @swhi/production-api');
  }

  const platformApiInternalUrl = (
    env.PLATFORM_API_INTERNAL_URL?.trim() || 'http://platform-api:3001'
  ).replace(/\/+$/, '');

  const appId = AppIdSchema.parse(env.SWHI_APP_ID?.trim() || 'production.management');
  const serviceId = AppIdSchema.parse(env.SWHI_SERVICE_ID?.trim() || 'production.management');
  const serviceSecret = env.SWHI_SERVICE_SECRET?.trim() ?? '';
  if (serviceSecret.length < 32) {
    throw new Error('SWHI_SERVICE_SECRET must be configured with at least 32 characters');
  }

  const audienceOrigin = SafeOriginSchema.parse(
    env.SWHI_AUDIENCE_ORIGIN?.trim() || 'http://127.0.0.1:5177'
  );

  const providerToken = env.PROVIDER_TOKEN?.trim() ?? '';
  if (providerToken.length < 32) {
    throw new Error('PROVIDER_TOKEN must be configured with at least 32 characters');
  }

  const trustedOrigins = (env.TRUSTED_ORIGINS?.trim() || audienceOrigin)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

  const rawDiag = env.DIAGNOSTICS_ENABLED?.trim().toLowerCase();
  const diagnosticsEnabled = rawDiag === 'true' || rawDiag === '1';

  const rawStrict = env.SWHI_STRICT_SECRETS?.trim().toLowerCase();
  const isStrictSecrets = isProd || rawStrict === 'true' || rawStrict === '1';

  const fileApiToken = (
    env.FILES_PRODUCTION_PROVIDER_TOKEN?.trim() ||
    (!isStrictSecrets ? env.FILE_API_PROVIDER_TOKEN?.trim() || env.FILES_PROVIDER_TOKEN?.trim() : '') ||
    ''
  );
  const fileApiInternalUrl = (
    env.FILE_API_INTERNAL_URL?.trim() || 'http://file-api:3003'
  ).replace(/\/+$/, '');
  const fileApi: FileApiInternalConfig | null =
    fileApiToken.length >= 16
      ? {
          internalUrl: fileApiInternalUrl,
          providerToken: fileApiToken,
        }
      : null;

  const messageApiToken = (
    env.MESSAGE_API_PROVIDER_TOKEN?.trim() ||
    env.MESSAGE_PROVIDER_TOKEN?.trim() ||
    ''
  );
  const messageApiInternalUrl = (
    env.MESSAGE_API_INTERNAL_URL?.trim() || 'http://message-api:3005'
  ).replace(/\/+$/, '');
  const messageApi: MessageApiInternalConfig | null =
    messageApiToken.length >= 16
      ? {
          internalUrl: messageApiInternalUrl,
          providerToken: messageApiToken,
        }
      : null;

  const csrfSecret = resolveCsrfSecret({
    explicitSecret: env.SESSION_CSRF_SECRET,
    fallbackMaterial: `${serviceSecret}:${databaseUrl}`,
    domain: 'swhi-production-csrf-v1',
    isProduction: isProd,
    requireExplicit: isStrictSecrets,
  });

  return {
    nodeEnv,
    host: env.PRODUCTION_API_HOST?.trim() || '0.0.0.0',
    port: Number(env.PRODUCTION_API_PORT || 3002),
    databaseUrl,
    platformApiInternalUrl,
    serviceId,
    serviceSecret,
    appId,
    audienceOrigin,
    providerToken,
    sessionCookieName: env.SESSION_COOKIE_NAME?.trim() || 'swhi_production_session',
    csrfSecret,
    trustedOrigins,
    statusRevalidateMs: Math.max(2_000, Number(env.STATUS_REVALIDATE_MS || 15_000)),
    diagnosticsEnabled,
    enterprise: loadEnterpriseUpstreamConfig(env, isProd),
    fileApi,
    messageApi,
  };
}
