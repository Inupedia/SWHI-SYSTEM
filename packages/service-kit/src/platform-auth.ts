import {
  BusinessSessionStatusResponseSchema,
  RedeemLaunchTicketResponseSchema,
  type BusinessSessionStatusResponse,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { QueryResult, QueryResultRow } from 'pg';
import { deriveCsrfToken, sha256Hex } from './crypto.js';
import { isSafeHttpMethod, sendApiError, verifyCsrfHeader, verifyTrustedOrigin } from './http.js';

export interface QueryableDb {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[]
  ): Promise<QueryResult<T>>;
}

export interface BasePlatformAuthClient {
  redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null>;
  checkBusinessSessionStatus(businessSessionId: string): Promise<BusinessSessionStatusResponse>;
}

export interface PlatformAuthClientConfig {
  platformApiInternalUrl: string;
  serviceId: string;
  serviceSecret: string;
  appId: string;
  audienceOrigin: string;
  timeoutMs?: number;
  /** When true, non-OK status checks return `{ status: 'inactive' }` instead of throwing. */
  treatStatusHttpErrorAsInactive?: boolean;
}

export function createServiceAuthHeaders(
  serviceId: string,
  serviceSecret: string
): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-swhi-service-id': serviceId,
    'x-swhi-service-secret': serviceSecret,
  };
}

export function createBasePlatformAuthClient(
  config: PlatformAuthClientConfig
): BasePlatformAuthClient {
  const baseUrl = config.platformApiInternalUrl.replace(/\/+$/, '');
  const headers = createServiceAuthHeaders(config.serviceId, config.serviceSecret);
  const timeoutMs = config.timeoutMs ?? 5_000;

  return {
    async redeemLaunchTicket(ticket: string): Promise<RedeemLaunchTicketResponse | null> {
      const res = await fetch(`${baseUrl}/api/v1/internal/launch-tickets/redeem`, {
        method: 'POST',
        headers,
        redirect: 'manual',
        body: JSON.stringify({
          ticket,
          appId: config.appId,
          audienceOrigin: config.audienceOrigin,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const body = await res.json().catch(() => null);
      const parsed = RedeemLaunchTicketResponseSchema.safeParse(body);
      return parsed.success ? parsed.data : null;
    },

    async checkBusinessSessionStatus(
      businessSessionId: string
    ): Promise<BusinessSessionStatusResponse> {
      const res = await fetch(`${baseUrl}/api/v1/internal/business-sessions/status`, {
        method: 'POST',
        headers,
        redirect: 'manual',
        body: JSON.stringify({ businessSessionId }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        if (config.treatStatusHttpErrorAsInactive) {
          return { status: 'inactive' };
        }
        throw new Error(`Platform session verification failed (${res.status})`);
      }
      const body = await res.json().catch(() => null);
      const parsed = BusinessSessionStatusResponseSchema.safeParse(body);
      if (!parsed.success) {
        if (config.treatStatusHttpErrorAsInactive) {
          return { status: 'inactive' };
        }
        throw new Error('Invalid platform session status');
      }
      return parsed.data;
    },
  };
}

export type BusinessSessionTable =
  | 'pm_business_sessions'
  | 'fs_business_sessions'
  | 'msg_business_sessions'
  | 'factory_sessions'
  | 'ai_business_sessions';

const ALLOWED_SESSION_TABLES = new Set<BusinessSessionTable>([
  'pm_business_sessions',
  'fs_business_sessions',
  'msg_business_sessions',
  'factory_sessions',
  'ai_business_sessions',
]);

export interface VerifiedBusinessSession {
  id: string;
  platformBusinessSessionId: string;
  user: {
    id: string;
    login: string;
    displayName: string;
    roles: string[];
  };
  grantedCapabilities: string[];
  grantedPermissions?: string[] | null;
  expiresAt: string;
  csrfToken: string;
}

export interface RequireBusinessSessionOptions {
  tableName: BusinessSessionTable;
  hasGrantedCapabilities: boolean;
  hasGrantedPermissions?: boolean;
  hasLastVerifiedAt: boolean;
  cookieName: string;
  minTokenLength?: number;
  csrfDomain: string;
  csrfSecret: string;
  trustedOrigins: readonly string[];
  /** Override mutation detection (defaults to !isSafeHttpMethod(request.method)). */
  isMutation?: boolean;
  /** Verify Origin header on mutating requests (defaults to true). */
  checkOriginOnMutation?: boolean;
  /** Revalidation interval in ms (0 = verify on every request). */
  statusRevalidateMs?: number;
  forceVerify?: boolean;
  clearCookieOnRevoke?: boolean;
  /** Allow read-only requests if platform revalidation fails transiently. */
  allowReadOnRevalidateError?: boolean;
  onSessionInvalidated?: (platformBusinessSessionId: string) => void;
  errorCodes?: {
    unauthorized?: string;
    unauthorizedMessage?: string;
    expiredMessage?: string;
    originForbidden?: string;
    csrfInvalid?: string;
    csrfMessage?: string;
    sessionLockedMessage?: string;
    sessionRevoked?: string;
    sessionRevokedMessage?: string;
    platformUnavailable?: string;
    platformUnavailableMessage?: string;
  };
  includeRetryable?: boolean;
}

interface SessionRow extends QueryResultRow {
  id: string;
  platform_business_session_id: string;
  user_id: string;
  user_login: string;
  user_display_name: string;
  user_roles: unknown;
  granted_capabilities?: unknown;
  granted_permissions?: unknown;
  expires_at: Date | string;
  last_verified_at?: Date | string | null;
}

export async function requireBusinessSession(
  request: FastifyRequest,
  reply: FastifyReply,
  db: QueryableDb,
  platformClient: BasePlatformAuthClient | undefined,
  options: RequireBusinessSessionOptions
): Promise<VerifiedBusinessSession | null> {
  if (!ALLOWED_SESSION_TABLES.has(options.tableName)) {
    throw new Error(`Disallowed business session table: ${String(options.tableName)}`);
  }

  const codes = options.errorCodes;
  const isMutating = options.isMutation ?? !isSafeHttpMethod(request.method);
  const checkOrigin = options.checkOriginOnMutation ?? true;
  const failRetryable = (statusCode: number) =>
    options.includeRetryable
      ? { retryable: statusCode === 429 || statusCode >= 500 }
      : undefined;

  if (isMutating && checkOrigin) {
    const originOk = verifyTrustedOrigin(request, reply, options.trustedOrigins, {
      errorCode: codes?.originForbidden ?? 'FORBIDDEN_ORIGIN',
      ...(options.includeRetryable ? { retryable: false } : {}),
    });
    if (!originOk) return null;
  }

  const cookies = (request as FastifyRequest & { cookies?: Record<string, string | undefined> })
    .cookies;
  const rawToken = cookies?.[options.cookieName];
  const minLen = options.minTokenLength ?? 32;
  if (!rawToken || rawToken.length < minLen) {
    sendApiError(
      reply,
      401,
      codes?.unauthorized ?? 'UNAUTHORIZED',
      codes?.unauthorizedMessage ?? 'Authentication required',
      request.id,
      failRetryable(401)
    );
    return null;
  }

  const selectColumns = [
    'id',
    'platform_business_session_id',
    'user_id',
    'user_login',
    'user_display_name',
    'user_roles',
    ...(options.hasGrantedCapabilities ? ['granted_capabilities'] : []),
    ...(options.hasGrantedPermissions ? ['granted_permissions'] : []),
    'expires_at',
    ...(options.hasLastVerifiedAt ? ['last_verified_at'] : []),
  ].join(', ');

  const { rows } = await db.query<SessionRow>(
    `SELECT ${selectColumns}
     FROM ${options.tableName}
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [sha256Hex(rawToken)]
  );

  const row = rows[0];
  if (!row) {
    sendApiError(
      reply,
      401,
      codes?.unauthorized ?? 'UNAUTHORIZED',
      codes?.expiredMessage ?? 'Session expired or invalid',
      request.id,
      failRetryable(401)
    );
    return null;
  }

  const csrfToken = deriveCsrfToken(rawToken, options.csrfSecret, options.csrfDomain);
  if (isMutating) {
    const csrfOk = verifyCsrfHeader(request, reply, csrfToken, {
      errorCode: codes?.csrfInvalid ?? 'INVALID_CSRF',
      errorMessage: codes?.csrfMessage ?? 'Invalid or missing CSRF token',
      ...(options.includeRetryable ? { retryable: false } : {}),
    });
    if (!csrfOk) return null;
  }

  if (platformClient && row.platform_business_session_id) {
    const revalidateMs = options.statusRevalidateMs ?? 0;
    const lastVerifiedMs =
      options.hasLastVerifiedAt && row.last_verified_at
        ? new Date(row.last_verified_at).getTime()
        : 0;
    const needsRevalidate =
      options.forceVerify === true ||
      revalidateMs <= 0 ||
      Date.now() - lastVerifiedMs >= revalidateMs;

    if (needsRevalidate) {
      let status: BusinessSessionStatusResponse | null = null;
      try {
        status = await platformClient.checkBusinessSessionStatus(row.platform_business_session_id);
      } catch {
        status = null;
      }

      if (!status) {
        if (!isMutating && options.allowReadOnRevalidateError) {
          // Allow recently valid read when configured
        } else {
          sendApiError(
            reply,
            503,
            codes?.platformUnavailable ?? 'SESSION_STATUS_UNAVAILABLE',
            codes?.platformUnavailableMessage ?? 'Could not verify platform session',
            request.id,
            failRetryable(503)
          );
          return null;
        }
      } else if (status.status === 'locked') {
        options.onSessionInvalidated?.(row.platform_business_session_id);
        sendApiError(
          reply,
          423,
          'SESSION_LOCKED',
          codes?.sessionLockedMessage ?? 'Platform session is locked',
          request.id,
          failRetryable(423)
        );
        return null;
      } else if (status.status !== 'active') {
        options.onSessionInvalidated?.(row.platform_business_session_id);
        await db.query(`UPDATE ${options.tableName} SET revoked_at = now() WHERE id = $1`, [
          row.id,
        ]);
        if (options.clearCookieOnRevoke) {
          const replyWithCookie = reply as FastifyReply & {
            clearCookie?: (name: string, opts?: { path?: string }) => FastifyReply;
          };
          replyWithCookie.clearCookie?.(options.cookieName, { path: '/' });
        }
        sendApiError(
          reply,
          401,
          codes?.sessionRevoked ?? 'SESSION_REVOKED',
          codes?.sessionRevokedMessage ?? 'Platform session is no longer active',
          request.id,
          failRetryable(401)
        );
        return null;
      } else if (options.hasLastVerifiedAt) {
        await db.query(
          `UPDATE ${options.tableName} SET last_verified_at = now() WHERE id = $1`,
          [row.id]
        );
      }
    }
  }

  return {
    id: row.id,
    platformBusinessSessionId: row.platform_business_session_id,
    user: {
      id: row.user_id,
      login: row.user_login,
      displayName: row.user_display_name,
      roles: Array.isArray(row.user_roles) ? (row.user_roles as string[]) : [],
    },
    grantedCapabilities: Array.isArray(row.granted_capabilities)
      ? (row.granted_capabilities as string[])
      : [],
    ...(options.hasGrantedPermissions
      ? {
          grantedPermissions: Array.isArray(row.granted_permissions)
            ? (row.granted_permissions as string[])
            : null,
        }
      : {}),
    expiresAt:
      row.expires_at instanceof Date
        ? row.expires_at.toISOString()
        : new Date(row.expires_at).toISOString(),
    csrfToken,
  };
}
