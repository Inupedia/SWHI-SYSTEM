import type { FastifyReply, FastifyRequest } from 'fastify';
import { timingSafeEqualString } from './crypto.js';

export const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isSafeHttpMethod(method: string): boolean {
  return SAFE_HTTP_METHODS.has(method.toUpperCase());
}

export interface SendApiErrorOptions {
  fieldErrors?: Record<string, string[]>;
  retryable?: boolean;
  upstreamCode?: number;
}

export function sendApiError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  options?: SendApiErrorOptions
): FastifyReply {
  const fieldErrors =
    options?.fieldErrors && Object.keys(options.fieldErrors).length > 0
      ? options.fieldErrors
      : undefined;
  return reply.code(statusCode).send({
    error: {
      code,
      message,
      requestId,
      ...(options?.retryable !== undefined ? { retryable: options.retryable } : {}),
      ...(fieldErrors ? { fieldErrors } : {}),
      ...(options?.upstreamCode !== undefined ? { upstreamCode: options.upstreamCode } : {}),
    },
  });
}

export interface VerifyOriginOptions {
  errorCode?: string;
  errorMessage?: string;
  retryable?: boolean;
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  trustedOrigins: readonly string[],
  options?: VerifyOriginOptions
): boolean {
  const origin = request.headers.origin;
  if (!origin || !trustedOrigins.includes(origin)) {
    sendApiError(
      reply,
      403,
      options?.errorCode ?? 'FORBIDDEN_ORIGIN',
      options?.errorMessage ?? 'Untrusted request origin',
      request.id,
      options?.retryable !== undefined ? { retryable: options.retryable } : undefined
    );
    return false;
  }
  return true;
}

export interface VerifyCsrfOptions {
  errorCode?: string;
  errorMessage?: string;
  retryable?: boolean;
}

export function verifyCsrfHeader(
  request: FastifyRequest,
  reply: FastifyReply,
  expectedCsrfToken: string,
  options?: VerifyCsrfOptions
): boolean {
  const provided = request.headers['x-csrf-token'];
  if (typeof provided === 'string' && timingSafeEqualString(provided, expectedCsrfToken)) {
    return true;
  }
  sendApiError(
    reply,
    403,
    options?.errorCode ?? 'INVALID_CSRF',
    options?.errorMessage ?? 'Invalid or missing CSRF token',
    request.id,
    options?.retryable !== undefined ? { retryable: options.retryable } : undefined
  );
  return false;
}
