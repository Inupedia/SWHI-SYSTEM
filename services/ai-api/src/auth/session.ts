import {
  deriveCsrfToken,
  generateOpaqueToken,
  requireBusinessSession,
  sendApiError,
  sha256Hex,
  timingSafeEqualString,
  verifyTrustedOrigin,
  type BasePlatformAuthClient,
  type QueryableDb,
  type VerifiedBusinessSession,
} from '@swhi/service-kit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AiApiConfig } from '../config/env.js';

export { generateOpaqueToken, sha256Hex };

export const AI_CSRF_DOMAIN = 'swhi-ai-csrf-v1';

export function aiCsrfToken(rawSessionToken: string, config: AiApiConfig): string {
  return deriveCsrfToken(rawSessionToken, config.csrfSecret, AI_CSRF_DOMAIN);
}

export function isAiAdmin(session: VerifiedBusinessSession): boolean {
  return session.user.roles.includes('admin') || session.user.roles.includes('platform_admin');
}

export function sendAiError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  fieldErrors?: Record<string, string[]>
) {
  return sendApiError(reply, statusCode, code, message, requestId, {
    ...(fieldErrors ? { fieldErrors } : {}),
    retryable: statusCode === 429 || statusCode >= 500,
  });
}

export function verifyAiOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AiApiConfig
): boolean {
  return verifyTrustedOrigin(request, reply, config.trustedOrigins, {
    errorCode: 'FORBIDDEN_ORIGIN',
    retryable: false,
  });
}

export async function requireAiSession(
  request: FastifyRequest,
  reply: FastifyReply,
  db: QueryableDb,
  config: AiApiConfig,
  platformClient?: BasePlatformAuthClient,
  options?: { forceVerify?: boolean }
): Promise<VerifiedBusinessSession | null> {
  return requireBusinessSession(request, reply, db, platformClient, {
    tableName: 'ai_business_sessions',
    hasGrantedCapabilities: true,
    hasLastVerifiedAt: true,
    cookieName: config.sessionCookieName,
    csrfDomain: AI_CSRF_DOMAIN,
    csrfSecret: config.csrfSecret,
    trustedOrigins: config.trustedOrigins,
    statusRevalidateMs: config.statusRevalidateMs,
    forceVerify: options?.forceVerify,
    clearCookieOnRevoke: true,
    includeRetryable: true,
  });
}

export async function requireAiAdminSession(
  request: FastifyRequest,
  reply: FastifyReply,
  db: QueryableDb,
  config: AiApiConfig,
  platformClient?: BasePlatformAuthClient
): Promise<VerifiedBusinessSession | null> {
  const session = await requireAiSession(request, reply, db, config, platformClient);
  if (!session) return null;
  if (!isAiAdmin(session)) {
    sendAiError(reply, 403, 'ADMIN_REQUIRED', '仅平台管理员可管理 AI 模型与配额策略', request.id);
    return null;
  }
  return session;
}

export function requireInternalAiAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AiApiConfig
): boolean {
  if (request.headers.origin) {
    sendAiError(reply, 403, 'FORBIDDEN_ORIGIN', 'Internal AI endpoints forbid browser Origin requests', request.id);
    return false;
  }
  const authHeader = request.headers.authorization ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const candidate = match?.[1]?.trim() ?? '';
  if (!candidate || !timingSafeEqualString(candidate, config.internalToken)) {
    sendAiError(reply, 401, 'UNAUTHORIZED', 'Invalid internal AI token', request.id);
    return false;
  }
  return true;
}
