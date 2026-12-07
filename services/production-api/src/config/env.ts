import { AppIdSchema, SafeOriginSchema } from '@swhi/system-contracts';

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
  trustedOrigins: string[];
  statusRevalidateMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ProductionApiConfig {
  const nodeEnv =
    env.NODE_ENV === 'production'
      ? 'production'
      : env.NODE_ENV === 'test'
        ? 'test'
        : 'development';

  const databaseUrl = env.DATABASE_URL?.trim() ?? '';
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for @swhi/production-api');
  }

  const platformApiInternalUrl = (
    env.PLATFORM_API_INTERNAL_URL?.trim() || 'http://platform-api:3001'
  ).replace(/\/+$/, '');

  const appId = AppIdSchema.parse(env.SWHI_APP_ID?.trim() || 's01.production');
  const serviceId = AppIdSchema.parse(env.SWHI_SERVICE_ID?.trim() || 's01.production');
  const serviceSecret = env.SWHI_SERVICE_SECRET?.trim() ?? '';
  if (serviceSecret.length < 32) {
    throw new Error('SWHI_SERVICE_SECRET must be configured with at least 32 characters');
  }

  const audienceOrigin = SafeOriginSchema.parse(
    env.SWHI_AUDIENCE_ORIGIN?.trim() || 'http://127.0.0.1:5175'
  );

  const providerToken = env.PROVIDER_TOKEN?.trim() ?? '';
  if (providerToken.length < 32) {
    throw new Error('PROVIDER_TOKEN must be configured with at least 32 characters');
  }

  const trustedOrigins = (env.TRUSTED_ORIGINS?.trim() || audienceOrigin)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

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
    sessionCookieName: env.SESSION_COOKIE_NAME?.trim() || 'swhi_s01_session',
    trustedOrigins,
    statusRevalidateMs: Math.max(2_000, Number(env.STATUS_REVALIDATE_MS || 15_000)),
  };
}
