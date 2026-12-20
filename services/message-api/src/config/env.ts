export interface MessageApiConfig {
  nodeEnv: string;
  host: string;
  port: number;
  databaseUrl: string;
  platformApiInternalUrl: string;
  serviceId: string;
  serviceSecret: string;
  appId: string;
  audienceOrigin: string;
  sessionCookieName: string;
  trustedOrigins: string[];
}

export function loadMessageApiConfig(): MessageApiConfig {
  const trustedOrigins = (process.env.TRUSTED_ORIGINS ?? 'http://127.0.0.1:5179')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    host: process.env.MESSAGE_API_HOST ?? '127.0.0.1',
    port: Number(process.env.MESSAGE_API_PORT ?? 3004),
    databaseUrl:
      process.env.DATABASE_URL ??
      'postgresql://swhi_msg_app:dev_only@127.0.0.1:5432/swhi_message',
    platformApiInternalUrl: process.env.PLATFORM_API_INTERNAL_URL ?? 'http://127.0.0.1:3001',
    serviceId: process.env.SWHI_SERVICE_ID ?? 'system.message',
    serviceSecret: process.env.SWHI_SERVICE_SECRET ?? 'dev-message-service-secret',
    appId: process.env.SWHI_APP_ID ?? 'system.message',
    audienceOrigin: process.env.SWHI_AUDIENCE_ORIGIN ?? trustedOrigins[0] ?? 'http://127.0.0.1:5179',
    sessionCookieName: process.env.SESSION_COOKIE_NAME ?? 'swhi_message_session',
    trustedOrigins,
  };
}
