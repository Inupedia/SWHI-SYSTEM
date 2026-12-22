import crypto from 'node:crypto';

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hmacSha256Base64Url(secret: string, value: string): string {
  return crypto.createHmac('sha256', secret).update(value, 'utf8').digest('base64url');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface ResolveCsrfSecretOptions {
  explicitSecret?: string | null;
  fallbackMaterial: string;
  domain: string;
  isProduction: boolean;
  envName?: string;
}

/**
 * Resolves a server-side HMAC key for CSRF token derivation.
 * - Production fails closed unless an explicit >= 32-char secret is configured.
 * - Non-production (LAN HTTP / dev / test) derives a deterministic per-service key
 *   from runtime secret material (serviceSecret / databaseUrl) rather than a
 *   hardcoded source literal.
 */
export function resolveCsrfSecret(options: ResolveCsrfSecretOptions): string {
  const explicit = options.explicitSecret?.trim() ?? '';
  if (explicit.length >= 32) {
    return explicit;
  }
  if (options.isProduction) {
    const envName = options.envName ?? 'SESSION_CSRF_SECRET';
    throw new Error(
      `Production startup refused: ${envName} (>= 32 chars) is required in production`
    );
  }
  const fallback = options.fallbackMaterial.trim();
  if (!fallback) {
    throw new Error(`Missing CSRF fallback material for domain "${options.domain}"`);
  }
  return sha256Hex(`swhi-csrf-key:${options.domain}:${fallback}`);
}

/**
 * Derives a session-bound CSRF token using HMAC-SHA256 with a server-side secret
 * and explicit domain separation.
 */
export function deriveCsrfToken(
  rawSessionToken: string,
  csrfSecret: string,
  domain: string
): string {
  if (!csrfSecret || csrfSecret.length < 16) {
    throw new Error(`CSRF secret for "${domain}" must be at least 16 characters`);
  }
  return hmacSha256Base64Url(csrfSecret, `${domain}:${rawSessionToken}`);
}
