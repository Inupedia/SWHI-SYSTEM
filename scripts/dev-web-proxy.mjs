import http from 'node:http';
import https from 'node:https';

/**
 * Pure helper & HTTP bridge library for local frontend development against a remote
 * SWHI local server (zero local Docker, zero remote config/DB mutation).
 */

export const LOCAL_DEV_HOST = '127.0.0.1';

/**
 * Parses a flat dotenv file into a key/value map without executing shell syntax.
 * Matches `read_env_file_var` semantics in `scripts/deploy/lib/env.sh`.
 *
 * @param {string} content
 * @returns {Record<string, string>}
 */
export function parseEnvFile(content) {
  /** @type {Record<string, string>} */
  const result = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = rawLine.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = rawLine.slice(0, eqIndex).trim();
    if (!key || key.startsWith('#')) continue;
    let val = rawLine.slice(eqIndex + 1).trim();
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

/**
 * Builds the accepted local origins for a local dev port (`127.0.0.1` and `localhost`).
 *
 * @param {number} port
 * @returns {string[]}
 */
export function buildLocalOriginAliases(port) {
  return [`http://${LOCAL_DEV_HOST}:${port}`, `http://localhost:${port}`];
}

/**
 * Rewrites the browser `Origin` header from a trusted local dev origin to the remote server
 * origin. Any third-party origin is passed through untouched so backend origin checks stay
 * fail-closed.
 *
 * @param {string | undefined} origin
 * @param {readonly string[]} localOrigins
 * @param {string} remoteOrigin
 * @returns {string | undefined}
 */
export function rewriteOriginHeader(origin, localOrigins, remoteOrigin) {
  if (!origin) return origin;
  return localOrigins.includes(origin) ? remoteOrigin : origin;
}

/**
 * Rewrites the browser `Referer` header when its origin matches one of the local dev origins.
 *
 * @param {string | undefined} referer
 * @param {readonly string[]} localOrigins
 * @param {string} remoteOrigin
 * @returns {string | undefined}
 */
export function rewriteRefererHeader(referer, localOrigins, remoteOrigin) {
  if (!referer) return referer;
  try {
    const parsed = new URL(referer);
    if (!localOrigins.includes(parsed.origin)) return referer;
    const remote = new URL(remoteOrigin);
    parsed.protocol = remote.protocol;
    parsed.hostname = remote.hostname;
    parsed.port = remote.port;
    return parsed.toString();
  } catch {
    return referer;
  }
}

/**
 * Rewrites `Content-Security-Policy` headers in passthrough mode so local `127.0.0.1:5173`
 * can embed local/proxied sub-apps (`127.0.0.1:5175..5177`) without modifying remote Nginx.
 *
 * @param {string | undefined} csp
 * @param {{ role: 'system' | 'app'; systemLocalOrigin: string; appLocalOrigins: readonly string[] }} options
 * @returns {string | undefined}
 */
export function rewriteCspHeader(csp, options) {
  if (!csp) return csp;
  const directives = csp
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);

  let foundTarget = false;
  const rewritten = directives.map((directive) => {
    const tokens = directive.split(/\s+/);
    const name = (tokens[0] ?? '').toLowerCase();

    if (options.role === 'system' && name === 'frame-src') {
      foundTarget = true;
      const values = new Set(tokens.slice(1));
      for (const origin of options.appLocalOrigins) {
        values.add(origin);
      }
      return `frame-src ${Array.from(values).join(' ')}`;
    }

    if (options.role === 'app' && name === 'frame-ancestors') {
      foundTarget = true;
      return `frame-ancestors ${options.systemLocalOrigin}`;
    }

    return directive;
  });

  if (options.role === 'system' && !foundTarget && options.appLocalOrigins.length > 0) {
    rewritten.push(`frame-src 'self' ${options.appLocalOrigins.join(' ')}`);
  }

  return rewritten.join('; ');
}

/**
 * Strips the `; Secure` flag from `Set-Cookie` headers only when bridging onto local `http://`
 * so Safari/WebKit also persists cookies on `http://127.0.0.1:517x`.
 *
 * @param {string | string[] | undefined} setCookie
 * @param {{ stripSecure?: boolean }} [options]
 * @returns {string | string[] | undefined}
 */
export function rewriteSetCookieHeaders(setCookie, options = {}) {
  if (!setCookie || !options.stripSecure) return setCookie;
  const strip = (cookie) =>
    cookie
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.toLowerCase() !== 'secure')
      .join('; ');
  return Array.isArray(setCookie) ? setCookie.map(strip) : strip(setCookie);
}

/**
 * Rewrites upstream redirect `Location` headers that point to the remote origin back to
 * the local dev origin.
 *
 * @param {string | undefined} location
 * @param {string} remoteOrigin
 * @param {string} localOrigin
 * @returns {string | undefined}
 */
export function rewriteLocationHeader(location, remoteOrigin, localOrigin) {
  if (!location) return location;
  try {
    const parsed = new URL(location);
    if (parsed.origin !== remoteOrigin) return location;
    const local = new URL(localOrigin);
    parsed.protocol = local.protocol;
    parsed.hostname = local.hostname;
    parsed.port = local.port;
    return parsed.toString();
  } catch {
    return location;
  }
}

/**
 * Rewrites `GET /api/v1/me/apps` response JSON so locally-developed / locally-proxied
 * official apps point at their local `127.0.0.1:517x` origins while keeping remote DB data
 * and backend `audienceOrigin` launch-ticket verification completely untouched.
 *
 * @param {string} jsonText
 * @param {Record<string, string>} appOriginMap Maps canonical appId -> local origin (e.g. `http://127.0.0.1:5177`)
 * @returns {{ rewritten: boolean; body: string }}
 */
export function rewriteAppsCatalogPayload(jsonText, appOriginMap) {
  let payload;
  try {
    payload = JSON.parse(jsonText);
  } catch {
    return { rewritten: false, body: jsonText };
  }

  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.apps)) {
    return { rewritten: false, body: jsonText };
  }

  let rewritten = false;
  const nextApps = payload.apps.map((item) => {
    if (!item || typeof item !== 'object' || !item.manifest || typeof item.manifest !== 'object') {
      return item;
    }
    const manifest = item.manifest;
    const targetOrigin = typeof manifest.id === 'string' ? appOriginMap[manifest.id] : undefined;
    if (!targetOrigin || typeof manifest.entry !== 'string') {
      return item;
    }

    let oldEntryOrigin;
    let nextEntry;
    try {
      const entryUrl = new URL(manifest.entry);
      oldEntryOrigin = entryUrl.origin;
      const targetUrl = new URL(targetOrigin);
      entryUrl.protocol = targetUrl.protocol;
      entryUrl.hostname = targetUrl.hostname;
      entryUrl.port = targetUrl.port;
      nextEntry = entryUrl.toString();
    } catch {
      return item;
    }

    const existingAllowed = Array.isArray(manifest.allowedOrigins) ? manifest.allowedOrigins : [];
    const nextAllowedSet = new Set();
    for (const origin of existingAllowed) {
      if (origin === oldEntryOrigin) {
        nextAllowedSet.add(targetOrigin);
      } else if (typeof origin === 'string') {
        nextAllowedSet.add(origin);
      }
    }
    nextAllowedSet.add(targetOrigin);

    rewritten = true;
    return {
      ...item,
      manifest: {
        ...manifest,
        entry: nextEntry,
        allowedOrigins: Array.from(nextAllowedSet),
      },
    };
  });

  if (!rewritten) {
    return { rewritten: false, body: jsonText };
  }

  return {
    rewritten: true,
    body: JSON.stringify({ ...payload, apps: nextApps }),
  };
}

/**
 * Checks whether a request targets the granted-app catalog endpoint that requires manifest
 * origin remapping for local iframe embedding.
 *
 * @param {string | undefined} method
 * @param {string | undefined} rawUrl
 * @returns {boolean}
 */
export function isMeAppsCatalogRequest(method, rawUrl) {
  if ((method ?? 'GET').toUpperCase() !== 'GET' || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl, 'http://127.0.0.1');
    return parsed.pathname === '/api/v1/me/apps';
  } catch {
    return false;
  }
}

/**
 * Creates a pure-Node HTTP proxy server bound exclusively to `127.0.0.1`.
 *
 * - `mode: 'api-bridge'`: listens on an ephemeral port (`listenPort: 0`) behind Vite's
 *   `/api` and `/health` proxy, rewriting Origin/Referer headers and `/api/v1/me/apps`.
 * - `mode: 'passthrough'`: listens on the app's canonical local port (`5173`/`5175`/`5176`/`5177`),
 *   serving remote static assets + API + SSE directly while adjusting CSP headers for local
 *   iframe composition.
 *
 * @param {{
 *   mode: 'api-bridge' | 'passthrough';
 *   role: 'system' | 'app';
 *   localPort: number;
 *   listenPort?: number;
 *   remoteOrigin: string;
 *   systemLocalOrigin: string;
 *   appLocalOrigins: readonly string[];
 *   appOriginMap?: Record<string, string>;
 *   onError?: (err: Error) => void;
 * }} options
 * @returns {Promise<{ server: http.Server; listenPort: number; close: () => Promise<void> }>}
 */
export async function createRemoteProxyServer(options) {
  const remoteUrl = new URL(options.remoteOrigin);
  const isRemoteHttps = remoteUrl.protocol === 'https:';
  const transport = isRemoteHttps ? https : http;
  const localOrigin = `http://${LOCAL_DEV_HOST}:${options.localPort}`;
  const localOrigins = buildLocalOriginAliases(options.localPort);
  const appOriginMap = options.appOriginMap ?? {};

  const server = http.createServer((req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);

    const reqUrl = req.url || '/';

    // Guard against accidentally opening http://localhost:5173 in passthrough mode,
    // which would make 127.0.0.1:5175..5177 iframes cross-site and break SameSite=Lax cookies.
    if (
      options.mode === 'passthrough' &&
      options.role === 'system' &&
      (req.method ?? 'GET').toUpperCase() === 'GET' &&
      typeof req.headers.host === 'string' &&
      req.headers.host.toLowerCase().startsWith('localhost:')
    ) {
      const parsedPath = new URL(reqUrl, localOrigin).pathname;
      if (!parsedPath.startsWith('/api/') && !parsedPath.startsWith('/health')) {
        res.writeHead(302, { Location: `${localOrigin}${reqUrl}` });
        res.end();
        return;
      }
    }

    const shouldRewriteCatalog =
      options.role === 'system' &&
      Object.keys(appOriginMap).length > 0 &&
      isMeAppsCatalogRequest(req.method, reqUrl);

    /** @type {Record<string, string | string[] | undefined>} */
    const outboundHeaders = { ...req.headers };
    outboundHeaders.host = remoteUrl.host;

    if (typeof outboundHeaders.origin === 'string') {
      outboundHeaders.origin = rewriteOriginHeader(
        outboundHeaders.origin,
        localOrigins,
        remoteUrl.origin
      );
    }
    if (typeof outboundHeaders.referer === 'string') {
      outboundHeaders.referer = rewriteRefererHeader(
        outboundHeaders.referer,
        localOrigins,
        remoteUrl.origin
      );
    }

    if (shouldRewriteCatalog) {
      // Force uncompressed fresh JSON so we can deterministically remap manifest origins.
      outboundHeaders['accept-encoding'] = 'identity';
      delete outboundHeaders['if-none-match'];
      delete outboundHeaders['if-modified-since'];
    }

    const upstreamReq = transport.request(
      {
        protocol: remoteUrl.protocol,
        hostname: remoteUrl.hostname,
        port: remoteUrl.port || (isRemoteHttps ? 443 : 80),
        method: req.method,
        path: reqUrl,
        headers: outboundHeaders,
        rejectUnauthorized: false,
      },
      (upstreamRes) => {
        const statusCode = upstreamRes.statusCode ?? 502;
        /** @type {Record<string, string | string[] | undefined>} */
        const responseHeaders = { ...upstreamRes.headers };

        if (responseHeaders['set-cookie']) {
          responseHeaders['set-cookie'] = rewriteSetCookieHeaders(responseHeaders['set-cookie'], {
            stripSecure: isRemoteHttps,
          });
        }

        if (typeof responseHeaders.location === 'string') {
          responseHeaders.location = rewriteLocationHeader(
            responseHeaders.location,
            remoteUrl.origin,
            localOrigin
          );
        }

        if (options.mode === 'passthrough') {
          if (typeof responseHeaders['content-security-policy'] === 'string') {
            responseHeaders['content-security-policy'] = rewriteCspHeader(
              responseHeaders['content-security-policy'],
              {
                role: options.role,
                systemLocalOrigin: options.systemLocalOrigin,
                appLocalOrigins: options.appLocalOrigins,
              }
            );
          }
          if (options.role === 'app') {
            delete responseHeaders['x-frame-options'];
          }
        }

        const contentType = String(responseHeaders['content-type'] ?? '').toLowerCase();
        const canRewriteJson =
          shouldRewriteCatalog && statusCode === 200 && contentType.includes('application/json');

        if (canRewriteJson) {
          /** @type {Buffer[]} */
          const chunks = [];
          upstreamRes.on('data', (chunk) => {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          });
          upstreamRes.on('end', () => {
            const rawText = Buffer.concat(chunks).toString('utf8');
            const { body } = rewriteAppsCatalogPayload(rawText, appOriginMap);
            const bodyBuf = Buffer.from(body, 'utf8');
            delete responseHeaders['content-encoding'];
            delete responseHeaders['transfer-encoding'];
            delete responseHeaders.etag;
            responseHeaders['content-length'] = String(bodyBuf.byteLength);
            if (!res.headersSent) {
              res.writeHead(statusCode, responseHeaders);
            }
            res.end(bodyBuf);
          });
          upstreamRes.on('error', (err) => {
            options.onError?.(err);
            if (!res.headersSent) {
              res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ error: { code: 'PROXY_UPSTREAM_ERROR', message: err.message } }));
            } else {
              res.end();
            }
          });
          return;
        }

        if (contentType.includes('text/event-stream')) {
          req.socket?.setNoDelay(true);
          res.socket?.setNoDelay(true);
          responseHeaders['cache-control'] = responseHeaders['cache-control'] || 'no-cache';
          responseHeaders['x-accel-buffering'] = 'no';
        }

        res.writeHead(statusCode, responseHeaders);
        if (contentType.includes('text/event-stream')) {
          res.flushHeaders();
        }
        upstreamRes.pipe(res);
      }
    );

    upstreamReq.setTimeout(0);
    upstreamReq.on('error', (err) => {
      options.onError?.(err);
      if (res.writableEnded) return;
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            error: {
              code: 'PROXY_UNREACHABLE',
              message: `Remote local server (${options.remoteOrigin}) is unreachable: ${err.message}`,
            },
          })
        );
      } else {
        res.end();
      }
    });

    res.on('close', () => {
      if (!res.writableEnded) {
        upstreamReq.destroy();
      }
    });

    req.pipe(upstreamReq);
  });

  const listenPort = options.listenPort ?? (options.mode === 'api-bridge' ? 0 : options.localPort);

  await new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(listenPort, LOCAL_DEV_HOST);
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : listenPort;

  const close = () =>
    new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });

  return { server, listenPort: actualPort, close };
}
