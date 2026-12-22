import {
  deriveCsrfToken,
  requireBusinessSession,
  sendApiError,
  verifyCsrfHeader,
  verifyTrustedOrigin as verifyOriginShared,
} from '@swhi/service-kit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';

const FACTORY_CSRF_DOMAIN = 'swhi-app-factory-csrf-v1';

export interface AuthenticatedFactorySession {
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

declare module 'fastify' {
  interface FastifyRequest {
    factorySession: AuthenticatedFactorySession | null;
  }
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  fieldErrors?: Record<string, string[]>
): FastifyReply {
  return sendApiError(reply, statusCode, code, message, requestId, { fieldErrors });
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AppFactoryConfig
): boolean {
  return verifyOriginShared(request, reply, config.trustedOrigins, {
    errorCode: 'FORBIDDEN_ORIGIN',
  });
}

export function factoryCsrfToken(sessionToken: string, secret: string): string {
  return deriveCsrfToken(sessionToken, secret, FACTORY_CSRF_DOMAIN);
}

export function verifyFactoryCsrf(
  request: FastifyRequest,
  reply: FastifyReply,
  expected: string
): boolean {
  return verifyCsrfHeader(request, reply, expected, {
    errorCode: 'INVALID_CSRF',
    errorMessage: 'Factory session CSRF token required',
  });
}

export async function requireFactorySession(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  config: AppFactoryConfig,
  platformClient: PlatformAuthClient
): Promise<AuthenticatedFactorySession | null> {
  if (!config.enabled) {
    sendError(
      reply,
      503,
      'FACTORY_DISABLED',
      'App Factory is not enabled in this environment',
      request.id
    );
    return null;
  }

  return requireBusinessSession(request, reply, pool, platformClient, {
    tableName: 'factory_sessions',
    hasGrantedCapabilities: true,
    hasLastVerifiedAt: false,
    cookieName: config.sessionCookieName,
    csrfDomain: FACTORY_CSRF_DOMAIN,
    csrfSecret: config.csrfSecret,
    trustedOrigins: config.trustedOrigins,
    statusRevalidateMs: 0,
    errorCodes: {
      unauthorized: 'UNAUTHORIZED',
      unauthorizedMessage: 'Factory business session required',
      expiredMessage: 'Invalid or expired Factory business session',
      originForbidden: 'FORBIDDEN_ORIGIN',
      csrfInvalid: 'INVALID_CSRF',
      csrfMessage: 'Factory session CSRF token required',
      sessionLockedMessage: 'Platform session is locked',
      sessionRevoked: 'SESSION_REVOKED',
      sessionRevokedMessage: 'Platform session is no longer active',
      platformUnavailable: 'SESSION_STATUS_UNAVAILABLE',
      platformUnavailableMessage: 'Could not verify platform session',
    },
  });
}

export function isAdmin(session: AuthenticatedFactorySession): boolean {
  return session.user.roles.includes('platform_admin') || session.user.roles.includes('admin');
}
