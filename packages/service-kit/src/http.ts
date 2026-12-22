import type { FastifyReply, FastifyRequest, FastifyServerOptions } from 'fastify';
import { timingSafeEqualString } from './crypto.js';

export const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const DEFAULT_SENSITIVE_REDACT_PATHS: readonly string[] = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["x-csrf-token"]',
  'req.headers["x-swhi-service-secret"]',
  'res.headers.authorization',
  'res.headers["set-cookie"]',
  'body.password',
  'accessToken',
  '*.accessToken',
  '*.*.accessToken',
  'authorization',
  '*.authorization',
];

export interface BuildRedactedLoggerOptions {
  defaultEnabled?: boolean;
  extraRedactPaths?: readonly string[];
  level?: string;
}

export function buildRedactedLoggerOption(
  loggerOption: FastifyServerOptions['logger'] | undefined,
  options?: BuildRedactedLoggerOptions
): FastifyServerOptions['logger'] {
  const effective = loggerOption ?? options?.defaultEnabled ?? false;
  if (!effective) return false;
  const baseRedact = [
    ...DEFAULT_SENSITIVE_REDACT_PATHS,
    ...(options?.extraRedactPaths ?? []),
  ];
  if (effective === true) {
    return {
      ...(options?.level ? { level: options.level } : {}),
      redact: [...new Set(baseRedact)],
    };
  }
  const existingRedact =
    typeof effective === 'object' && 'redact' in effective && Array.isArray(effective.redact)
      ? effective.redact
      : [];
  return {
    ...(options?.level ? { level: options.level } : {}),
    ...effective,
    redact: [...new Set([...baseRedact, ...existingRedact])],
  };
}

export function buildValidationFieldErrors(
  validation: ReadonlyArray<{ instancePath?: string; message?: string }>,
  validationContext?: string
): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of validation) {
    const normalizedPath = (issue.instancePath ?? '').replace(/^\/+/, '').replaceAll('/', '.');
    const key = normalizedPath || validationContext || '_root';
    const message = issue.message?.trim() || 'Invalid value';
    const bucket = fieldErrors[key];
    if (bucket) {
      bucket.push(message);
    } else {
      fieldErrors[key] = [message];
    }
  }
  return fieldErrors;
}

export function isTrustedSingleHopProxy(address: string, hop: number): boolean {
  if (hop !== 0) return false;
  const normalized = address.toLowerCase();
  if (
    normalized === '::1' ||
    normalized.startsWith('127.') ||
    normalized.startsWith('::ffff:127.') ||
    normalized.startsWith('10.') ||
    normalized.startsWith('::ffff:10.') ||
    normalized.startsWith('192.168.') ||
    normalized.startsWith('::ffff:192.168.')
  ) {
    return true;
  }
  const v4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  const match = /^172\.(\d{1,3})\./.exec(v4);
  if (match) {
    const secondOctet = Number(match[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }
  return false;
}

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
