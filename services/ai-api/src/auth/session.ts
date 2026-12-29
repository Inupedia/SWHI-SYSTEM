import {
  deriveCsrfToken,
  generateOpaqueToken,
  INTERNAL_ACTOR_ASSERTION_HEADER,
  INTERNAL_BUSINESS_SESSION_HEADER,
  requireBusinessSession,
  sendApiError,
  sha256Hex,
  verifyBearerServiceCaller,
  verifyTrustedOrigin,
  type AiActorProofHeaders,
  type BasePlatformAuthClient,
  type QueryableDb,
  type VerifiedBusinessSession,
} from '@swhi/service-kit';
import type { AiCallerId } from '@swhi/system-contracts';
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

declare module 'fastify' {
  interface FastifyRequest {
    authenticatedAiCaller?: AiCallerId | '*';
  }
}

export function extractIncomingAiActorProof(request: FastifyRequest): AiActorProofHeaders | undefined {
  const rawAssertion = request.headers[INTERNAL_ACTOR_ASSERTION_HEADER];
  const rawBizSession = request.headers[INTERNAL_BUSINESS_SESSION_HEADER];
  const actorAssertion =
    typeof rawAssertion === 'string' && rawAssertion.trim() ? rawAssertion.trim() : undefined;
  const platformBusinessSessionId =
    typeof rawBizSession === 'string' && rawBizSession.trim() ? rawBizSession.trim() : undefined;
  if (!actorAssertion && !platformBusinessSessionId) return undefined;
  return {
    ...(actorAssertion ? { actorAssertion } : {}),
    ...(platformBusinessSessionId ? { platformBusinessSessionId } : {}),
  };
}

export function enforceBoundCallerAppId(
  request: FastifyRequest,
  reply: FastifyReply,
  claimedCallerAppId: AiCallerId
): AiCallerId | null {
  const bound = request.authenticatedAiCaller;
  if (!bound) {
    sendAiError(reply, 401, 'UNAUTHORIZED', 'Missing authenticated AI caller', request.id);
    return null;
  }
  if (bound !== '*' && bound !== claimedCallerAppId) {
    sendAiError(
      reply,
      403,
      'CALLER_IDENTITY_MISMATCH',
      `Service credential is bound to "${bound}" and cannot act as "${claimedCallerAppId}"`,
      request.id
    );
    return null;
  }
  return bound === '*' ? claimedCallerAppId : bound;
}

export function requireInternalAiAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AiApiConfig
): boolean {
  const callers = config.callerCredentials ?? [];
  const verified = verifyBearerServiceCaller<AiCallerId | '*'>(request, reply, {
    callers,
    fallback: config.internalToken
      ? { callerId: '*', token: config.internalToken }
      : null,
    allowFallback: callers.length === 0,
    errorCode: 'UNAUTHORIZED',
    forbiddenOriginCode: 'FORBIDDEN_ORIGIN',
  });
  if (!verified) return false;
  request.authenticatedAiCaller = verified.callerId;
  return true;
}
