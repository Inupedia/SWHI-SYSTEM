import { sendApiError as sendApiErrorShared } from '@swhi/service-kit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PlatformApiConfig } from '../config/env.js';

export function sendApiError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  fieldErrors?: Record<string, string[]>
): FastifyReply {
  return sendApiErrorShared(
    reply,
    statusCode,
    code,
    message,
    requestId,
    fieldErrors ? { fieldErrors } : undefined
  );
}

export function buildCspHeader(config: PlatformApiConfig): string {
  const frameSrc =
    config.allowedAppOrigins.length > 0
      ? `'self' ${config.allowedAppOrigins.join(' ')}`
      : "'self'";
  return [
    "default-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    `frame-src ${frameSrc}`,
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob:",
    "connect-src 'self' blob:",
  ].join('; ');
}

export function applySecurityHeaders(reply: FastifyReply, config: PlatformApiConfig): void {
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('X-Frame-Options', 'DENY');
  reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  reply.header(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  );
  reply.header('Content-Security-Policy', buildCspHeader(config));
  if (config.nodeEnv === 'production') {
    reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  config: PlatformApiConfig
): boolean {
  const origin = request.headers.origin;
  if (!origin) {
    // Reject missing Origin on state-changing requests to prevent CSRF / cross-site form posts
    return false;
  }
  return config.trustedOrigins.includes(origin);
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  consume(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= this.maxRequests) {
      this.buckets.set(key, active);
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      return { allowed: false, retryAfterSec };
    }
    active.push(now);
    this.buckets.set(key, active);
    return { allowed: true, retryAfterSec: 0 };
  }

  reset(key?: string): void {
    if (key) {
      this.buckets.delete(key);
    } else {
      this.buckets.clear();
    }
  }
}
