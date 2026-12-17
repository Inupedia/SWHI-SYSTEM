import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildLocalOriginAliases,
  createRemoteProxyServer,
  isMeAppsCatalogRequest,
  parseEnvFile,
  rewriteAppsCatalogPayload,
  rewriteCspHeader,
  rewriteLocationHeader,
  rewriteOriginHeader,
  rewriteRefererHeader,
  rewriteSetCookieHeaders,
} from './dev-web-proxy.mjs';

/** @type {Array<() => Promise<void>>} */
const cleanups = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) await fn();
  }
});

/**
 * Starts a local mock upstream HTTP server bound to 127.0.0.1:0.
 *
 * @param {http.RequestListener} handler
 * @returns {Promise<{ origin: string; close: () => Promise<void> }>}
 */
async function startMockUpstream(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const close = () =>
    new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });
  cleanups.push(close);
  return { origin: `http://127.0.0.1:${port}`, close };
}

describe('dev-web-proxy pure helpers', () => {
  it('parses dotenv files with quotes, comments, and CRLF', () => {
    const parsed = parseEnvFile(
      [
        '# comment',
        'SWHI_DEPLOY_HOST="swhi-lan"',
        "SYSTEM_HTTP_PORT='3080'\r",
        'PRODUCTION_HTTP_PORT=3082',
        'INVALID_LINE_WITHOUT_EQUALS',
        '',
      ].join('\n')
    );
    expect(parsed).toEqual({
      SWHI_DEPLOY_HOST: 'swhi-lan',
      SYSTEM_HTTP_PORT: '3080',
      PRODUCTION_HTTP_PORT: '3082',
    });
  });

  it('rewrites only trusted local origins and leaves external origins fail-closed', () => {
    const locals = buildLocalOriginAliases(5177);
    const remote = 'http://192.0.2.10:3082';

    expect(rewriteOriginHeader('http://127.0.0.1:5177', locals, remote)).toBe(remote);
    expect(rewriteOriginHeader('http://localhost:5177', locals, remote)).toBe(remote);
    expect(rewriteOriginHeader('https://evil.example', locals, remote)).toBe('https://evil.example');
    expect(rewriteOriginHeader(undefined, locals, remote)).toBeUndefined();

    expect(rewriteRefererHeader('http://127.0.0.1:5177/projects?page=2', locals, remote)).toBe(
      'http://192.0.2.10:3082/projects?page=2'
    );
    expect(rewriteRefererHeader('https://evil.example/phish', locals, remote)).toBe(
      'https://evil.example/phish'
    );
  });

  it('rewrites CSP frame-src for system and frame-ancestors for sub-apps', () => {
    const systemCsp =
      "default-src 'self'; frame-ancestors 'none'; frame-src 'self' http://192.0.2.10:3082; script-src 'self'";
    const nextSystem = rewriteCspHeader(systemCsp, {
      role: 'system',
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: ['http://127.0.0.1:5175', 'http://127.0.0.1:5177'],
    });
    expect(nextSystem).toContain("frame-ancestors 'none'");
    expect(nextSystem).toContain('http://127.0.0.1:5175');
    expect(nextSystem).toContain('http://127.0.0.1:5177');
    expect(nextSystem).toContain('http://192.0.2.10:3082');

    const appCsp =
      "default-src 'self'; frame-ancestors http://192.0.2.10:3080; script-src 'self'";
    const nextApp = rewriteCspHeader(appCsp, {
      role: 'app',
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: ['http://127.0.0.1:5177'],
    });
    expect(nextApp).toContain('frame-ancestors http://127.0.0.1:5173');
    expect(nextApp).not.toContain('http://192.0.2.10:3080');
  });

  it('strips Secure cookie attribute only when requested and rewrites matching redirects', () => {
    const cookies = ['swhi_local_session=abc; Path=/; HttpOnly; SameSite=Lax; Secure'];
    expect(rewriteSetCookieHeaders(cookies, { stripSecure: false })).toEqual(cookies);
    expect(rewriteSetCookieHeaders(cookies, { stripSecure: true })).toEqual([
      'swhi_local_session=abc; Path=/; HttpOnly; SameSite=Lax',
    ]);

    expect(
      rewriteLocationHeader(
        'http://192.0.2.10:3080/login?next=%2F',
        'http://192.0.2.10:3080',
        'http://127.0.0.1:5173'
      )
    ).toBe('http://127.0.0.1:5173/login?next=%2F');
    expect(
      rewriteLocationHeader(
        'https://other.example/login',
        'http://192.0.2.10:3080',
        'http://127.0.0.1:5173'
      )
    ).toBe('https://other.example/login');
  });

  it('remaps only official app origins in /api/v1/me/apps payload while preserving paths and unmanaged apps', () => {
    const payload = JSON.stringify({
      apps: [
        {
          revision: 3,
          manifest: {
            id: 'production.management',
            entry: 'http://192.0.2.10:3082/workbench?tab=active',
            allowedOrigins: ['http://192.0.2.10:3082'],
          },
        },
        {
          revision: 1,
          manifest: {
            id: 'factory.generated.demo',
            entry: 'http://192.0.2.10:3110/',
            allowedOrigins: ['http://192.0.2.10:3110'],
          },
        },
      ],
    });

    const result = rewriteAppsCatalogPayload(payload, {
      'production.management': 'http://127.0.0.1:5177',
      'files.workspace': 'http://127.0.0.1:5175',
    });

    expect(result.rewritten).toBe(true);
    const parsed = JSON.parse(result.body);
    expect(parsed.apps[0].manifest.entry).toBe('http://127.0.0.1:5177/workbench?tab=active');
    expect(parsed.apps[0].manifest.allowedOrigins).toEqual(['http://127.0.0.1:5177']);
    expect(parsed.apps[1].manifest.entry).toBe('http://192.0.2.10:3110/');
    expect(parsed.apps[1].manifest.allowedOrigins).toEqual(['http://192.0.2.10:3110']);

    expect(isMeAppsCatalogRequest('GET', '/api/v1/me/apps')).toBe(true);
    expect(isMeAppsCatalogRequest('GET', '/api/v1/me/apps?refresh=1')).toBe(true);
    expect(isMeAppsCatalogRequest('POST', '/api/v1/me/apps')).toBe(false);
    expect(isMeAppsCatalogRequest('GET', '/api/v1/admin/apps')).toBe(false);
  });
});

describe('createRemoteProxyServer integration', () => {
  it('rewrites Origin, strips conditional cache headers, and remaps /api/v1/me/apps in api-bridge mode', async () => {
    /** @type {Array<{ method?: string; url?: string; origin?: string; acceptEncoding?: string; ifNoneMatch?: string }>} */
    const seen = [];
    const upstream = await startMockUpstream((req, res) => {
      seen.push({
        method: req.method,
        url: req.url,
        origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
        acceptEncoding:
          typeof req.headers['accept-encoding'] === 'string'
            ? req.headers['accept-encoding']
            : undefined,
        ifNoneMatch:
          typeof req.headers['if-none-match'] === 'string'
            ? req.headers['if-none-match']
            : undefined,
      });

      if (req.url?.startsWith('/api/v1/me/apps')) {
        res.writeHead(200, {
          'content-type': 'application/json',
          etag: '"remote-etag"',
        });
        res.end(
          JSON.stringify({
            apps: [
              {
                manifest: {
                  id: 'files.workspace',
                  entry: 'http://192.0.2.10:3083/',
                  allowedOrigins: ['http://192.0.2.10:3083'],
                },
              },
            ],
          })
        );
        return;
      }

      if (req.url === '/api/v1/auth/login') {
        res.writeHead(200, {
          'content-type': 'application/json',
          'set-cookie': 'swhi_local_session=tok123; Path=/; HttpOnly; SameSite=Lax',
        });
        res.end(JSON.stringify({ ok: true, originSeen: req.headers.origin }));
        return;
      }

      res.writeHead(404).end();
    });

    const bridge = await createRemoteProxyServer({
      mode: 'api-bridge',
      role: 'system',
      localPort: 5173,
      remoteOrigin: upstream.origin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: ['http://127.0.0.1:5175'],
      appOriginMap: { 'files.workspace': 'http://127.0.0.1:5175' },
    });
    cleanups.push(bridge.close);

    const loginRes = await fetch(`http://127.0.0.1:${bridge.listenPort}/api/v1/auth/login`, {
      method: 'POST',
      headers: { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' },
      body: JSON.stringify({ login: 'dev' }),
    });
    expect(loginRes.status).toBe(200);
    expect(await loginRes.json()).toEqual({ ok: true, originSeen: upstream.origin });
    expect(loginRes.headers.get('set-cookie')).toContain('swhi_local_session=tok123');

    const appsRes = await fetch(`http://127.0.0.1:${bridge.listenPort}/api/v1/me/apps?refresh=1`, {
      headers: { 'if-none-match': '"remote-etag"', 'accept-encoding': 'gzip, br' },
    });
    expect(appsRes.status).toBe(200);
    expect(appsRes.headers.get('etag')).toBeNull();
    const appsBody = await appsRes.json();
    expect(appsBody.apps[0].manifest.entry).toBe('http://127.0.0.1:5175/');
    expect(appsBody.apps[0].manifest.allowedOrigins).toEqual(['http://127.0.0.1:5175']);

    expect(seen[1]?.acceptEncoding).toBe('identity');
    expect(seen[1]?.ifNoneMatch).toBeUndefined();
  });

  it('rewrites sub-app CSP frame-ancestors and streams SSE cleanly in passthrough mode', async () => {
    const upstream = await startMockUpstream((req, res) => {
      if (req.url === '/') {
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'content-security-policy':
            "default-src 'self'; frame-ancestors http://192.0.2.10:3080; script-src 'self'",
          'x-frame-options': 'SAMEORIGIN',
        });
        res.end('<html><body>ok</body></html>');
        return;
      }
      if (req.url === '/api/v1/events') {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
        });
        res.write('event: ping\ndata: ok\n\n');
        setTimeout(() => {
          res.write('event: changed\ndata: {"id":"n1"}\n\n');
          res.end();
        }, 20);
        return;
      }
      res.writeHead(404).end();
    });

    const passthrough = await createRemoteProxyServer({
      mode: 'passthrough',
      role: 'app',
      localPort: 5175,
      listenPort: 0,
      remoteOrigin: upstream.origin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: ['http://127.0.0.1:5175'],
    });
    cleanups.push(passthrough.close);

    const htmlRes = await fetch(`http://127.0.0.1:${passthrough.listenPort}/`);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get('content-security-policy')).toContain(
      'frame-ancestors http://127.0.0.1:5173'
    );
    expect(htmlRes.headers.get('x-frame-options')).toBeNull();

    const sseRes = await fetch(`http://127.0.0.1:${passthrough.listenPort}/api/v1/events`);
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
    const sseText = await sseRes.text();
    expect(sseText).toContain('event: ping');
    expect(sseText).toContain('event: changed');
  });
});
