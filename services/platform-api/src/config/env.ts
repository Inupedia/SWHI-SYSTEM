import { loadEnterpriseConfig } from '../auth/enterprise-client.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import { loadServiceCredentials } from '../auth/service-credentials.js';
import { loadRemoteProviders } from '../providers/remote-providers.js';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PLATFORM_API_HOST: z.string().default('127.0.0.1'),
  PLATFORM_API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().min(10, 'DATABASE_URL is required'),
  SESSION_TTL_HOURS: z.coerce.number().min(0.1).max(24).default(8),
  SESSION_COOKIE_NAME: z.string().min(3).max(64).default('swhi_dev_session'),
  TRUSTED_ORIGINS: z.string().default('http://127.0.0.1:5173,http://localhost:5173'),
  ALLOWED_APP_ORIGINS: z.string().default(''),
  BUSINESS_TIMEZONE: z.string().default('Asia/Shanghai'),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(3).max(1000).default(10),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
  SESSION_CSRF_SECRET: z.string().min(32).optional(),
  INTERNAL_SERVICE_CREDENTIALS: z.string().default('[]'),
  APP_PROVIDER_ENDPOINTS: z.string().default('[]'),
  APP_FACTORY_PUBLISHER_SERVICE_ID: z
    .string()
    .regex(/^[a-z][a-z0-9._-]{1,63}$/, 'Publisher service id must be a valid app id')
    .default('factory.publisher'),
  APP_FACTORY_INTERNAL_URL: z.string().max(512).optional(),
  APP_FACTORY_INTERNAL_TOKEN: z.string().min(16).max(256).optional(),
});

export interface PlatformApiConfig {
  enterprise?: ReturnType<typeof loadEnterpriseConfig>;
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  sessionTtlMs: number;
  sessionCookieName: string;
  cookieSecure: boolean;
  csrfSecret: string;
  serviceCredentials: ReturnType<typeof loadServiceCredentials>;
  remoteProviders: ReturnType<typeof loadRemoteProviders>;
  trustedOrigins: string[];
  allowedAppOrigins: string[];
  businessTimezone: string;
  loginRateLimitMax: number;
  loginRateLimitWindowMs: number;
  /** Service credential appId allowed to call the trusted publisher endpoints. */
  appFactoryPublisherServiceId: string;
  /** Private App Factory BFF base URL; null disables preview/access-ticket proxying (503). */
  appFactoryInternalUrl: string | null;
  /** Shared secret sent as `x-factory-internal-token`; never exposed to browsers. */
  appFactoryInternalToken: string | null;
}

function parseFactoryInternalUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('APP_FACTORY_INTERNAL_URL must be an http(s) URL');
  }
  return raw.replace(/\/+$/, '');
}

function parseOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item) => {
      const parsed = new URL(item);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`Invalid origin protocol: ${item}`);
      }
      return parsed.origin;
    });
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): PlatformApiConfig {
  const parsed = EnvSchema.parse(env);
  const trustedOrigins = parseOrigins(parsed.TRUSTED_ORIGINS);
  const allowedAppOrigins = parseOrigins(parsed.ALLOWED_APP_ORIGINS);

  const isProd = parsed.NODE_ENV === 'production';

  // Fail closed in production if cookie or origins are insecure (plan.md §9.4, §11.3, T24)
  if (isProd) {
    if (!parsed.SESSION_COOKIE_NAME.startsWith('__Host-')) {
      throw new Error(
        'Production startup refused: SESSION_COOKIE_NAME must start with "__Host-" in production'
      );
    }
    if (trustedOrigins.length === 0 || trustedOrigins.some((o) => !o.startsWith('https://'))) {
      throw new Error(
        'Production startup refused: TRUSTED_ORIGINS must be non-empty and exclusively https://'
      );
    }
    if (allowedAppOrigins.some((o) => !o.startsWith('https://'))) {
      throw new Error(
        'Production startup refused: ALLOWED_APP_ORIGINS must be exclusively https:// in production'
      );
    }
    if (!parsed.SESSION_CSRF_SECRET) {
      throw new Error(
        'Production startup refused: SESSION_CSRF_SECRET (>= 32 chars) is required in production'
      );
    }
  }

  return {
    enterprise: loadEnterpriseConfig(env, isProd),
    nodeEnv: parsed.NODE_ENV,
    host: parsed.PLATFORM_API_HOST,
    port: parsed.PLATFORM_API_PORT,
    databaseUrl: parsed.DATABASE_URL,
    sessionTtlMs: Math.round(parsed.SESSION_TTL_HOURS * 3_600_000),
    sessionCookieName: parsed.SESSION_COOKIE_NAME,
    cookieSecure: isProd,
    csrfSecret:
      parsed.SESSION_CSRF_SECRET ??
      crypto.createHash('sha256').update(parsed.DATABASE_URL).digest('hex'),
    serviceCredentials: loadServiceCredentials(parsed.INTERNAL_SERVICE_CREDENTIALS, allowedAppOrigins),
    remoteProviders: loadRemoteProviders(parsed.APP_PROVIDER_ENDPOINTS, isProd),
    trustedOrigins,
    allowedAppOrigins,
    businessTimezone: parsed.BUSINESS_TIMEZONE,
    loginRateLimitMax: parsed.LOGIN_RATE_LIMIT_MAX,
    loginRateLimitWindowMs: parsed.LOGIN_RATE_LIMIT_WINDOW_MS,
    appFactoryPublisherServiceId: parsed.APP_FACTORY_PUBLISHER_SERVICE_ID,
    appFactoryInternalUrl: parseFactoryInternalUrl(parsed.APP_FACTORY_INTERNAL_URL),
    appFactoryInternalToken: parsed.APP_FACTORY_INTERNAL_TOKEN ?? null,
  };
}
