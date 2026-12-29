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
  /** Enforces explicit secret requirement even on LAN HTTP (`NODE_ENV=development`). */
  requireExplicit?: boolean;
  envName?: string;
}

function isStrictSecretsEnvEnabled(): boolean {
  const raw = process.env.SWHI_STRICT_SECRETS?.trim().toLowerCase();
  return raw === 'true' || raw === '1';
}

/**
 * Resolves a server-side HMAC key for CSRF token derivation.
 * - Production or `SWHI_STRICT_SECRETS=true` fails closed unless an explicit >= 32-char secret is configured.
 * - Local dev/test without strict mode derives a deterministic per-service key
 *   from runtime secret material rather than a hardcoded source literal.
 */
export function resolveCsrfSecret(options: ResolveCsrfSecretOptions): string {
  const explicit = options.explicitSecret?.trim() ?? '';
  if (explicit.length >= 32) {
    return explicit;
  }
  if (options.isProduction || options.requireExplicit || isStrictSecretsEnvEnabled()) {
    const envName = options.envName ?? 'SESSION_CSRF_SECRET';
    throw new Error(
      `Startup refused: ${envName} (>= 32 chars) must be explicitly configured without fallback`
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
