import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { FACTORY_MODEL_PROVIDERS, type ModelProvider } from '@swhi/app-factory-contracts';

const BUILTIN_ORIGINS = new Set(
  Object.values(FACTORY_MODEL_PROVIDERS)
    .map((entry) => entry.baseUrl)
    .filter(Boolean)
    .map((url) => new URL(url).origin)
);

export class ModelEndpointPolicyError extends Error {
  readonly code = 'INVALID_MODEL_ENDPOINT';
  readonly statusCode = 400;
  constructor(message: string) {
    super(message);
  }
}

export function parseAllowedModelOrigins(raw?: string): string[] {
  if (!raw) return [];
  const origins: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        origins.push(parsed.origin);
      }
    } catch {
      // Ignore malformed operator entries rather than crashing startup.
    }
  }
  return Array.from(new Set(origins));
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
    return true;
  }
  const firstGroup = Number.parseInt(normalized.split(':')[0] || '0', 16);
  if (Number.isNaN(firstGroup)) return true;
  // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast
  if ((firstGroup & 0xfe00) === 0xfc00) return true;
  if ((firstGroup & 0xffc0) === 0xfe80) return true;
  if ((firstGroup & 0xff00) === 0xff00) return true;
  return false;
}

export function isPrivateIpAddress(address: string): boolean {
  const stripped = address.replace(/^\[|\]$/g, '');
  const version = net.isIP(stripped);
  if (version === 4) return isPrivateIpv4(stripped);
  if (version === 6) return isPrivateIpv6(stripped);
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.+$/, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.home.arpa')
  ) {
    return true;
  }
  if (isPrivateIpAddress(lower)) return true;
  const ipVersion = net.isIP(lower.replace(/^\[|\]$/g, ''));
  if (ipVersion === 0 && !lower.includes('.')) {
    // Reject bare internal service/container hostnames such as "postgres" or "platform-api".
    return true;
  }
  return false;
}

/**
 * Resolves and validates the canonical model API base URL for a provider.
 * Built-in providers always resolve to their official endpoint.
 * Custom providers require HTTPS and non-private public hosts unless explicitly
 * listed in the operator allowlist `allowedOrigins`.
 */
export function resolveModelBaseUrl(
  provider: ModelProvider,
  rawBaseUrl: string | undefined,
  allowedOrigins: readonly string[] = []
): string {
  if (provider !== 'custom') {
    return FACTORY_MODEL_PROVIDERS[provider].baseUrl;
  }
  const trimmed = rawBaseUrl?.trim();
  if (!trimmed) {
    throw new ModelEndpointPolicyError('自定义服务商必须填写接口地址（Base URL）');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ModelEndpointPolicyError('自定义接口地址格式无效，请填写完整的 HTTPS URL');
  }
  if (parsed.username || parsed.password) {
    throw new ModelEndpointPolicyError('接口地址不能包含内嵌凭据');
  }
  if (parsed.search || parsed.hash) {
    throw new ModelEndpointPolicyError('接口地址不能包含查询参数或哈希片段');
  }
  const canonicalPath = parsed.pathname.replace(/\/+$/, '');
  const canonical = `${parsed.origin}${canonicalPath}`;

  if (BUILTIN_ORIGINS.has(parsed.origin) || allowedOrigins.includes(parsed.origin)) {
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ModelEndpointPolicyError('仅支持 HTTP(S) 协议');
    }
    return canonical;
  }

  if (parsed.protocol !== 'https:') {
    throw new ModelEndpointPolicyError('自定义模型服务地址必须使用 HTTPS 协议');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new ModelEndpointPolicyError('自定义模型服务地址不允许指向本机或内网地址');
  }
  return canonical;
}

/**
 * Performs DNS resolution check before outbound requests to custom HTTPS endpoints
 * to prevent DNS rebinding to loopback or private networks.
 */
export async function assertSafeOutboundModelUrl(
  canonicalUrl: string,
  allowedOrigins: readonly string[] = []
): Promise<void> {
  const parsed = new URL(canonicalUrl);
  if (BUILTIN_ORIGINS.has(parsed.origin) || allowedOrigins.includes(parsed.origin)) {
    return;
  }
  if (parsed.protocol !== 'https:' || isBlockedHostname(parsed.hostname)) {
    throw new ModelEndpointPolicyError('自定义模型服务地址不符合安全策略');
  }
  if (net.isIP(parsed.hostname.replace(/^\[|\]$/g, '')) !== 0) {
    return;
  }
  let records: Array<{ address: string }>;
  try {
    records = await lookup(parsed.hostname, { all: true, verbatim: true });
  } catch {
    // Let the actual fetch surface network reachability errors cleanly.
    return;
  }
  for (const record of records) {
    if (isPrivateIpAddress(record.address)) {
      throw new ModelEndpointPolicyError('自定义模型服务域名解析到了内网或保留地址，已拒绝连接');
    }
  }
}
