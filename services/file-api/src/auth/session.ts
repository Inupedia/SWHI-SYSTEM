import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { FileQueries } from './scope.js';
import type { PlatformAuthClient } from './platform-client.js';

export interface AuthenticatedFileSession {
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
    fileSession: AuthenticatedFileSession | null;
  }
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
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
  void reply.code(statusCode).send({
    error: {
      code,
      message,
      requestId,
      retryable,
      ...(fieldErrors && Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
    },
  });
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: FileApiConfig
): boolean {
  const origin = request.headers.origin;
  if (!origin || !config.trustedOrigins.includes(origin)) {
    sendError(reply, 403, 'FORBIDDEN_ORIGIN', 'Untrusted request origin', request.id);
    return false;
  }
  return true;
}

export function fileCsrfToken(sessionToken: string): string {
  return sha256Hex(`swhi-files-csrf:${sessionToken}`);
}

export function verifyFileCsrf(
  request: FastifyRequest,
  reply: FastifyReply,
  expected: string
): boolean {
  const provided = request.headers['x-csrf-token'];
  if (typeof provided === 'string' && timingSafeEqualString(provided, expected)) return true;
  sendError(reply, 403, 'INVALID_CSRF', 'Files session CSRF token required', request.id);
  return false;
}

export async function requireFileSession(
  request: FastifyRequest,
  reply: FastifyReply,
  db: FileQueries,
  config: FileApiConfig,
  platformClient: PlatformAuthClient
): Promise<AuthenticatedFileSession | null> {
  const rawToken = request.cookies[config.sessionCookieName];
  if (!rawToken || rawToken.length < 32) {
    sendError(reply, 401, 'UNAUTHORIZED', 'Files business session required', request.id);
    return null;
  }

  const { rows: [row] } = await db.query<{
    id: string;
    platform_business_session_id: string;
    user_id: string;
    user_login: string;
    user_display_name: string;
    user_roles: string[];
    granted_capabilities: string[];
    expires_at: Date;
  }>(
    `SELECT id, platform_business_session_id, user_id, user_login, user_display_name,
            user_roles, granted_capabilities, expires_at
     FROM fs_business_sessions
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [sha256Hex(rawToken)]
  );

  if (!row) {
    sendError(reply, 401, 'UNAUTHORIZED', 'Invalid or expired Files business session', request.id);
    return null;
  }

  const csrfToken = fileCsrfToken(rawToken);
  if (request.method !== 'GET' && request.method !== 'HEAD' && !verifyFileCsrf(request, reply, csrfToken)) {
    return null;
  }

  const status = await platformClient.checkBusinessSessionStatus(row.platform_business_session_id)
    .catch(() => null);
  if (!status) {
    sendError(reply, 503, 'SESSION_STATUS_UNAVAILABLE', 'Could not verify platform session', request.id);
    return null;
  }
  if (status.status === 'locked') {
    sendError(reply, 423, 'SESSION_LOCKED', 'Platform session is locked', request.id);
    return null;
  }
  if (status.status !== 'active') {
    await db.query('UPDATE fs_business_sessions SET revoked_at = now() WHERE id = $1', [row.id]);
    sendError(reply, 401, 'SESSION_REVOKED', 'Platform session is no longer active', request.id);
    return null;
  }

  return {
    id: row.id,
    platformBusinessSessionId: row.platform_business_session_id,
    user: {
      id: row.user_id,
      login: row.user_login,
      displayName: row.user_display_name,
      roles: Array.isArray(row.user_roles) ? row.user_roles : [],
    },
    grantedCapabilities: Array.isArray(row.granted_capabilities) ? row.granted_capabilities : [],
    expiresAt: row.expires_at.toISOString(),
    csrfToken,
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
        pool.query('SELECT 1 FROM fs_business_sessions WHERE id = $1 AND revoked_at IS NULL AND expires_at > now()', [session.id]),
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
