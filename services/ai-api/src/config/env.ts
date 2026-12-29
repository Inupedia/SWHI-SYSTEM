import { resolveCsrfSecret, type ServiceCallerEntry } from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  type AiCallerId,
  type AiModelProvider,
} from '@swhi/system-contracts';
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
  brokerToken?: string;
  callerCredentials?: readonly ServiceCallerEntry<AiCallerId>[];
  modelSettingsSecret: string;
  internalPublicUrl: string;
  allowedModelOrigins: string[];
  fallbackProvider: AiModelProvider;
  fallbackModel: string;
  fallbackVisualModel: string;
  fallbackReasoningModel: string | null;
  fallbackApiKey: string | null;
  definitionsStorageDir?: string;
  agentRunnerUrl?: string;
  agentRunnerToken?: string;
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
  const isStrictSecrets =
    nodeEnv === 'production' ||
    env.SWHI_STRICT_SECRETS === 'true' ||
    env.SWHI_STRICT_SECRETS === '1';

  const callerCredentials: ServiceCallerEntry<AiCallerId>[] = [];
  const spotlightToken = env.AI_SPOTLIGHT_TOKEN?.trim() ?? '';
  const messageToken = env.AI_MESSAGE_TOKEN?.trim() ?? '';
  const factoryToken = env.AI_FACTORY_TOKEN?.trim() ?? '';
  if (spotlightToken) {
    callerCredentials.push({ callerId: 'system.spotlight', token: spotlightToken });
  }
  if (messageToken) {
    callerCredentials.push({ callerId: 'system.message', token: messageToken });
  }
  if (factoryToken) {
    callerCredentials.push({ callerId: 'factory.workspace', token: factoryToken });
  }

  const rawInternalToken = env.AI_INTERNAL_TOKEN?.trim() ?? '';
  if (!rawInternalToken && callerCredentials.length === 0) {
    throw new Error(
      'Missing required environment variable: AI_INTERNAL_TOKEN or per-caller AI_*_TOKEN'
    );
  }
  if (isStrictSecrets && callerCredentials.length === 0) {
    throw new Error(
      'Strict secrets startup refused: per-caller AI_SPOTLIGHT_TOKEN / AI_MESSAGE_TOKEN / AI_FACTORY_TOKEN must be configured'
    );
  }
  const internalToken = rawInternalToken || callerCredentials[0]!.token;

  const rawBrokerToken = env.AI_BROKER_TOKEN?.trim() ?? '';
  if (isStrictSecrets && rawBrokerToken.length < 32) {
    throw new Error('Strict secrets startup refused: AI_BROKER_TOKEN (>= 32 chars) is required');
  }
  const brokerToken = rawBrokerToken || rawInternalToken;

  const modelSettingsSecret = requiredEnv(env, 'AI_MODEL_SETTINGS_SECRET');
  if (modelSettingsSecret.length < 32) {
    throw new Error('AI_MODEL_SETTINGS_SECRET must be at least 32 characters');
  }
  if (
    modelSettingsSecret === serviceSecret ||
    (rawInternalToken && modelSettingsSecret === rawInternalToken)
  ) {
    throw new Error(
      'AI_MODEL_SETTINGS_SECRET must be distinct from SWHI_SERVICE_SECRET and AI_INTERNAL_TOKEN'
    );
  }

  const agentRunnerUrl = env.AGENT_RUNNER_INTERNAL_URL?.trim().replace(/\/+$/, '') || undefined;
  const agentRunnerToken = env.AGENT_RUNNER_TOKEN?.trim() || undefined;
  if (agentRunnerUrl && (!agentRunnerToken || agentRunnerToken.length < 16)) {
    throw new Error(
      'AGENT_RUNNER_TOKEN (>= 16 chars) is required when AGENT_RUNNER_INTERNAL_URL is set'
    );
  }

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
      requireExplicit: isStrictSecrets,
    }),
    statusRevalidateMs: Number.parseInt(env.SESSION_REVALIDATE_MS ?? '15000', 10) || 15_000,
    internalToken,
    brokerToken,
    callerCredentials,
    modelSettingsSecret,
    internalPublicUrl: (env.AI_INTERNAL_PUBLIC_URL ?? `http://ai-api:${port}`).replace(/\/+$/, ''),
    allowedModelOrigins: parseAllowedModelOrigins(env.AI_ALLOWED_MODEL_ORIGINS),
    fallbackProvider: normalizeProvider(env.AI_FALLBACK_PROVIDER),
    fallbackModel: (env.AI_FALLBACK_MODEL ?? 'deepseek-chat').trim(),
    fallbackVisualModel: (env.AI_FALLBACK_VISUAL_MODEL ?? 'deepseek-chat').trim(),
    fallbackReasoningModel: env.AI_FALLBACK_REASONING_MODEL?.trim() || null,
    fallbackApiKey: env.DEEPSEEK_API_KEY?.trim() || null,
    definitionsStorageDir: env.AI_DEFINITIONS_DIR?.trim() || undefined,
    agentRunnerUrl,
    agentRunnerToken,
  };
}
