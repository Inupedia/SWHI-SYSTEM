import { resolveCsrfSecret } from '@swhi/service-kit';

export interface FileApiInternalConfig {
  internalUrl: string;
  providerToken: string;
}

export interface AiApiInternalConfig {
  internalUrl: string;
  internalToken: string;
}

export interface MessageApiConfig {
  nodeEnv: string;
  host: string;
  port: number;
  databaseUrl: string;
  platformApiInternalUrl: string;
  serviceId: string;
  serviceSecret: string;
  providerToken: string;
  appId: string;
  audienceOrigin: string;
  sessionCookieName: string;
  csrfSecret?: string;
  trustedOrigins: string[];
  statusRevalidateMs: number;
  fileApi?: FileApiInternalConfig | null;
  aiApi?: AiApiInternalConfig | null;
}

export function loadMessageApiConfig(): MessageApiConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isStrictSecrets =
    nodeEnv === 'production' ||
    process.env.SWHI_STRICT_SECRETS === 'true' ||
    process.env.SWHI_STRICT_SECRETS === '1';
  const trustedOrigins = (process.env.TRUSTED_ORIGINS ?? 'http://127.0.0.1:5179')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const rawServiceSecret = process.env.SWHI_SERVICE_SECRET?.trim() ?? '';
  if (isStrictSecrets && rawServiceSecret.length < 16) {
    throw new Error('Startup refused: SWHI_SERVICE_SECRET (>= 16 chars) is required');
  }
  const serviceSecret = rawServiceSecret || 'dev-message-service-secret';
  const rawProviderToken =
    process.env.MESSAGE_PROVIDER_TOKEN?.trim() ||
    process.env.PROVIDER_TOKEN?.trim() ||
    '';
  if (isStrictSecrets && (rawProviderToken.length < 16 || rawProviderToken === serviceSecret)) {
    throw new Error(
      'Startup refused: MESSAGE_PROVIDER_TOKEN (>= 16 chars, distinct from SWHI_SERVICE_SECRET) is required'
    );
  }
  const providerToken = rawProviderToken || serviceSecret;
  const audienceOrigin = process.env.SWHI_AUDIENCE_ORIGIN ?? trustedOrigins[0] ?? 'http://127.0.0.1:5179';

  const fileApiToken =
    process.env.FILES_MESSAGE_PROVIDER_TOKEN?.trim() ||
    (!isStrictSecrets
      ? process.env.FILE_API_PROVIDER_TOKEN?.trim() || process.env.FILES_PROVIDER_TOKEN?.trim()
      : '') ||
    '';
  const fileApiInternalUrl = (
    process.env.FILE_API_INTERNAL_URL?.trim() || 'http://file-api:3003'
  ).replace(/\/+$/, '');
  const fileApi: FileApiInternalConfig | null =
    fileApiToken.length >= 16
      ? { internalUrl: fileApiInternalUrl, providerToken: fileApiToken }
      : null;

  const aiInternalToken =
    process.env.AI_MESSAGE_TOKEN?.trim() ||
    (!isStrictSecrets ? process.env.AI_INTERNAL_TOKEN?.trim() : '') ||
    '';
  const aiApiInternalUrl = (
    process.env.AI_API_INTERNAL_URL?.trim() || 'http://127.0.0.1:3006'
  ).replace(/\/+$/, '');
  const aiApi: AiApiInternalConfig | null =
    aiInternalToken.length >= 16
      ? { internalUrl: aiApiInternalUrl, internalToken: aiInternalToken }
      : null;

  if (nodeEnv === 'production') {
    if (!process.env.SWHI_AUDIENCE_ORIGIN || !process.env.TRUSTED_ORIGINS) {
      throw new Error('SWHI_AUDIENCE_ORIGIN and TRUSTED_ORIGINS are required in production');
    }
    if (!fileApi) {
      throw new Error(
        'FILES_MESSAGE_PROVIDER_TOKEN (>= 16 chars) is required in production'
      );
    }
  }

  const databaseUrl =
    process.env.DATABASE_URL ??
    'postgresql://swhi_msg_app:dev_only@127.0.0.1:5432/swhi_message';
  const csrfSecret = resolveCsrfSecret({
    explicitSecret: process.env.SESSION_CSRF_SECRET,
    fallbackMaterial: `${serviceSecret}:${databaseUrl}`,
    domain: 'swhi-message-csrf-v1',
    isProduction: nodeEnv === 'production',
    requireExplicit: isStrictSecrets,
  });

  return {
    nodeEnv,
    host: process.env.MESSAGE_API_HOST ?? '127.0.0.1',
    port: Number(process.env.MESSAGE_API_PORT ?? 3005),
    databaseUrl,
    platformApiInternalUrl: process.env.PLATFORM_API_INTERNAL_URL ?? 'http://127.0.0.1:3001',
    serviceId: process.env.SWHI_SERVICE_ID ?? 'system.message',
    serviceSecret,
    providerToken,
    appId: process.env.SWHI_APP_ID ?? 'system.message',
    audienceOrigin,
    sessionCookieName: process.env.SESSION_COOKIE_NAME ?? 'swhi_message_session',
    csrfSecret,
    trustedOrigins,
    statusRevalidateMs: Number(process.env.STATUS_REVALIDATE_MS ?? 60_000),
    fileApi,
    aiApi,
  };
}
