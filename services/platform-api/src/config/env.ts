import { loadEnterpriseConfig } from '../auth/enterprise-client.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import { loadServiceCredentials } from '../auth/service-credentials.js';
import { loadRemoteProviders } from '../providers/remote-providers.js';

const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    schema.optional()
  );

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
  SWHI_STRICT_SECRETS: emptyToUndefined(z.string()),
  INTERNAL_REQUIRE_ACTOR_PROOF: emptyToUndefined(z.string()),
  INTERNAL_SERVICE_CREDENTIALS: z.string().default('[]'),
  APP_PROVIDER_ENDPOINTS: z.string().default('[]'),
  APP_FACTORY_PUBLISHER_SERVICE_ID: z
    .string()
    .regex(/^[a-z][a-z0-9._-]{1,63}$/, 'Publisher service id must be a valid app id')
    .default('factory.publisher'),
  APP_FACTORY_INTERNAL_URL: emptyToUndefined(z.string().max(512)),
  APP_FACTORY_INTERNAL_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
  DIAGNOSTICS_ENABLED: emptyToUndefined(z.string()),
  DIAGNOSTICS_PUBLIC_ORIGIN: emptyToUndefined(z.string().max(256)),
  DIAGNOSTICS_SESSION_COOKIE_NAME: emptyToUndefined(z.string().min(3).max(64)),
  PRODUCTION_API_INTERNAL_URL: emptyToUndefined(z.string().max(512)),
  PRODUCTION_PROVIDER_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
  FILE_API_INTERNAL_URL: emptyToUndefined(z.string().max(512)),
  FILES_PLATFORM_PROVIDER_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
  FILE_API_PROVIDER_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
  FILES_PROVIDER_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
  MESSAGE_API_INTERNAL_URL: emptyToUndefined(z.string().max(512)),
  MESSAGE_PROVIDER_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
  AI_API_INTERNAL_URL: emptyToUndefined(z.string().max(512)),
  AI_INTERNAL_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
  AI_SPOTLIGHT_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
  AI_BROKER_TOKEN: emptyToUndefined(z.string().min(16).max(256)),
});

export interface CollaborationRemoteServiceConfig {
  baseUrl: string;
  token?: string;
  timeoutMs?: number;
}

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
  /** Opt-in flag enabling `/api/v1/diagnostics/*` control plane (fail closed 404 when false). */
  diagnosticsEnabled?: boolean;
  /** Canonical public origin of `apps/dev-diagnostics` (isolated from System `TRUSTED_ORIGINS`). */
  diagnosticsOrigin?: string | null;
  /** HttpOnly session cookie name used exclusively by `dev.diagnostics`. */
  diagnosticsSessionCookieName?: string;
  /** Private `production-api` internal base URL for trace & allowlisted probe delegation. */
  productionDiagnosticsUrl?: string | null;
  /** Bearer provider token sent to `production-api` internal diagnostics routes. */
  productionDiagnosticsToken?: string | null;
  /** Private `file-api` internal base URL for administrator storage overview queries. */
  fileApiInternalUrl?: string | null;
  /** Bearer provider token sent to `file-api` internal storage overview route. */
  fileApiProviderToken?: string | null;
  /** Private `ai-api` internal base URL for Spotlight AI intent and SDK availability queries. */
  aiApiInternalUrl?: string | null;
  /** Bearer token accepted/used on AI internal routes (test-only shared fallback). */
  aiInternalToken?: string | null;
  /** Dedicated outbound token bound strictly to `system.spotlight` when calling `ai-api`. */
  aiSpotlightToken?: string | null;
  /** Dedicated inbound token authenticating `ai-api` calls to `/api/v1/internal/ai-tools/*`. */
  aiBrokerToken?: string | null;
  /** When true, `/api/v1/internal/ai-tools/*` requires signed actor assertion or active business session proof. */
  requireInternalActorProof?: boolean;
  /** Validated remote endpoints for collaboration resource providers (replaces ad-hoc process.env reads). */
  collaborationServices?: Record<string, CollaborationRemoteServiceConfig>;
}

function parseInternalUrl(raw: string | undefined, envName: string): string | null {
  if (!raw || !raw.trim()) return null;
  const parsed = new URL(raw.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${envName} must be an http(s) URL`);
  }
  return parsed.href.replace(/\/+$/, '');
}

function parseOptionalOrigin(raw: string | undefined, envName: string): string | null {
  if (!raw || !raw.trim()) return null;
  const parsed = new URL(raw.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${envName} must be an http(s) origin`);
  }
  return parsed.origin;
}

function parseBooleanFlag(raw: string | undefined): boolean {
  if (!raw) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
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
  const isStrictSecrets = isProd || parseBooleanFlag(parsed.SWHI_STRICT_SECRETS);
  if (isStrictSecrets && !parsed.SESSION_CSRF_SECRET) {
    throw new Error(
      'Startup refused: SESSION_CSRF_SECRET (>= 32 chars) is required without fallback'
    );
  }
  const diagnosticsEnabled = parseBooleanFlag(parsed.DIAGNOSTICS_ENABLED);
  const diagnosticsOrigin =
    parseOptionalOrigin(parsed.DIAGNOSTICS_PUBLIC_ORIGIN, 'DIAGNOSTICS_PUBLIC_ORIGIN') ??
    (!isProd && diagnosticsEnabled ? 'http://127.0.0.1:5178' : null);
  const diagnosticsSessionCookieName =
    parsed.DIAGNOSTICS_SESSION_COOKIE_NAME ??
    (isProd ? '__Host-swhi_diag_session' : 'swhi_diagnostics_session');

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
    if (diagnosticsEnabled) {
      if (!diagnosticsOrigin || !diagnosticsOrigin.startsWith('https://')) {
        throw new Error(
          'Production startup refused: DIAGNOSTICS_PUBLIC_ORIGIN must be https:// when DIAGNOSTICS_ENABLED=true'
        );
      }
      if (!diagnosticsSessionCookieName.startsWith('__Host-')) {
        throw new Error(
          'Production startup refused: DIAGNOSTICS_SESSION_COOKIE_NAME must start with "__Host-" in production'
        );
      }
    }
  }

  const remoteProviders = loadRemoteProviders(parsed.APP_PROVIDER_ENDPOINTS, isProd);
  const pmProvider = remoteProviders.find((entry) => entry.appId === 'production.management');
  const productionDiagnosticsUrl =
    parseInternalUrl(parsed.PRODUCTION_API_INTERNAL_URL, 'PRODUCTION_API_INTERNAL_URL') ??
    (pmProvider ? new URL(pmProvider.endpoint).origin : null);
  const productionDiagnosticsToken =
    parsed.PRODUCTION_PROVIDER_TOKEN ?? pmProvider?.token ?? null;

  const filesProvider = remoteProviders.find((entry) => entry.appId === 'files.workspace');
  const fileApiInternalUrl =
    parseInternalUrl(parsed.FILE_API_INTERNAL_URL, 'FILE_API_INTERNAL_URL') ??
    (filesProvider ? new URL(filesProvider.endpoint).origin : null);
  const fileApiProviderToken =
    parsed.FILES_PLATFORM_PROVIDER_TOKEN ??
    parsed.FILE_API_PROVIDER_TOKEN ??
    parsed.FILES_PROVIDER_TOKEN ??
    filesProvider?.token ??
    null;

  const messageProvider = remoteProviders.find((entry) => entry.appId === 'system.message');
  const messageApiInternalUrl =
    parseInternalUrl(parsed.MESSAGE_API_INTERNAL_URL, 'MESSAGE_API_INTERNAL_URL') ??
    (messageProvider ? new URL(messageProvider.endpoint).origin : null);
  const messageApiProviderToken =
    parsed.MESSAGE_PROVIDER_TOKEN ?? messageProvider?.token ?? null;

  const collaborationServices: Record<string, CollaborationRemoteServiceConfig> = {};
  if (productionDiagnosticsUrl) {
    collaborationServices['production.management.projects'] = {
      baseUrl: productionDiagnosticsUrl,
      ...(productionDiagnosticsToken ? { token: productionDiagnosticsToken } : {}),
      timeoutMs: 2_500,
    };
  }
  if (fileApiInternalUrl) {
    collaborationServices['files.workspace.resources'] = {
      baseUrl: fileApiInternalUrl,
      ...(fileApiProviderToken ? { token: fileApiProviderToken } : {}),
      timeoutMs: 5_000,
    };
  }
  if (messageApiInternalUrl) {
    collaborationServices['system.message.resources'] = {
      baseUrl: messageApiInternalUrl,
      ...(messageApiProviderToken ? { token: messageApiProviderToken } : {}),
      timeoutMs: 2_500,
    };
  }
  for (const entry of remoteProviders) {
    if (entry.kind === 'collaboration') {
      collaborationServices[entry.id] = {
        baseUrl: entry.endpoint.replace(/\/+$/, ''),
        token: entry.token,
        timeoutMs: 3_000,
      };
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
    remoteProviders,
    trustedOrigins,
    allowedAppOrigins,
    businessTimezone: parsed.BUSINESS_TIMEZONE,
    loginRateLimitMax: parsed.LOGIN_RATE_LIMIT_MAX,
    loginRateLimitWindowMs: parsed.LOGIN_RATE_LIMIT_WINDOW_MS,
    appFactoryPublisherServiceId: parsed.APP_FACTORY_PUBLISHER_SERVICE_ID,
    appFactoryInternalUrl: parseInternalUrl(
      parsed.APP_FACTORY_INTERNAL_URL,
      'APP_FACTORY_INTERNAL_URL'
    ),
    appFactoryInternalToken: parsed.APP_FACTORY_INTERNAL_TOKEN?.trim() || null,
    diagnosticsEnabled,
    diagnosticsOrigin,
    diagnosticsSessionCookieName,
    productionDiagnosticsUrl,
    productionDiagnosticsToken,
    fileApiInternalUrl,
    fileApiProviderToken,
    aiApiInternalUrl: parseInternalUrl(parsed.AI_API_INTERNAL_URL, 'AI_API_INTERNAL_URL'),
    aiInternalToken: parsed.AI_INTERNAL_TOKEN?.trim() || null,
    aiSpotlightToken:
      parsed.AI_SPOTLIGHT_TOKEN?.trim() ||
      (!isStrictSecrets ? parsed.AI_INTERNAL_TOKEN?.trim() : undefined) ||
      null,
    aiBrokerToken:
      parsed.AI_BROKER_TOKEN?.trim() ||
      (!isStrictSecrets ? parsed.AI_INTERNAL_TOKEN?.trim() : undefined) ||
      null,
    requireInternalActorProof:
      parsed.INTERNAL_REQUIRE_ACTOR_PROOF !== undefined
        ? parseBooleanFlag(parsed.INTERNAL_REQUIRE_ACTOR_PROOF)
        : isStrictSecrets,
    collaborationServices,
  };
}
