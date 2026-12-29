import path from 'node:path';
import { resolveCsrfSecret } from '@swhi/service-kit';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_FACTORY_HOST: z.string().default('0.0.0.0'),
  APP_FACTORY_PORT: z.coerce.number().int().min(1).max(65535).default(3004),
  DATABASE_URL: z.string().min(10, 'DATABASE_URL is required'),
  PLATFORM_API_INTERNAL_URL: z.string().url(),
  SWHI_APP_ID: z.string().default('factory.workspace'),
  SWHI_SERVICE_ID: z.string().default('factory.workspace'),
  SWHI_SERVICE_SECRET: z.string().min(32),
  SWHI_AUDIENCE_ORIGIN: z.string().url(),
  SESSION_COOKIE_NAME: z.string().min(3).max(64).default('swhi_factory_session'),
  TRUSTED_ORIGINS: z.string().optional(),
  SESSION_CSRF_SECRET: z.string().min(32).optional(),
  FACTORY_ENABLED: z.string().default('true'),
  FACTORY_PUBLIC_ORIGIN: z.string().url(),
  FACTORY_PUBLIC_HOST: z.string().min(1),
  FACTORY_GATEWAY_INTERNAL_HOST: z.string().min(1).optional(),
  FACTORY_SYSTEM_ORIGIN: z.string().url(),
  FACTORY_ORIGIN_SCHEME: z.enum(['http', 'https']).default('http'),
  FACTORY_OFFICIAL_PORT_BASE: z.coerce.number().int().min(1000).max(65000).default(3110),
  FACTORY_OFFICIAL_PORT_COUNT: z.coerce.number().int().min(1).max(500).default(100),
  FACTORY_PREVIEW_PORT_BASE: z.coerce.number().int().min(1000).max(65000).default(3210),
  FACTORY_PREVIEW_PORT_COUNT: z.coerce.number().int().min(1).max(500).default(100),
  FACTORY_ARTIFACT_ROOT: z.string().min(1),
  FACTORY_WORKSPACE_ROOT: z.string().min(1),
  FACTORY_DSH_HOME_ROOT: z.string().min(1),
  FACTORY_TEMPLATE_ROOT: z.string().min(1),
  FACTORY_DISTRIBUTION_ROOT: z.string().min(1),
  FACTORY_SKILLS_ROOT: z.string().min(1),
  FACTORY_HIDDEN_TEST_ROOT: z.string().min(1),
  FACTORY_GATEWAY_REGISTRY_PATH: z.string().min(1),
  FACTORY_GATEWAY_TICKET_SECRET: z.string().min(32),
  FACTORY_RUNNER_URL: z.string().url(),
  FACTORY_RUNNER_TOKEN: z.string().min(32),
  FACTORY_CALLBACK_BASE_URL: z.string().url(),
  FACTORY_INTERNAL_TOKEN: z.string().min(32),
  FACTORY_GATEWAY_INTERNAL_TOKEN: z.union([z.literal(''), z.string().min(32)]).optional(),
  AI_API_INTERNAL_URL: z.string().url().default('http://127.0.0.1:3006'),
  AI_FACTORY_TOKEN: z.union([z.literal(''), z.string().min(32)]).optional(),
  AI_INTERNAL_TOKEN: z.union([z.literal(''), z.string().min(32)]).optional(),
  SWHI_STRICT_SECRETS: z.string().optional(),
  FACTORY_PUBLISHER_SERVICE_ID: z.string().min(3),
  FACTORY_PUBLISHER_SECRET: z.string().min(32),
  FACTORY_MAX_CONCURRENT_JOBS: z.coerce.number().int().min(1).max(8).default(2),
  FACTORY_MAX_ACTIVE_SUBAGENTS: z.coerce.number().int().min(1).max(6).default(3),
  FACTORY_MAX_MODEL_CALLS: z.coerce.number().int().min(0).max(10_000).default(0),
  FACTORY_MAX_TOKENS: z.coerce.number().int().min(0).max(500_000_000).default(0),
  FACTORY_DSH_SOFT_TOKENS: z.coerce.number().int().min(0).max(500_000_000).default(0),
  FACTORY_DEADLINE_MINUTES: z.coerce.number().int().min(0).max(1_440).default(0),
  FACTORY_PREVIEW_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(120),
  FACTORY_REQUIREMENTS_PER_DAY: z.coerce.number().int().min(1).max(100).default(20),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export interface AppFactoryConfig {
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  databaseUrl: string;
  platformApiInternalUrl: string;
  appId: string;
  serviceId: string;
  serviceSecret: string;
  audienceOrigin: string;
  sessionCookieName: string;
  trustedOrigins: string[];
  csrfSecret: string;
  enabled: boolean;
  publicOrigin: string;
  publicHost: string;
  systemOrigin: string;
  originScheme: 'http' | 'https';
  /** Compose-internal gateway host used for release health checks. */
  gatewayInternalHost: string | null;
  officialPortBase: number;
  officialPortCount: number;
  previewPortBase: number;
  previewPortCount: number;
  artifactRoot: string;
  workspaceRoot: string;
  dshHomeRoot: string;
  templateRoot: string;
  distributionRoot: string;
  skillsRoot: string;
  hiddenTestRoot: string;
  gatewayRegistryPath: string;
  gatewayTicketSecret: string;
  runnerUrl: string;
  runnerToken: string;
  callbackBaseUrl: string;
  internalToken: string;
  gatewayInternalToken?: string;
  aiApiInternalUrl: string;
  aiInternalToken: string;
  publisherServiceId: string;
  publisherSecret: string;
  maxConcurrentJobs: number;
  maxActiveSubagents: number;
  maxModelCalls: number;
  maxTokens: number;
  softTokens?: number;
  deadlineMinutes: number;
  previewTtlMinutes: number;
  requirementsPerDay: number;
}

function normalizeOrigin(value: string): string {
  const url = new URL(value);
  return url.origin;
}

export function loadAppFactoryConfig(env: NodeJS.ProcessEnv = process.env): AppFactoryConfig {
  const parsed = EnvSchema.parse(env);
  const isProd = parsed.NODE_ENV === 'production';
  const isStrictSecrets =
    isProd ||
    parsed.SWHI_STRICT_SECRETS === 'true' ||
    parsed.SWHI_STRICT_SECRETS === '1';

  const gatewayToken = parsed.FACTORY_GATEWAY_INTERNAL_TOKEN?.trim() || '';
  if (isStrictSecrets && (!gatewayToken || gatewayToken === parsed.FACTORY_INTERNAL_TOKEN)) {
    throw new Error(
      'Startup refused: FACTORY_GATEWAY_INTERNAL_TOKEN (>= 32 chars, distinct from FACTORY_INTERNAL_TOKEN) is required'
    );
  }
  const aiToken =
    parsed.AI_FACTORY_TOKEN?.trim() ||
    (!isStrictSecrets ? parsed.AI_INTERNAL_TOKEN?.trim() : '') ||
    '';
  if (!aiToken) {
    throw new Error('Startup refused: AI_FACTORY_TOKEN (or AI_INTERNAL_TOKEN in dev/test) is required');
  }
  if (isStrictSecrets && aiToken === parsed.FACTORY_INTERNAL_TOKEN) {
    throw new Error('Startup refused: AI_FACTORY_TOKEN must be distinct from FACTORY_INTERNAL_TOKEN');
  }

  if (isProd && parsed.SESSION_COOKIE_NAME.startsWith('__Host-')) {
    // Host-only secure cookie is required by __Host- prefix; documented for the HTTPS rollout.
  }
  const trustedOriginsRaw = parsed.TRUSTED_ORIGINS?.trim() || parsed.SWHI_AUDIENCE_ORIGIN;
  const trustedOrigins = trustedOriginsRaw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map(normalizeOrigin);

  const audienceOrigin = normalizeOrigin(parsed.SWHI_AUDIENCE_ORIGIN);
  if (!trustedOrigins.includes(audienceOrigin)) {
    throw new Error('TRUSTED_ORIGINS must include the Factory audience origin');
  }
  if (parsed.FACTORY_ENABLED !== 'true' && parsed.FACTORY_ENABLED !== 'false') {
    throw new Error('FACTORY_ENABLED must be "true" or "false"');
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.APP_FACTORY_HOST,
    port: parsed.APP_FACTORY_PORT,
    logLevel: parsed.LOG_LEVEL,
    databaseUrl: parsed.DATABASE_URL,
    platformApiInternalUrl: parsed.PLATFORM_API_INTERNAL_URL.replace(/\/+$/, ''),
    appId: parsed.SWHI_APP_ID,
    serviceId: parsed.SWHI_SERVICE_ID,
    serviceSecret: parsed.SWHI_SERVICE_SECRET,
    audienceOrigin,
    sessionCookieName: parsed.SESSION_COOKIE_NAME,
    trustedOrigins,
    csrfSecret: resolveCsrfSecret({
      explicitSecret: parsed.SESSION_CSRF_SECRET,
      fallbackMaterial: `${parsed.SWHI_SERVICE_SECRET}:${parsed.DATABASE_URL}`,
      domain: 'swhi-app-factory-csrf-v1',
      isProduction: isProd,
      requireExplicit: isStrictSecrets,
    }),
    enabled: parsed.FACTORY_ENABLED === 'true',
    publicOrigin: normalizeOrigin(parsed.FACTORY_PUBLIC_ORIGIN),
    publicHost: parsed.FACTORY_PUBLIC_HOST,
    systemOrigin: normalizeOrigin(parsed.FACTORY_SYSTEM_ORIGIN),
    originScheme: parsed.FACTORY_ORIGIN_SCHEME,
    gatewayInternalHost: parsed.FACTORY_GATEWAY_INTERNAL_HOST ?? null,
    officialPortBase: parsed.FACTORY_OFFICIAL_PORT_BASE,
    officialPortCount: parsed.FACTORY_OFFICIAL_PORT_COUNT,
    previewPortBase: parsed.FACTORY_PREVIEW_PORT_BASE,
    previewPortCount: parsed.FACTORY_PREVIEW_PORT_COUNT,
    artifactRoot: path.resolve(parsed.FACTORY_ARTIFACT_ROOT),
    workspaceRoot: path.resolve(parsed.FACTORY_WORKSPACE_ROOT),
    dshHomeRoot: path.resolve(parsed.FACTORY_DSH_HOME_ROOT),
    templateRoot: path.resolve(parsed.FACTORY_TEMPLATE_ROOT),
    distributionRoot: path.resolve(parsed.FACTORY_DISTRIBUTION_ROOT),
    skillsRoot: path.resolve(parsed.FACTORY_SKILLS_ROOT),
    hiddenTestRoot: path.resolve(parsed.FACTORY_HIDDEN_TEST_ROOT),
    gatewayRegistryPath: path.resolve(parsed.FACTORY_GATEWAY_REGISTRY_PATH),
    gatewayTicketSecret: parsed.FACTORY_GATEWAY_TICKET_SECRET,
    runnerUrl: parsed.FACTORY_RUNNER_URL.replace(/\/+$/, ''),
    runnerToken: parsed.FACTORY_RUNNER_TOKEN,
    callbackBaseUrl: parsed.FACTORY_CALLBACK_BASE_URL.replace(/\/+$/, ''),
    internalToken: parsed.FACTORY_INTERNAL_TOKEN,
    gatewayInternalToken: gatewayToken || parsed.FACTORY_INTERNAL_TOKEN,
    aiApiInternalUrl: parsed.AI_API_INTERNAL_URL.replace(/\/+$/, ''),
    aiInternalToken: aiToken,
    publisherServiceId: parsed.FACTORY_PUBLISHER_SERVICE_ID,
    publisherSecret: parsed.FACTORY_PUBLISHER_SECRET,
    maxConcurrentJobs: parsed.FACTORY_MAX_CONCURRENT_JOBS,
    maxActiveSubagents: parsed.FACTORY_MAX_ACTIVE_SUBAGENTS,
    maxModelCalls: parsed.FACTORY_MAX_MODEL_CALLS,
    maxTokens: parsed.FACTORY_MAX_TOKENS,
    softTokens: parsed.FACTORY_DSH_SOFT_TOKENS,
    deadlineMinutes: parsed.FACTORY_DEADLINE_MINUTES,
    previewTtlMinutes: parsed.FACTORY_PREVIEW_TTL_MINUTES,
    requirementsPerDay: parsed.FACTORY_REQUIREMENTS_PER_DAY,
  };
}
