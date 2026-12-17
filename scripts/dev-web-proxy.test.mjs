import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildLocalOriginAliases,
  createRemoteProxyServer,
  isMeAppsCatalogRequest,
  loadCaCertPem,
  parseEnvFile,
  resolveTlsConfig,
  rewriteAppsCatalogPayload,
  rewriteCspHeader,
  rewriteLocationHeader,
  rewriteOriginHeader,
  rewriteRefererHeader,
  rewriteSetCookieHeaders,
  shouldStripSecureCookie,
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

/**
 * Generates an ephemeral test CA and leaf server certificate valid for `127.0.0.1`.
 * Cleaned up automatically in `afterEach`.
 */
function createEphemeralTestCerts() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-dev-proxy-tls-'));
  cleanups.push(async () => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const caKeyPath = path.join(dir, 'ca.key');
  const caCertPath = path.join(dir, 'ca.pem');
  const serverKeyPath = path.join(dir, 'server.key');
  const serverCsrPath = path.join(dir, 'server.csr');
  const serverCertPath = path.join(dir, 'server.pem');
  const extPath = path.join(dir, 'ext.cnf');

  fs.writeFileSync(
    extPath,
    [
      'basicConstraints=CA:FALSE',
      'keyUsage=digitalSignature,keyEncipherment',
      'extendedKeyUsage=serverAuth',
      'subjectAltName=IP:127.0.0.1,DNS:localhost',
    ].join('\n') + '\n'
  );

  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      caKeyPath,
      '-out',
      caCertPath,
      '-days',
      '2',
      '-subj',
      '/CN=SWHI Test Internal CA',
      '-addext',
      'basicConstraints=critical,CA:TRUE',
      '-addext',
      'keyUsage=critical,keyCertSign,cRLSign',
    ],
    { stdio: 'pipe' }
  );

  execFileSync(
    'openssl',
    [
      'req',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      serverKeyPath,
      '-out',
      serverCsrPath,
      '-subj',
      '/CN=127.0.0.1',
    ],
    { stdio: 'pipe' }
  );

  execFileSync(
    'openssl',
    [
      'x509',
      '-req',
      '-in',
      serverCsrPath,
      '-CA',
      caCertPath,
      '-CAkey',
      caKeyPath,
      '-CAcreateserial',
      '-out',
      serverCertPath,
      '-days',
      '2',
      '-extfile',
      extPath,
    ],
    { stdio: 'pipe' }
  );

  return {
    dir,
    caCertPath,
    caCertPem: fs.readFileSync(caCertPath, 'utf8'),
    serverKeyPem: fs.readFileSync(serverKeyPath, 'utf8'),
    serverCertPem: fs.readFileSync(serverCertPath, 'utf8'),
  };
}

/**
 * Starts a local mock upstream HTTPS server bound to 127.0.0.1:0.
 *
 * @param {{ key: string; cert: string }} credentials
 * @param {http.RequestListener} handler
 * @returns {Promise<{ origin: string; port: number; close: () => Promise<void> }>}
 */
async function startMockHttpsUpstream(credentials, handler) {
  const server = https.createServer(credentials, handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const close = () =>
    new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });
  cleanups.push(close);
  return { origin: `https://127.0.0.1:${port}`, port, close };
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

  it('restricts Set-Cookie Secure stripping strictly to 127.0.0.1 HTTP loopback for HTTPS remotes', () => {
    expect(
      shouldStripSecureCookie({
        isRemoteHttps: true,
        bindHost: '127.0.0.1',
        localOrigin: 'http://127.0.0.1:5173',
      })
    ).toBe(true);
    expect(
      shouldStripSecureCookie({
        isRemoteHttps: false,
        bindHost: '127.0.0.1',
        localOrigin: 'http://127.0.0.1:5173',
      })
    ).toBe(false);
    expect(
      shouldStripSecureCookie({
        isRemoteHttps: true,
        bindHost: '0.0.0.0',
        localOrigin: 'http://127.0.0.1:5173',
      })
    ).toBe(false);
    expect(
      shouldStripSecureCookie({
        isRemoteHttps: true,
        bindHost: '127.0.0.1',
        localOrigin: 'http://localhost:5173',
      })
    ).toBe(false);
    expect(
      shouldStripSecureCookie({
        isRemoteHttps: true,
        bindHost: '127.0.0.1',
        localOrigin: 'https://127.0.0.1:5173',
      })
    ).toBe(false);
  });

  it('resolves strict TLS by default, respects CA priority, and requires explicit opt-in for insecure TLS', () => {
    const strictDefault = resolveTlsConfig({ scheme: 'https', env: {} });
    expect(strictDefault.rejectUnauthorized).toBe(true);
    expect(strictDefault.insecureTls).toBe(false);
    expect(strictDefault.ca).toBeUndefined();
    expect(strictDefault.mode).toBe('strict (default)');

    const withExtraCa = resolveTlsConfig({
      scheme: 'https',
      env: { NODE_EXTRA_CA_CERTS: '/etc/ssl/corp-extra.pem' },
    });
    expect(withExtraCa.rejectUnauthorized).toBe(true);
    expect(withExtraCa.ca).toBeUndefined();
    expect(withExtraCa.mode).toContain('NODE_EXTRA_CA_CERTS');

    const httpMode = resolveTlsConfig({ scheme: 'http', env: {} });
    expect(httpMode.mode).toBe('n/a (http)');

    const nonOneEnv = resolveTlsConfig({
      scheme: 'https',
      env: { SWHI_DEV_INSECURE_TLS: 'true' },
    });
    expect(nonOneEnv.rejectUnauthorized).toBe(true);
    expect(nonOneEnv.insecureTls).toBe(false);

    const envInsecure = resolveTlsConfig({
      scheme: 'https',
      env: { SWHI_DEV_INSECURE_TLS: '1' },
    });
    expect(envInsecure.rejectUnauthorized).toBe(false);
    expect(envInsecure.insecureTls).toBe(true);
    expect(envInsecure.mode).toBe('insecure (SWHI_DEV_INSECURE_TLS=1)');

    const certsA = createEphemeralTestCerts();
    const certsB = createEphemeralTestCerts();

    // CLI --ca-cert takes precedence over SWHI_DEV_CA_CERT env
    const cliPriority = resolveTlsConfig({
      scheme: 'https',
      caCertPath: certsA.caCertPath,
      env: { SWHI_DEV_CA_CERT: certsB.caCertPath },
    });
    expect(cliPriority.rejectUnauthorized).toBe(true);
    expect(cliPriority.caSource).toBe('--ca-cert');
    expect(cliPriority.caCertPath).toBe(certsA.caCertPath);
    expect(cliPriority.mode).toBe(`custom-ca (${certsA.caCertPath})`);
    expect(Array.isArray(cliPriority.ca)).toBe(true);
    expect(cliPriority.ca?.length).toBeGreaterThan(tls.rootCertificates.length);
    expect(cliPriority.ca).toContain(certsA.caCertPem);

    // Invalid or missing CA file throws immediately
    expect(() => loadCaCertPem(path.join(certsA.dir, 'missing-ca.pem'))).toThrow(
      /Failed to read CA certificate/
    );
    const badPemPath = path.join(certsA.dir, 'not-a-cert.pem');
    fs.writeFileSync(badPemPath, 'hello world');
    expect(() => loadCaCertPem(badPemPath)).toThrow(/Invalid CA certificate/);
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

  it('rejects untrusted self-signed HTTPS upstream by default and succeeds with custom CA or explicit insecure opt-in', async () => {
    const certs = createEphemeralTestCerts();
    const upstream = await startMockHttpsUpstream(
      { key: certs.serverKeyPem, cert: certs.serverCertPem },
      (req, res) => {
        if (req.url === '/api/v1/ping') {
          res.writeHead(200, {
            'content-type': 'application/json',
            'set-cookie': 'swhi_session=xyz; Path=/; HttpOnly; SameSite=Lax; Secure',
          });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        res.writeHead(404).end();
      }
    );

    // 1. Default strict TLS rejects unknown self-signed cert
    /** @type {Error[]} */
    const strictErrors = [];
    const strictProxy = await createRemoteProxyServer({
      mode: 'api-bridge',
      role: 'system',
      localPort: 5173,
      remoteOrigin: upstream.origin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: [],
      env: {},
      onError: (err) => strictErrors.push(err),
    });
    cleanups.push(strictProxy.close);

    const strictRes = await fetch(`http://127.0.0.1:${strictProxy.listenPort}/api/v1/ping`);
    expect(strictRes.status).toBe(502);
    expect(strictErrors.length).toBeGreaterThan(0);
    expect(strictErrors[0]?.message).toMatch(/self-signed|unable to verify|certificate/i);

    // 2. Custom CA cert via caCertPath succeeds and strips Secure cookie on 127.0.0.1 HTTP bridge
    const caProxy = await createRemoteProxyServer({
      mode: 'api-bridge',
      role: 'system',
      localPort: 5173,
      remoteOrigin: upstream.origin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: [],
      caCertPath: certs.caCertPath,
      env: {},
    });
    cleanups.push(caProxy.close);

    const caRes = await fetch(`http://127.0.0.1:${caProxy.listenPort}/api/v1/ping`);
    expect(caRes.status).toBe(200);
    expect(await caRes.json()).toEqual({ ok: true });
    const setCookie = caRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('swhi_session=xyz');
    expect(setCookie.toLowerCase()).not.toContain('secure');

    // 3. Custom CA cert via SWHI_DEV_CA_CERT env succeeds
    const envCaProxy = await createRemoteProxyServer({
      mode: 'api-bridge',
      role: 'system',
      localPort: 5173,
      remoteOrigin: upstream.origin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: [],
      env: { SWHI_DEV_CA_CERT: certs.caCertPath },
    });
    cleanups.push(envCaProxy.close);

    const envCaRes = await fetch(`http://127.0.0.1:${envCaProxy.listenPort}/api/v1/ping`);
    expect(envCaRes.status).toBe(200);

    // 4. Explicit insecureTls: true succeeds
    const insecureProxy = await createRemoteProxyServer({
      mode: 'api-bridge',
      role: 'system',
      localPort: 5173,
      remoteOrigin: upstream.origin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: [],
      insecureTls: true,
      env: {},
    });
    cleanups.push(insecureProxy.close);

    const insecureRes = await fetch(`http://127.0.0.1:${insecureProxy.listenPort}/api/v1/ping`);
    expect(insecureRes.status).toBe(200);

    // 5. Explicit SWHI_DEV_INSECURE_TLS=1 env succeeds
    const envInsecureProxy = await createRemoteProxyServer({
      mode: 'api-bridge',
      role: 'system',
      localPort: 5173,
      remoteOrigin: upstream.origin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: [],
      env: { SWHI_DEV_INSECURE_TLS: '1' },
    });
    cleanups.push(envInsecureProxy.close);

    const envInsecureRes = await fetch(`http://127.0.0.1:${envInsecureProxy.listenPort}/api/v1/ping`);
    expect(envInsecureRes.status).toBe(200);

    // 6. Missing CA file fails fast
    await expect(
      createRemoteProxyServer({
        mode: 'api-bridge',
        role: 'system',
        localPort: 5173,
        remoteOrigin: upstream.origin,
        systemLocalOrigin: 'http://127.0.0.1:5173',
        appLocalOrigins: [],
        caCertPath: path.join(certs.dir, 'does-not-exist.pem'),
        env: {},
      })
    ).rejects.toThrow(/Failed to read CA certificate/);
  });

  it('enforces the same TLS verification policy on WebSocket upgrade requests', async () => {
    const certs = createEphemeralTestCerts();
    const server = https.createServer({ key: certs.serverKeyPem, cert: certs.serverCertPem });
    server.on('upgrade', (_req, socket) => {
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'
      );
      socket.end();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    cleanups.push(
      () =>
        new Promise((resolve) => {
          server.closeAllConnections?.();
          server.close(() => resolve());
        })
    );
    const remoteOrigin = `https://127.0.0.1:${port}`;

    /** @param {number} proxyPort */
    const sendUpgrade = (proxyPort) =>
      new Promise((resolve, reject) => {
        const req = http.request({
          host: '127.0.0.1',
          port: proxyPort,
          path: '/ws',
          headers: {
            Connection: 'Upgrade',
            Upgrade: 'websocket',
          },
        });
        req.on('upgrade', (res, socket) => {
          socket.destroy();
          resolve(res.statusCode ?? 0);
        });
        req.on('response', (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        });
        req.on('error', reject);
        req.end();
      });

    // Strict default rejects untrusted self-signed cert on upgrade
    const strictProxy = await createRemoteProxyServer({
      mode: 'passthrough',
      role: 'app',
      localPort: 5175,
      listenPort: 0,
      remoteOrigin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: ['http://127.0.0.1:5175'],
      env: {},
    });
    cleanups.push(strictProxy.close);
    expect(await sendUpgrade(strictProxy.listenPort)).toBe(502);

    // Custom CA allows HTTPS upgrade
    const caProxy = await createRemoteProxyServer({
      mode: 'passthrough',
      role: 'app',
      localPort: 5175,
      listenPort: 0,
      remoteOrigin,
      systemLocalOrigin: 'http://127.0.0.1:5173',
      appLocalOrigins: ['http://127.0.0.1:5175'],
      caCertPath: certs.caCertPath,
      env: {},
    });
    cleanups.push(caProxy.close);
    expect(await sendUpgrade(caProxy.listenPort)).toBe(101);
  });
});
