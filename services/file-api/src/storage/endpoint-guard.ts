import dns from 'node:dns/promises';
import net from 'node:net';
import { StorageError } from './adapter.js';

const FORBIDDEN_INTERNAL_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  '0.0.0.0',
  'postgres',
  'platform-api',
  'production-api',
  'file-api',
  'files-preview',
  'swhi-web',
  'proxy',
  'factory-api',
  'factory-runner',
  'factory-gateway',
  'metadata.google.internal',
]);

function isForbiddenIpv4Octets(a: number, b: number): boolean {
  // Loopback 127.0.0.0/8, unspecified 0.0.0.0/8, link-local / metadata 169.254.0.0/16, multicast/reserved >=224
  return a === 127 || a === 0 || (a === 169 && b === 254) || a >= 224;
}

function expandIpv6Words(ip: string): number[] | null {
  const zoneStripped = ip.split('%')[0]!.toLowerCase();
  // Handle dotted IPv4 tail if present (e.g. ::ffff:127.0.0.1)
  let working = zoneStripped;
  const lastColon = working.lastIndexOf(':');
  if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
    const ipv4Part = working.slice(lastColon + 1);
    if (!net.isIPv4(ipv4Part)) return null;
    const oct = ipv4Part.split('.').map(Number);
    const hi = (((oct[0] ?? 0) << 8) | (oct[1] ?? 0)).toString(16);
    const lo = (((oct[2] ?? 0) << 8) | (oct[3] ?? 0)).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dblParts = working.split('::');
  if (dblParts.length > 2) return null;
  const head = dblParts[0] ? dblParts[0].split(':').filter(Boolean) : [];
  const tail = dblParts.length === 2 && dblParts[1] ? dblParts[1].split(':').filter(Boolean) : [];
  const missing = dblParts.length === 2 ? 8 - (head.length + tail.length) : 0;
  if (missing < 0) return null;
  const full = dblParts.length === 2 ? [...head, ...Array<string>(missing).fill('0'), ...tail] : head;
  if (full.length !== 8) return null;

  const words: number[] = [];
  for (const seg of full) {
    if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
    words.push(Number.parseInt(seg, 16));
  }
  return words;
}

export function isForbiddenIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '');
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    return isForbiddenIpv4Octets(parts[0] ?? 0, parts[1] ?? 0);
  }
  if (net.isIPv6(ip)) {
    const words = expandIpv6Words(ip);
    if (!words) return true;
    const isZeroPrefix6 = words.slice(0, 6).every((w) => w === 0);
    const isZeroPrefix5 = words.slice(0, 5).every((w) => w === 0);
    // :: (unspecified) or ::1 (loopback)
    if (isZeroPrefix6 && words[6] === 0 && (words[7] === 0 || words[7] === 1)) {
      return true;
    }
    // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::w6:w7
    if ((isZeroPrefix5 && words[5] === 0xffff) || (isZeroPrefix6 && words[6]! > 0)) {
      const a = (words[6]! >> 8) & 0xff;
      const b = words[6]! & 0xff;
      return isForbiddenIpv4Octets(a, b);
    }
    const w0 = words[0]!;
    // fe80::/10 link-local (fe80..febf) or ff00::/8 multicast
    if ((w0 & 0xffc0) === 0xfe80 || (w0 & 0xff00) === 0xff00) {
      return true;
    }
    return false;
  }
  return false;
}

/**
 * Canonicalizes a host string via WHATWG URL parsing (converting shorthand/hex/octal IPv4 like
 * `127.1` / `0x7f000001` and IPv6 literals like `0:0:0:0:0:0:0:1` or `[::ffff:127.0.0.1]`)
 * and rejects loopback, link-local, metadata, or internal Docker container hostnames.
 */
export function assertSafeStorageHost(rawHost: string, label: string): string {
  const trimmed = rawHost.trim().replace(/^\[|\]$/g, '');
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('@') ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    /\s/.test(trimmed)
  ) {
    throw new StorageError('STORAGE_ERROR', `${label} 主机地址格式无效`, 400);
  }

  let canonicalHost: string;
  try {
    const urlInput = trimmed.includes(':') ? `http://[${trimmed}]` : `http://${trimmed}`;
    const parsed = new URL(urlInput);
    if (parsed.port || parsed.username || parsed.password || parsed.pathname !== '/') {
      throw new Error('unexpected host components');
    }
    canonicalHost = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    throw new StorageError('STORAGE_ERROR', `${label} 主机地址格式无效`, 400);
  }

  if (
    FORBIDDEN_INTERNAL_HOSTS.has(canonicalHost) ||
    canonicalHost.endsWith('.docker.internal') ||
    canonicalHost.endsWith('.localhost')
  ) {
    throw new StorageError('STORAGE_ERROR', `${label} 禁止指向回环地址或容器内部服务名`, 400);
  }

  if (net.isIP(canonicalHost) && isForbiddenIp(canonicalHost)) {
    throw new StorageError('STORAGE_ERROR', `${label} 禁止指向本地回环、链路本地或保留网段地址`, 400);
  }
  return canonicalHost;
}

export function assertSafeStorageUrl(rawUrl: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new StorageError('STORAGE_ERROR', `${label} 必须是合法的 HTTP/HTTPS URL`, 400);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new StorageError('STORAGE_ERROR', `${label} 仅支持 http:// 或 https:// 协议`, 400);
  }
  if (parsed.username || parsed.password) {
    throw new StorageError('STORAGE_ERROR', `${label} 不允许在 URL 中内嵌账号密码`, 400);
  }
  if (parsed.search || parsed.hash) {
    throw new StorageError('STORAGE_ERROR', `${label} 不允许包含查询参数或锚点`, 400);
  }
  assertSafeStorageHost(parsed.hostname, label);
  return parsed.toString().replace(/\/+$/, '');
}

export async function assertSafeResolvedStorageHost(rawHost: string, label: string): Promise<string> {
  const canonicalHost = assertSafeStorageHost(rawHost, label);
  if (net.isIP(canonicalHost)) return canonicalHost;

  try {
    const records = await dns.lookup(canonicalHost, { all: true });
    if (records.length === 0) {
      throw new StorageError('STORAGE_ERROR', `${label} 域名无法解析`, 400);
    }
    for (const rec of records) {
      if (isForbiddenIp(rec.address)) {
        throw new StorageError(
          'STORAGE_ERROR',
          `${label} 域名解析结果指向被禁止的本地回环或保留地址`,
          400
        );
      }
    }
  } catch (err) {
    if (err instanceof StorageError) throw err;
    // Allow saving/probing if intranet DNS fails transiently; subsequent connector probe will report offline cleanly
  }
  return canonicalHost;
}

export async function assertSafeResolvedStorageUrl(rawUrl: string, label: string): Promise<string> {
  const cleanUrl = assertSafeStorageUrl(rawUrl, label);
  const parsed = new URL(cleanUrl);
  await assertSafeResolvedStorageHost(parsed.hostname, label);
  return cleanUrl;
}
