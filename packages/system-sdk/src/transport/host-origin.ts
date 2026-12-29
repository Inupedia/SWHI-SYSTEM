const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

function normalizeHttpOrigin(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves the default-deny allowlist of trusted SWHI System Host origins for iframe RPC.
 * Never returns or permits `'*'`:
 *  1. If `explicit` is supplied, validates and uses only those exact HTTP(S) origins.
 *  2. Otherwise combines any explicit build/runtime `VITE_SWHI_HOST_ORIGIN` / `__SWHI_HOST_ORIGIN__`,
 *     a same-host (or loopback-paired) `document.referrer` origin, and canonical same-host Shell ports.
 */
export function resolveTrustedHostOrigins(explicit?: readonly string[]): string[] {
  const resolved = new Set<string>();
  const selfOrigin =
    typeof window !== 'undefined' && window.location
      ? normalizeHttpOrigin(window.location.origin)
      : null;

  if (explicit && explicit.length > 0) {
    for (const candidate of explicit) {
      const origin = normalizeHttpOrigin(candidate);
      if (origin) resolved.add(origin);
    }
    return Array.from(resolved);
  }

  const globalOrigin = normalizeHttpOrigin(
    (globalThis as { __SWHI_HOST_ORIGIN__?: string }).__SWHI_HOST_ORIGIN__
  );
  if (globalOrigin) resolved.add(globalOrigin);

  const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
  const envOriginsRaw = metaEnv?.VITE_SWHI_HOST_ORIGIN ?? metaEnv?.VITE_SYSTEM_PUBLIC_ORIGIN;
  if (envOriginsRaw) {
    for (const part of envOriginsRaw.split(',')) {
      const origin = normalizeHttpOrigin(part);
      if (origin) resolved.add(origin);
    }
  }

  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname } = window.location;
    if ((protocol === 'http:' || protocol === 'https:') && hostname) {
      if (typeof document !== 'undefined' && document.referrer) {
        try {
          const refUrl = new URL(document.referrer);
          const refOrigin = normalizeHttpOrigin(refUrl.origin);
          const sameHostOrLoopback =
            refUrl.hostname === hostname ||
            (isLoopbackHost(refUrl.hostname) && isLoopbackHost(hostname));
          if (refOrigin && refOrigin !== selfOrigin && sameHostOrLoopback) {
            resolved.add(refOrigin);
          }
        } catch {
          // Ignore malformed referrer
        }
      }

      const defaultProdShell = normalizeHttpOrigin(`${protocol}//${hostname}:3080`);
      if (defaultProdShell && defaultProdShell !== selfOrigin) {
        resolved.add(defaultProdShell);
      }
      if (isLoopbackHost(hostname)) {
        for (const host of ['127.0.0.1', 'localhost']) {
          for (const port of ['5173', '3080']) {
            const devShell = normalizeHttpOrigin(`${protocol}//${host}:${port}`);
            if (devShell && devShell !== selfOrigin) {
              resolved.add(devShell);
            }
          }
        }
      }
    }
  }

  return Array.from(resolved);
}
