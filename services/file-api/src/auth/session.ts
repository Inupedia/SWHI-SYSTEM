import {
  deriveCsrfToken,
  generateOpaqueToken,
  requireBusinessSession,
  resolveCsrfSecret,
  sendApiError,
  sha256Hex,
  timingSafeEqualString,
  verifyCsrfHeader,
  verifyTrustedOrigin as verifyOriginShared,
} from '@swhi/service-kit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { FileQueries } from './scope.js';
import type { PlatformAuthClient } from './platform-client.js';

export { generateOpaqueToken, sha256Hex, timingSafeEqualString };

const FILE_CSRF_DOMAIN = 'swhi-files-csrf-v1';

export interface AuthenticatedFileSession {
  id: string;
  platformBusinessSessionId: string;
  user: {
    id: string;
    login: string;
    displayName: string;
    roles: string[];
    grantedPermissions?: string[] | null;
  };
  grantedCapabilities: string[];
  grantedPermissions?: string[] | null;
  expiresAt: string;
  csrfToken: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    fileSession: AuthenticatedFileSession | null;
  }
}

export function defaultErrorRetryable(statusCode: number, code: string): boolean {
  if (
    statusCode === 429 ||
    statusCode === 500 ||
    statusCode === 502 ||
    statusCode === 503 ||
    statusCode === 504
  ) {
    return true;
  }
  if (
    code === 'RATE_LIMITED' ||
    code === 'UNAVAILABLE' ||
    code === 'EXTRACTION_BUSY' ||
    code === 'PURGE_PENDING'
  ) {
    return true;
  }
  return false;
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  fieldErrors?: Record<string, string[]>,
  options?: { retryable?: boolean }
): void {
  const retryable = options?.retryable ?? defaultErrorRetryable(statusCode, code);
  sendApiError(reply, statusCode, code, message, requestId, {
    fieldErrors,
    retryable,
  });
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: FileApiConfig
): boolean {
  return verifyOriginShared(request, reply, config.trustedOrigins, {
    errorCode: 'FORBIDDEN_ORIGIN',
    retryable: false,
  });
}

export function resolveFileCsrfSecret(
  config: Pick<FileApiConfig, 'csrfSecret' | 'serviceSecret' | 'databaseUrl' | 'nodeEnv'>
): string {
  return resolveCsrfSecret({
    explicitSecret: config.csrfSecret,
    fallbackMaterial: `${config.serviceSecret}:${config.databaseUrl}`,
    domain: FILE_CSRF_DOMAIN,
    isProduction: config.nodeEnv === 'production',
  });
}

export function fileCsrfToken(
  sessionToken: string,
  configOrSecret:
    | string
    | Pick<FileApiConfig, 'csrfSecret' | 'serviceSecret' | 'databaseUrl' | 'nodeEnv'>
): string {
  const secret =
    typeof configOrSecret === 'string' ? configOrSecret : resolveFileCsrfSecret(configOrSecret);
  return deriveCsrfToken(sessionToken, secret, FILE_CSRF_DOMAIN);
}

export function verifyFileCsrf(
  request: FastifyRequest,
  reply: FastifyReply,
  expected: string
): boolean {
  return verifyCsrfHeader(request, reply, expected, {
    errorCode: 'INVALID_CSRF',
    errorMessage: 'Files session CSRF token required',
    retryable: false,
  });
}

export async function requireFileSession(
  request: FastifyRequest,
  reply: FastifyReply,
  db: FileQueries,
  config: FileApiConfig,
  platformClient: PlatformAuthClient
): Promise<AuthenticatedFileSession | null> {
  const verified = await requireBusinessSession(request, reply, db, platformClient, {
    tableName: 'fs_business_sessions',
    hasGrantedCapabilities: true,
    hasGrantedPermissions: true,
    hasLastVerifiedAt: false,
    cookieName: config.sessionCookieName,
    csrfDomain: FILE_CSRF_DOMAIN,
    csrfSecret: resolveFileCsrfSecret(config),
    trustedOrigins: config.trustedOrigins,
    statusRevalidateMs: 0,
    includeRetryable: true,
    errorCodes: {
      unauthorized: 'UNAUTHORIZED',
      unauthorizedMessage: 'Files business session required',
      expiredMessage: 'Invalid or expired Files business session',
      originForbidden: 'FORBIDDEN_ORIGIN',
      csrfInvalid: 'INVALID_CSRF',
      csrfMessage: 'Files session CSRF token required',
      sessionLockedMessage: 'Platform session is locked',
      sessionRevoked: 'SESSION_REVOKED',
      sessionRevokedMessage: 'Platform session is no longer active',
      platformUnavailable: 'SESSION_STATUS_UNAVAILABLE',
      platformUnavailableMessage: 'Could not verify platform session',
    },
  });
  if (!verified) return null;
  return {
    ...verified,
    user: {
      ...verified.user,
      grantedPermissions: verified.grantedPermissions ?? null,
    },
  };
}

export function createFileSessionGuard(
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  options?: { requireTrustedOrigin?: boolean }
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (options?.requireTrustedOrigin && !verifyTrustedOrigin(request, reply, config)) {
      return reply;
    }
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return reply;
    request.fileSession = session;
  };
}

export function watchFileStream(
  stream: Readable,
  reply: FastifyReply,
  pool: Pool,
  platformClient: PlatformAuthClient,
  session: AuthenticatedFileSession,
  authorize: () => Promise<boolean>
): void {
  const intervalMs = 5_000;
  let timer: NodeJS.Timeout | undefined;
  const stop = () => {
    if (timer) clearTimeout(timer);
    reply.raw.removeListener('close', stop);
  };

  const revalidate = async () => {
    if (stream.destroyed || stream.readableEnded) return;
    try {
      const [local, platform, allowed] = await Promise.all([
        pool.query(
          'SELECT 1 FROM fs_business_sessions WHERE id = $1 AND revoked_at IS NULL AND expires_at > now()',
          [session.id]
        ),
        platformClient.checkBusinessSessionStatus(session.platformBusinessSessionId),
        authorize(),
      ]);
      if (!local.rowCount || platform.status !== 'active' || !allowed) {
        stream.destroy(new Error('File stream authorization ended'));
        return;
      }
      if (!stream.destroyed && !stream.readableEnded) {
        timer = setTimeout(() => void revalidate(), intervalMs).unref();
      }
    } catch {
      stream.destroy(new Error('File stream authorization unavailable'));
    }
  };
  stream.once('end', stop);
  stream.once('close', stop);
  reply.raw.once('close', stop);
  timer = setTimeout(() => void revalidate(), intervalMs).unref();
}
