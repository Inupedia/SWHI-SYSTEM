import { resolveCsrfSecret } from '@swhi/service-kit';
import { AI_WORKSPACE_APP_ID, type AiModelProvider } from '@swhi/system-contracts';
import { parseAllowedModelOrigins } from '../models/url-policy.js';

export interface AiApiConfig {
  nodeEnv: string;
  host: string;
  port: number;
  logLevel: string;
  databaseUrl: string;
  platformApiInternalUrl: string;
  appId: string;
  serviceId: string;
  serviceSecret: string;
  audienceOrigin: string;
  trustedOrigins: string[];
  sessionCookieName: string;
  csrfSecret: string;
  statusRevalidateMs: number;
  internalToken: string;
  modelSettingsSecret: string;
  internalPublicUrl: string;
  allowedModelOrigins: string[];
  fallbackProvider: AiModelProvider;
  fallbackModel: string;
  fallbackVisualModel: string;
  fallbackReasoningModel: string | null;
  fallbackApiKey: string | null;
}

function requiredEnv(env: NodeJS.ProcessEnv, key: string): string {
  const val = env[key]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return val;
}

function normalizeProvider(raw?: string): AiModelProvider {
  const val = (raw ?? '').trim().toLowerCase();
  if (val === 'qwen' || val === 'kimi' || val === 'glm' || val === 'custom') return val;
  return 'deepseek';
}

export function loadAiApiConfig(env: NodeJS.ProcessEnv = process.env): AiApiConfig {
  const nodeEnv = (env.NODE_ENV ?? 'development').trim();
  const port = Number.parseInt(env.AI_API_PORT ?? '3006', 10) || 3006;
  const serviceSecret = requiredEnv(env, 'SWHI_SERVICE_SECRET');
  const audienceOrigin = requiredEnv(env, 'SWHI_AUDIENCE_ORIGIN').replace(/\/+$/, '');
  const trustedRaw = (env.TRUSTED_ORIGINS ?? audienceOrigin)
    .split(',')
    .map((x) => x.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const internalToken = (env.AI_INTERNAL_TOKEN ?? serviceSecret).trim();
  const modelSettingsSecret = (env.AI_MODEL_SETTINGS_SECRET ?? internalToken).trim();

  return {
    nodeEnv,
    host: (env.AI_API_HOST ?? '0.0.0.0').trim(),
    port,
    logLevel: (env.LOG_LEVEL ?? 'info').trim(),
    databaseUrl: requiredEnv(env, 'DATABASE_URL'),
    platformApiInternalUrl: (env.PLATFORM_API_INTERNAL_URL ?? 'http://127.0.0.1:3001').trim(),
    appId: (env.SWHI_APP_ID ?? AI_WORKSPACE_APP_ID).trim(),
    serviceId: (env.SWHI_SERVICE_ID ?? AI_WORKSPACE_APP_ID).trim(),
    serviceSecret,
    audienceOrigin,
    trustedOrigins: trustedRaw.length > 0 ? trustedRaw : [audienceOrigin],
    sessionCookieName: (env.SESSION_COOKIE_NAME ?? 'swhi_ai_session').trim(),
    csrfSecret: resolveCsrfSecret({
      explicitSecret: env.SESSION_CSRF_SECRET,
      fallbackMaterial: serviceSecret,
      domain: 'swhi-ai-csrf-v1',
      isProduction: nodeEnv === 'production',
    }),
    statusRevalidateMs: Number.parseInt(env.SESSION_REVALIDATE_MS ?? '15000', 10) || 15_000,
    internalToken,
    modelSettingsSecret,
    internalPublicUrl: (env.AI_INTERNAL_PUBLIC_URL ?? `http://ai-api:${port}`).replace(/\/+$/, ''),
    allowedModelOrigins: parseAllowedModelOrigins(env.AI_ALLOWED_MODEL_ORIGINS),
    fallbackProvider: normalizeProvider(env.AI_FALLBACK_PROVIDER),
    fallbackModel: (env.AI_FALLBACK_MODEL ?? 'deepseek-chat').trim(),
    fallbackVisualModel: (env.AI_FALLBACK_VISUAL_MODEL ?? 'deepseek-chat').trim(),
    fallbackReasoningModel: env.AI_FALLBACK_REASONING_MODEL?.trim() || null,
    fallbackApiKey: env.DEEPSEEK_API_KEY?.trim() || null,
  };
}
