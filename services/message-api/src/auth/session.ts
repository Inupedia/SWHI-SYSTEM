import {
  deriveCsrfToken,
  generateOpaqueToken,
  requireBusinessSession,
  resolveCsrfSecret,
  sendApiError,
  sha256Hex,
  timingSafeEqualString,
  verifyTrustedOrigin as verifyOriginShared,
} from '@swhi/service-kit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { MessageApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';

export { generateOpaqueToken, sha256Hex, timingSafeEqualString };

const MESSAGE_CSRF_DOMAIN = 'swhi-message-csrf-v1';

export interface MessageSession {
  id: string;
  platformBusinessSessionId: string;
  userId: string;
  login: string;
  displayName: string;
  roles: string[];
  csrfToken: string;
  expiresAt: string;
}

export function resolveMessageCsrfSecret(
  config: Pick<MessageApiConfig, 'csrfSecret' | 'serviceSecret' | 'databaseUrl' | 'nodeEnv'>
): string {
  return resolveCsrfSecret({
    explicitSecret: config.csrfSecret,
    fallbackMaterial: `${config.serviceSecret}:${config.databaseUrl}`,
    domain: MESSAGE_CSRF_DOMAIN,
    isProduction: config.nodeEnv === 'production',
  });
}

export function messageCsrfToken(
  rawSessionToken: string,
  configOrSecret:
    | string
    | Pick<MessageApiConfig, 'csrfSecret' | 'serviceSecret' | 'databaseUrl' | 'nodeEnv'>
): string {
  const secret =
    typeof configOrSecret === 'string' ? configOrSecret : resolveMessageCsrfSecret(configOrSecret);
  return deriveCsrfToken(rawSessionToken, secret, MESSAGE_CSRF_DOMAIN);
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string
): FastifyReply {
  return sendApiError(reply, statusCode, code, message, requestId);
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: MessageApiConfig
): boolean {
  return verifyOriginShared(request, reply, config.trustedOrigins, {
    errorCode: 'ORIGIN_FORBIDDEN',
  });
}

export async function requireMessageSession(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  config: MessageApiConfig,
  isMutation: boolean,
  platformClient?: PlatformAuthClient,
  options?: { forceVerify?: boolean }
): Promise<MessageSession | null> {
  const session = await requireBusinessSession(request, reply, pool, platformClient, {
    tableName: 'msg_business_sessions',
    hasGrantedCapabilities: false,
    hasLastVerifiedAt: true,
    cookieName: config.sessionCookieName,
    minTokenLength: 20,
    csrfDomain: MESSAGE_CSRF_DOMAIN,
    csrfSecret: resolveMessageCsrfSecret(config),
    trustedOrigins: config.trustedOrigins,
    isMutation,
    statusRevalidateMs: config.statusRevalidateMs,
    forceVerify: options?.forceVerify,
    clearCookieOnRevoke: true,
    allowReadOnRevalidateError: true,
    errorCodes: {
      unauthorized: 'UNAUTHENTICATED',
      unauthorizedMessage: 'Authentication required',
      expiredMessage: 'Session expired or invalid',
      originForbidden: 'ORIGIN_FORBIDDEN',
      csrfInvalid: 'CSRF_INVALID',
      csrfMessage: 'Invalid or missing CSRF token',
      sessionLockedMessage: 'Session is locked; unlock required',
      sessionRevoked: 'UNAUTHENTICATED',
      sessionRevokedMessage: 'Platform session revoked',
      platformUnavailable: 'PLATFORM_UNAVAILABLE',
      platformUnavailableMessage: 'Unable to verify platform session status',
    },
  });
  if (!session) return null;

  return {
    id: session.id,
    platformBusinessSessionId: session.platformBusinessSessionId,
    userId: session.user.id,
    login: session.user.login,
    displayName: session.user.displayName,
    roles: session.user.roles,
    csrfToken: session.csrfToken,
    expiresAt: session.expiresAt,
  };
}
