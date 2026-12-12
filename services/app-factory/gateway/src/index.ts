import http from 'node:http';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { verifyReleaseBundleHealth } from './health.js';

interface RegistryEntry {
  mode: 'release' | 'preview';
  appId: string;
  version: string;
  title: string;
  relativeRoot: string;
  frameAncestors: string[];
  expiresAt?: string;
}

interface Registry {
  schemaVersion: 1;
  generatedAt: string;
  artifactRoot: string;
  origins: Record<string, RegistryEntry>;
}

interface CookiePayload {
  appId: string;
  origin: string;
  version: string;
  userId: string;
  exp: number;
}

const config = {
  host: process.env.GATEWAY_HOST ?? '0.0.0.0',
  controlPort: Number(process.env.GATEWAY_CONTROL_PORT ?? 3399),
  registryPath: path.resolve(
    process.env.GATEWAY_REGISTRY_PATH ?? '/data/app-factory/gateway/registry.json'
  ),
  artifactRoot: path.resolve(
    process.env.GATEWAY_ARTIFACT_ROOT ?? '/data/app-factory/artifacts'
  ),
  factoryApiUrl: (process.env.GATEWAY_FACTORY_API_URL ?? 'http://factory-api:3004').replace(
    /\/+$/,
    ''
  ),
  internalToken: process.env.GATEWAY_INTERNAL_TOKEN ?? '',
  cookieSecret: process.env.GATEWAY_TICKET_SECRET ?? '',
  systemOrigin: process.env.GATEWAY_SYSTEM_ORIGIN ?? '',
  rangeStart: Number(process.env.GATEWAY_OFFICIAL_PORT_BASE ?? 3110),
  rangeEnd: Number(process.env.GATEWAY_PREVIEW_PORT_BASE ?? 3210) +
    Number(process.env.GATEWAY_PREVIEW_PORT_COUNT ?? 100) - 1,
  cookieName: 'swhi_factory_gateway',
};

if (!config.internalToken || !config.cookieSecret) {
  throw new Error('Gateway requires GATEWAY_INTERNAL_TOKEN and GATEWAY_TICKET_SECRET');
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

let registry: Registry | null = null;
let registryMtime = 0;

async function loadRegistry(): Promise<Registry | null> {
  const info = await stat(config.registryPath).catch(() => null);
  if (!info?.isFile()) return null;
  if (info.mtimeMs === registryMtime && registry) return registry;
  try {
    const parsed = JSON.parse(await readFile(config.registryPath, 'utf8')) as Registry;
    registry = parsed;
    registryMtime = info.mtimeMs;
    return registry;
  } catch {
    return registry;
  }
}

function entryForPort(port: number): RegistryEntry | null {
  if (!registry) return null;
  for (const [origin, entry] of Object.entries(registry.origins)) {
    try {
      if (new URL(origin).port === String(port)) {
        if (entry.mode === 'preview' && entry.expiresAt && Date.parse(entry.expiresAt) <= Date.now()) {
          return null;
        }
        return entry;
      }
    } catch {
      // ignore malformed
    }
  }
  return null;
}

function verifyTicketPayload(token: string): { appId: string; version: string; origin: string; exp: number } | null {
  const separator = token.indexOf('.');
  if (separator <= 0) return null;
  const body = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expected = createHmac('sha256', config.cookieSecret).update(body).digest('base64url');
  try {
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
    const raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      appId?: unknown;
      version?: unknown;
      origin?: unknown;
      exp?: unknown;
    };
    if (
      typeof raw.appId !== 'string' ||
      typeof raw.version !== 'string' ||
      typeof raw.origin !== 'string' ||
      typeof raw.exp !== 'number' ||
      raw.exp <= Date.now()
    ) {
      return null;
    }
    return { appId: raw.appId, version: raw.version, origin: raw.origin, exp: raw.exp };
  } catch {
    return null;
  }
}

function signCookie(payload: CookiePayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', config.cookieSecret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyCookie(token: string | undefined): CookiePayload | null {
  if (!token) return null;
  const separator = token.indexOf('.');
  if (separator <= 0) return null;
  const body = token.slice(0, separator);
  const sig = token.slice(separator + 1);
  const expected = createHmac('sha256', config.cookieSecret).update(body).digest('base64url');
  try {
    if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as CookiePayload;
    if (!payload.exp || payload.exp <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

async function redeemTicket(
  ticket: string,
  appId: string,
  origin: string
): Promise<{ mode: 'release' | 'preview'; version: string; userId: string; expiresAt: number } | null> {
  try {
    const response = await fetch(`${config.factoryApiUrl}/internal/gateway/redeem`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-factory-internal-token': config.internalToken,
      },
      body: JSON.stringify({ ticket, appId, origin }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      mode?: string;
      version?: string;
      userId?: string;
      expiresAt?: number;
    };
    if (!body.version || !body.userId || !body.expiresAt) return null;
    return {
      mode: body.mode === 'preview' ? 'preview' : 'release',
      version: body.version,
      userId: body.userId,
      expiresAt: body.expiresAt,
    };
  } catch {
    return null;
  }
}

function bootstrapHtml(nonce: string): string {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>正在打开应用</title>
<style>html,body{height:100%;margin:0;background:#0b1220;color:#dbe7ff;font-family:system-ui,-apple-system,"PingFang SC",sans-serif;display:grid;place-items:center}main{text-align:center;padding:24px}p{color:#8fa8cc;font-size:13px}</style>
</head><body><main><div id="status">正在验证访问权限…</div><p>SWHI App Factory · 受控应用制品</p></main>
<script nonce="${nonce}">
(() => {
  const status = document.getElementById('status');
  const match = location.hash.match(/__gw=([^&]+)/);
  if (!match) { status.textContent = '请从 InpediaOS 的 App Factory 打开此应用'; return; }
  const ticket = decodeURIComponent(match[1]);
  fetch('/__gw/session', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticket }), credentials: 'same-origin'
  }).then(async (response) => {
    if (!response.ok) {
      // A consumed ticket can still ride an existing host-only gateway cookie
      // after an iframe reload. Try the app path once; an invalid cookie ends
      // on the access-required page instead of redirecting in a loop.
      location.replace('/__gw/app/' + location.search);
      return;
    }
    location.replace('/__gw/app/' + location.search);
  }).catch(() => { status.textContent = '访问已过期或已撤销，请重新从 InpediaOS 打开'; });
})();
</script></body></html>`;
}

function securityHeaders(entry: RegistryEntry, isHtml: boolean): Record<string, string> {
  const ancestors = entry.frameAncestors.length > 0 ? entry.frameAncestors.join(' ') : "'none'";
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "worker-src 'none'",
      `frame-ancestors ${ancestors}`,
    ].join('; '),
    'Permissions-Policy': 'clipboard-write=(self), camera=(), microphone=(), geolocation=()',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': isHtml ? 'private, no-store' : 'private, max-age=300',
  };
}

function sendJson(response: http.ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(JSON.stringify(value));
}

function readBody(request: http.IncomingMessage, limit = 16 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    request.on('data', (chunk) => {
      data += String(chunk);
      if (data.length > limit) {
        reject(new Error('payload too large'));
        request.destroy();
      }
    });
    request.on('end', () => resolve(data));
    request.on('error', reject);
  });
}

async function serveAppFile(
  response: http.ServerResponse,
  entry: RegistryEntry,
  relativePath: string
): Promise<void> {
  const root = path.resolve(config.artifactRoot, entry.relativeRoot);
  let target = path.resolve(root, `.${relativePath}`);
  if (!target.startsWith(`${root}${path.sep}`) && target !== root) {
    response.writeHead(403).end('forbidden');
    return;
  }
  let info = await stat(target).catch(() => null);
  if (!info?.isFile() && !path.extname(relativePath)) {
    target = path.join(root, 'index.html');
    info = await stat(target).catch(() => null);
  }
  if (!info?.isFile()) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
    return;
  }
  const isHtml = target.endsWith('.html');
  const headers: Record<string, string> = {
    ...securityHeaders(entry, isHtml),
    'content-type': MIME[path.extname(target)] ?? 'application/octet-stream',
    'content-length': String(info.size),
  };
  response.writeHead(200, headers);
  createReadStream(target).pipe(response);
}

async function handleRequest(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  port: number
): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  const entry = entryForPort(port);

  if (url.pathname === '/health/live') {
    sendJson(response, 200, { status: 'ok', service: '@swhi/app-factory-gateway', port });
    return;
  }
  if (url.pathname === '/__gw/health') {
    const ticket = url.searchParams.get('__gw');
    if (!ticket) {
      sendJson(response, 400, { ok: false });
      return;
    }
    const proto = request.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    const origin = `${proto}://${request.headers.host ?? ''}`;
    const payload = verifyTicketPayload(ticket);
    if (!payload || payload.origin !== origin) {
      sendJson(response, 401, { ok: false });
      return;
    }
    const redeemed = await redeemTicket(ticket, payload.appId, origin);
    if (!redeemed) {
      sendJson(response, 401, { ok: false });
      return;
    }
    const releaseDir = path.resolve(config.artifactRoot, 'releases', payload.appId, payload.version);
    const bundleHealth = await verifyReleaseBundleHealth(releaseDir);
    sendJson(response, bundleHealth.ok ? 200 : 409, {
      ok: bundleHealth.ok,
      appId: payload.appId,
      version: payload.version,
      origin,
      indexBytes: bundleHealth.indexBytes,
      checkedAssets: bundleHealth.checkedAssets.length,
      jsAssets: bundleHealth.jsAssetCount,
      cssAssets: bundleHealth.cssAssetCount,
      missingAssets: bundleHealth.missingAssets,
      ...(bundleHealth.reason ? { reason: bundleHealth.reason } : {}),
    });
    return;
  }

  if (!entry) {
    response.writeHead(410, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    response.end('This application is not installed or its preview has expired.');
    return;
  }

  if (url.pathname === '/__gw/session' && request.method === 'POST') {
    if (!url.searchParams.get('__gw') && !request.headers['content-type']?.includes('application/json')) {
      response.writeHead(415).end('unsupported media type');
      return;
    }
    let ticket = '';
    try {
      const body = JSON.parse(await readBody(request)) as { ticket?: string };
      ticket = typeof body.ticket === 'string' ? body.ticket : '';
    } catch {
      response.writeHead(400).end('invalid payload');
      return;
    }
    const origin = `http://${request.headers.host ?? ''}`;
    const redeemed = ticket ? await redeemTicket(ticket, entry.appId, origin) : null;
    if (!redeemed) {
      sendJson(response, 401, { ok: false });
      return;
    }
    const cookie = signCookie({
      appId: entry.appId,
      origin,
      version: redeemed.version,
      userId: redeemed.userId,
      exp: Math.min(redeemed.expiresAt, Date.now() + 15 * 60_000),
    });
    const secure = origin.startsWith('https://') ? '; Secure' : '';
    response.writeHead(204, {
      'set-cookie': `${config.cookieName}=${encodeURIComponent(cookie)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor((Math.min(redeemed.expiresAt, Date.now() + 15 * 60_000) - Date.now()) / 1000)}${secure}`,
      'cache-control': 'no-store',
    });
    response.end();
    return;
  }

  if (url.pathname.startsWith('/__gw/app/')) {
    const cookies = parseCookies(request.headers.cookie);
    const session = verifyCookie(cookies[config.cookieName]);
    if (!session || session.appId !== entry.appId) {
      response.writeHead(401, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      response.end(bootstrapHtml(cryptoNonce()));
      return;
    }
    const relative = url.pathname.slice('/__gw/app'.length) || '/';
    await serveAppFile(response, entry, relative);
    return;
  }

  const cookies = parseCookies(request.headers.cookie);
  const session = verifyCookie(cookies[config.cookieName]);
  if (session?.appId === entry.appId) {
    response.writeHead(302, { location: `/__gw/app/${url.search}` });
    response.end();
    return;
  }

  const nonce = cryptoNonce();
  response.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': `default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-ancestors ${process.env.GATEWAY_SYSTEM_ORIGIN ?? "http://127.0.0.1:3080"}`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(bootstrapHtml(nonce));
}

function cryptoNonce(): string {
  return createHash('sha256').update(`${Date.now()}-${Math.random()}`).digest('base64url').slice(0, 24);
}

const servers = new Map<number, http.Server>();

function ensurePort(port: number): void {
  if (servers.has(port) || port < config.rangeStart || port > config.rangeEnd) return;
  const server = http.createServer((request, response) => {
    void handleRequest(request, response, port).catch((error) => {
      console.error('[gateway] request failed', error);
      if (!response.headersSent) response.writeHead(500).end('error');
    });
  });
  server.on('error', (error) => {
    console.error(`[gateway] could not bind port ${port}`, error.message);
    servers.delete(port);
  });
  server.listen(port, config.host, () => {
    servers.set(port, server);
  });
}

function bindAllPreallocatedPorts(): void {
  for (let port = config.rangeStart; port <= config.rangeEnd; port += 1) {
    ensurePort(port);
  }
}

async function reconcile(): Promise<void> {
  const loaded = await loadRegistry();
  if (!loaded) return;
  for (const origin of Object.keys(loaded.origins)) {
    try {
      const port = Number(new URL(origin).port);
      if (Number.isFinite(port)) ensurePort(port);
    } catch {
      // ignore
    }
  }
}

const controlServer = http.createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/health/live') {
    sendJson(response, 200, {
      status: 'ok',
      service: '@swhi/app-factory-gateway',
      boundPorts: servers.size,
      origins: registry ? Object.keys(registry.origins).length : 0,
      timestamp: new Date().toISOString(),
    });
    return;
  }
  if (url.pathname === '/health/ready') {
    sendJson(response, registry ? 200 : 503, {
      status: registry ? 'ok' : 'degraded',
      service: '@swhi/app-factory-gateway',
      boundPorts: servers.size,
      timestamp: new Date().toISOString(),
    });
    return;
  }
  response.writeHead(404).end('not found');
});

controlServer.listen(config.controlPort, config.host, () => {
  console.log(`[gateway] control server listening on ${config.controlPort}`);
});

bindAllPreallocatedPorts();
void reconcile();
setInterval(() => void reconcile(), 3_000).unref();

const shutdown = () => {
  controlServer.close();
  for (const server of servers.values()) server.close();
  setTimeout(() => process.exit(0), 1_000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
