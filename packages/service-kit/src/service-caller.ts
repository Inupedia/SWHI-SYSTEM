import type { FastifyReply, FastifyRequest } from 'fastify';
import { hmacSha256Base64Url, timingSafeEqualString } from './crypto.js';
import { sendApiError } from './http.js';

export const INTERNAL_ACTOR_ASSERTION_HEADER = 'x-swhi-actor-assertion';
export const INTERNAL_BUSINESS_SESSION_HEADER = 'x-swhi-business-session-id';

export interface ServiceCallerEntry<TCaller extends string = string> {
  readonly callerId: TCaller;
  readonly token: string;
  readonly scopes?: readonly string[];
}

export interface VerifiedServiceCaller<TCaller extends string = string> {
  readonly callerId: TCaller;
  readonly scopes: ReadonlySet<string>;
  readonly isTestFallback: boolean;
}

export interface VerifyBearerServiceCallerOptions<TCaller extends string = string> {
  readonly callers: readonly ServiceCallerEntry<TCaller>[];
  /**
   * Legacy single-token fallback allowed ONLY when `callers` is empty AND
   * `allowFallback` is true (e.g. unit tests). Ignored whenever any explicit
   * per-caller credential is configured.
   */
  readonly fallback?: ServiceCallerEntry<TCaller> | null;
  readonly allowFallback?: boolean;
  readonly allowedCallers?: readonly TCaller[];
  readonly requiredScope?: string;
  readonly headerName?: string;
  readonly errorCode?: string;
  readonly forbiddenOriginCode?: string;
  readonly scopeErrorCode?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    internalCallerId?: string;
  }
}

function extractCredentialFromRequest(
  request: FastifyRequest,
  headerName?: string
): string | null {
  if (headerName && headerName.toLowerCase() !== 'authorization') {
    const raw = request.headers[headerName.toLowerCase()];
    const val = Array.isArray(raw) ? raw[0] : raw;
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
  }
  const auth = request.headers.authorization;
  if (typeof auth !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim() || null;
}

/**
 * Authenticates an internal service-to-service caller using per-caller secrets,
 * blocks browser `Origin` headers, binds caller identity from the matched credential,
 * and enforces optional caller ID / capability scope restrictions.
 */
export function verifyBearerServiceCaller<TCaller extends string = string>(
  request: FastifyRequest,
  reply: FastifyReply,
  options: VerifyBearerServiceCallerOptions<TCaller>
): VerifiedServiceCaller<TCaller> | null {
  const errorCode = options.errorCode ?? 'UNAUTHORIZED_SERVICE';
  if (request.headers.origin !== undefined) {
    sendApiError(
      reply,
      403,
      options.forbiddenOriginCode ?? 'FORBIDDEN_ORIGIN',
      'Internal service endpoints forbid browser Origin requests',
      request.id
    );
    return null;
  }

  const provided = extractCredentialFromRequest(request, options.headerName);
  if (!provided) {
    sendApiError(reply, 401, errorCode, 'Missing internal service credential', request.id);
    return null;
  }

  const activeCallers = options.callers.filter((entry) => entry.token.trim().length >= 16);
  let matched: ServiceCallerEntry<TCaller> | null = null;
  let isTestFallback = false;

  if (activeCallers.length > 0) {
    for (const candidate of activeCallers) {
      if (timingSafeEqualString(provided, candidate.token)) {
        matched = candidate;
      }
    }
  } else if (
    options.allowFallback &&
    options.fallback &&
    options.fallback.token.trim().length > 0 &&
    timingSafeEqualString(provided, options.fallback.token)
  ) {
    matched = options.fallback;
    isTestFallback = true;
  }

  if (!matched) {
    sendApiError(reply, 401, errorCode, 'Invalid internal service credential', request.id);
    return null;
  }

  if (
    !isTestFallback &&
    options.allowedCallers &&
    options.allowedCallers.length > 0 &&
    !options.allowedCallers.includes(matched.callerId)
  ) {
    sendApiError(
      reply,
      403,
      options.scopeErrorCode ?? 'FORBIDDEN_CALLER',
      `Service caller "${matched.callerId}" is not authorized for this internal endpoint`,
      request.id
    );
    return null;
  }

  const scopes = new Set(matched.scopes ?? []);
  if (!isTestFallback && options.requiredScope && !scopes.has(options.requiredScope) && !scopes.has('*')) {
    sendApiError(
      reply,
      403,
      options.scopeErrorCode ?? 'FORBIDDEN_CALLER_SCOPE',
      `Service caller "${matched.callerId}" lacks scope "${options.requiredScope}"`,
      request.id
    );
    return null;
  }

  request.internalCallerId = matched.callerId;
  return {
    callerId: matched.callerId,
    scopes,
    isTestFallback,
  };
}

export interface InternalActorAssertionPayload {
  readonly v: 1;
  readonly actorUserId: string;
  readonly sessionId: string;
  readonly exp: number;
}

const DEFAULT_ACTOR_ASSERTION_TTL_MS = 5 * 60_000;

export function signInternalActorAssertion(
  secret: string,
  input: {
    actorUserId: string;
    sessionId: string;
    ttlMs?: number;
    nowMs?: number;
  }
): string {
  if (!secret || secret.length < 16) {
    throw new Error('Actor assertion signing secret must be at least 16 characters');
  }
  const now = input.nowMs ?? Date.now();
  const payload: InternalActorAssertionPayload = {
    v: 1,
    actorUserId: input.actorUserId,
    sessionId: input.sessionId,
    exp: now + (input.ttlMs ?? DEFAULT_ACTOR_ASSERTION_TTL_MS),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = hmacSha256Base64Url(secret, `swhi-actor-assertion:v1:${encoded}`);
  return `v1.${encoded}.${sig}`;
}

export function verifyInternalActorAssertion(
  secret: string,
  token: string,
  expectedActorUserId: string,
  nowMs = Date.now()
):
  | { ok: true; payload: InternalActorAssertionPayload }
  | {
      ok: false;
      code: 'INVALID_ACTOR_ASSERTION' | 'ACTOR_ASSERTION_EXPIRED' | 'ACTOR_ASSERTION_MISMATCH';
      message: string;
    } {
  if (!secret || secret.length < 16 || typeof token !== 'string') {
    return { ok: false, code: 'INVALID_ACTOR_ASSERTION', message: 'Invalid actor assertion' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) {
    return { ok: false, code: 'INVALID_ACTOR_ASSERTION', message: 'Malformed actor assertion' };
  }
  const [, encoded, providedSig] = parts;
  const expectedSig = hmacSha256Base64Url(secret, `swhi-actor-assertion:v1:${encoded}`);
  if (!timingSafeEqualString(providedSig, expectedSig)) {
    return { ok: false, code: 'INVALID_ACTOR_ASSERTION', message: 'Actor assertion signature mismatch' };
  }
  let parsed: InternalActorAssertionPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as InternalActorAssertionPayload;
  } catch {
    return { ok: false, code: 'INVALID_ACTOR_ASSERTION', message: 'Corrupted actor assertion payload' };
  }
  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.actorUserId !== 'string' ||
    typeof parsed.sessionId !== 'string' ||
    !parsed.sessionId ||
    typeof parsed.exp !== 'number'
  ) {
    return { ok: false, code: 'INVALID_ACTOR_ASSERTION', message: 'Incomplete actor assertion payload' };
  }
  if (parsed.actorUserId !== expectedActorUserId) {
    return {
      ok: false,
      code: 'ACTOR_ASSERTION_MISMATCH',
      message: 'Actor assertion does not match requested actorUserId',
    };
  }
  if (nowMs > parsed.exp) {
    return { ok: false, code: 'ACTOR_ASSERTION_EXPIRED', message: 'Actor assertion expired' };
  }
  return { ok: true, payload: parsed };
}
