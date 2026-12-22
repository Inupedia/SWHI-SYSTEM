import {
  deriveCsrfToken,
  generateOpaqueToken,
  requireBusinessSession as requireBusinessSessionShared,
  resolveCsrfSecret,
  sendApiError,
  sha256Hex,
  timingSafeEqualString,
  verifyCsrfHeader,
  verifyTrustedOrigin as verifyOriginShared,
} from '@swhi/service-kit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { ProductionApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';

export { generateOpaqueToken, sha256Hex, timingSafeEqualString };

const PRODUCTION_CSRF_DOMAIN = 'swhi-production-csrf-v1';

export interface AuthenticatedBusinessSession {
  id: string;
  platformBusinessSessionId: string;
  user: {
    id: string;
    login: string;
    displayName: string;
    roles: string[];
  };
  grantedCapabilities: string[];
  expiresAt: string;
  csrfToken: string;
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  fieldErrors?: Record<string, string[]>,
  upstreamCode?: number
): void {
  sendApiError(reply, statusCode, code, message, requestId, {
    fieldErrors,
    upstreamCode,
  });
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: ProductionApiConfig
): boolean {
  return verifyOriginShared(request, reply, config.trustedOrigins, {
    errorCode: 'FORBIDDEN_ORIGIN',
  });
}

export function resolveProductionCsrfSecret(
  config: Pick<ProductionApiConfig, 'csrfSecret' | 'serviceSecret' | 'databaseUrl' | 'nodeEnv'>
): string {
  return resolveCsrfSecret({
    explicitSecret: config.csrfSecret,
    fallbackMaterial: `${config.serviceSecret}:${config.databaseUrl}`,
    domain: PRODUCTION_CSRF_DOMAIN,
    isProduction: config.nodeEnv === 'production',
  });
}

export function productionCsrfToken(
  sessionToken: string,
  configOrSecret:
    | string
    | Pick<ProductionApiConfig, 'csrfSecret' | 'serviceSecret' | 'databaseUrl' | 'nodeEnv'>
): string {
  const secret =
    typeof configOrSecret === 'string'
      ? configOrSecret
      : resolveProductionCsrfSecret(configOrSecret);
  return deriveCsrfToken(sessionToken, secret, PRODUCTION_CSRF_DOMAIN);
}

export function verifyProductionCsrf(
  request: FastifyRequest,
  reply: FastifyReply,
  expected: string
): boolean {
  return verifyCsrfHeader(request, reply, expected, {
    errorCode: 'INVALID_CSRF',
    errorMessage: 'Production Management business session CSRF token required',
  });
}

export async function requireBusinessSession(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient,
  options?: {
    forceVerify?: boolean;
    onSessionInvalidated?: (platformBusinessSessionId: string) => void;
  }
): Promise<AuthenticatedBusinessSession | null> {
  return requireBusinessSessionShared(request, reply, pool, platformClient, {
    tableName: 'pm_business_sessions',
    hasGrantedCapabilities: true,
    hasLastVerifiedAt: true,
    cookieName: config.sessionCookieName,
    csrfDomain: PRODUCTION_CSRF_DOMAIN,
    csrfSecret: resolveProductionCsrfSecret(config),
    trustedOrigins: config.trustedOrigins,
    statusRevalidateMs: config.statusRevalidateMs,
    forceVerify: options?.forceVerify,
    onSessionInvalidated: options?.onSessionInvalidated,
    errorCodes: {
      unauthorized: 'UNAUTHORIZED',
      unauthorizedMessage: 'Production Management business session required',
      expiredMessage: 'Invalid or expired Production Management business session',
      originForbidden: 'FORBIDDEN_ORIGIN',
      csrfInvalid: 'INVALID_CSRF',
      csrfMessage: 'Production Management business session CSRF token required',
      sessionLockedMessage: 'Platform session is locked',
      sessionRevoked: 'SESSION_REVOKED',
      sessionRevokedMessage: 'Platform session is no longer active',
      platformUnavailable: 'SESSION_STATUS_UNAVAILABLE',
      platformUnavailableMessage: 'Could not verify platform session',
    },
  });
}
