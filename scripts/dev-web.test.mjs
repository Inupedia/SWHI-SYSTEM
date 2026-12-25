import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_APPS_CATALOG_PATH,
  evaluateHealthResults,
  formatStartupBanner,
  formatUsageText,
  loadAppsCatalog,
  parseCliArgs,
  probeHealth,
  resolveAppAlias,
  resolveRemoteConfig,
  validateAppsCatalog,
} from './dev-web.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV_WEB_SCRIPT = path.join(ROOT_DIR, 'scripts', 'dev-web.mjs');

/** @type {Array<() => Promise<void>>} */
const cleanups = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) await fn();
  }
});

/**
 * Allocates an ephemeral TCP port on 127.0.0.1 and immediately closes it so probes receive
 * an instant ECONNREFUSED without waiting for a timeout.
 *
 * @returns {Promise<number>}
 */
async function getClosedPort() {
  const srv = net.createServer();
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const address = srv.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

/**
 * Starts a local HTTP health server responding 200 OK on `/health/ready`.
 *
 * @returns {Promise<{ port: number; origin: string; close: () => Promise<void> }>}
 */
async function startMockHttpHealthServer() {
  const server = http.createServer((req, res) => {
    if (req.url === '/health/ready') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const close = () =>
    new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });
  cleanups.push(close);
  return { port, origin: `http://127.0.0.1:${port}`, close };
}

/**
 * Generates an ephemeral test CA + leaf certificate for 127.0.0.1.
 */
function createEphemeralTestCerts() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swhi-dev-web-tls-'));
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
      '/CN=SWHI Test Health CA',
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
 * Starts a local HTTPS health server responding 200 OK on `/health/ready`.
 *
 * @param {{ key: string; cert: string }} credentials
 * @returns {Promise<{ port: number; origin: string; close: () => Promise<void> }>}
 */
async function startMockHttpsHealthServer(credentials) {
  const server = https.createServer(credentials, (req, res) => {
    if (req.url === '/health/ready') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const close = () =>
    new Promise((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });
  cleanups.push(close);
  return { port, origin: `https://127.0.0.1:${port}`, close };
}

/**
 * Executes `scripts/dev-web.mjs` in an isolated child process with clean SWHI_DEV_* env vars.
 *
 * @param {string[]} args
 * @param {Record<string, string | undefined>} [extraEnv]
 * @returns {Promise<{ code: number | null; stdout: string; stderr: string }>}
 */
function runDevWebCli(args, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    /** @type {Record<string, string | undefined>} */
    const env = { ...process.env };
    delete env.SWHI_DEV_REMOTE_HOST;
    delete env.SWHI_DEV_REMOTE_SCHEME;
    delete env.SWHI_DEV_CA_CERT;
    delete env.SWHI_DEV_INSECURE_TLS;
    delete env.SWHI_DEPLOY_HOST;
    delete env.NODE_EXTRA_CA_CERTS;
    for (const [key, value] of Object.entries(extraEnv)) {
      if (value === undefined) {
        delete env[key];
      } else {
        env[key] = value;
      }
    }

    const child = spawn(process.execPath, [DEV_WEB_SCRIPT, ...args], {
      cwd: ROOT_DIR,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

describe('infra/apps.catalog.json loading, validation, and alias resolution', () => {
  it('loads and validates the repository infra/apps.catalog.json with all 7 official apps', () => {
    const apps = loadAppsCatalog(DEFAULT_APPS_CATALOG_PATH);
    expect(apps).toHaveLength(7);
    expect(apps.map((a) => a.key)).toEqual([
      'system',
      'production-management',
      'files',
      'app-factory',
      'dev-diagnostics',
      'message',
      'ai',
    ]);

    const system = apps[0];
    expect(system).toEqual({
      key: 'system',
      aliases: ['system', 'web'],
      appId: null,
      pkg: '@swhi/system',
      dir: 'apps/system',
      label: 'System Shell',
      localPort: 5173,
      remotePortEnv: 'SYSTEM_HTTP_PORT',
      defaultRemotePort: 3080,
      proxyEnvVar: 'VITE_DEV_API_TARGET',
      role: 'system',
      module: 'core',
      healthPath: '/health/ready',
      defaultSelected: true,
      requiredRemote: true,
    });

    expect(apps[1]?.dir).toBe('apps/production-management');
    expect(apps[1]?.module).toBe('production');
    expect(apps[2]?.dir).toBe('apps/files');
    expect(apps[2]?.module).toBe('files');
    expect(apps[3]?.dir).toBe('apps/app-factory');
    expect(apps[3]?.module).toBe('factory');
    expect(apps[3]?.defaultSelected).toBe(false);
    expect(apps[4]?.dir).toBe('apps/dev-diagnostics');
    expect(apps[4]?.module).toBe('core');
    expect(apps[4]?.defaultSelected).toBe(false);
  });

  it('resolves all official aliases case-insensitively and returns null for unknown names', () => {
    expect(resolveAppAlias('web')).toBe('system');
    expect(resolveAppAlias('SYSTEM')).toBe('system');
    expect(resolveAppAlias('pm')).toBe('production-management');
    expect(resolveAppAlias('production')).toBe('production-management');
    expect(resolveAppAlias('production-management')).toBe('production-management');
    expect(resolveAppAlias('files-web')).toBe('files');
    expect(resolveAppAlias('files')).toBe('files');
    expect(resolveAppAlias('factory')).toBe('app-factory');
    expect(resolveAppAlias('factory-web')).toBe('app-factory');
    expect(resolveAppAlias('app-factory')).toBe('app-factory');
    expect(resolveAppAlias('diagnostics')).toBe('dev-diagnostics');
    expect(resolveAppAlias('diagnostics-web')).toBe('dev-diagnostics');
    expect(resolveAppAlias('dev-diagnostics')).toBe('dev-diagnostics');
    expect(resolveAppAlias('unknown-app')).toBeNull();
    expect(resolveAppAlias('   ')).toBeNull();
  });

  it('rejects invalid schemaVersion, empty apps, duplicate keys/aliases, and malformed fields', () => {
    const validCatalog = JSON.parse(fs.readFileSync(DEFAULT_APPS_CATALOG_PATH, 'utf8'));

    expect(() => validateAppsCatalog(null)).toThrow(/JSON object/);
    expect(() => validateAppsCatalog({ ...validCatalog, schemaVersion: 2 })).toThrow(
      /schemaVersion/
    );
    expect(() => validateAppsCatalog({ schemaVersion: 1, apps: [] })).toThrow(/non-empty array/);

    // Duplicate key
    expect(() =>
      validateAppsCatalog({
        schemaVersion: 1,
        apps: [
          validCatalog.apps[0],
          { ...validCatalog.apps[1], key: 'system', aliases: ['other'] },
        ],
      })
    ).toThrow(/duplicate app key/i);

    // Duplicate alias across apps
    expect(() =>
      validateAppsCatalog({
        schemaVersion: 1,
        apps: [
          validCatalog.apps[0],
          { ...validCatalog.apps[1], aliases: ['pm', 'web'] },
        ],
      })
    ).toThrow(/duplicate app alias/i);

    // Duplicate localPort
    expect(() =>
      validateAppsCatalog({
        schemaVersion: 1,
        apps: [
          validCatalog.apps[0],
          { ...validCatalog.apps[1], localPort: validCatalog.apps[0].localPort },
        ],
      })
    ).toThrow(/duplicate localPort/i);

    // Bad role
    expect(() =>
      validateAppsCatalog({
        schemaVersion: 1,
        apps: [{ ...validCatalog.apps[0], role: 'admin' }],
      })
    ).toThrow(/role/);

    // Bad healthPath
    expect(() =>
      validateAppsCatalog({
        schemaVersion: 1,
        apps: [{ ...validCatalog.apps[0], healthPath: 'health/ready' }],
      })
    ).toThrow(/healthPath/);

    // Missing required field
    const missingDir = { ...validCatalog.apps[0] };
    delete missingDir.dir;
    expect(() => validateAppsCatalog({ schemaVersion: 1, apps: [missingDir] })).toThrow(/dir/);

    // Missing catalog file
    expect(() => loadAppsCatalog('/nonexistent/apps.catalog.json')).toThrow(
      /Failed to read apps catalog/
    );
  });
});

describe('CLI parsing, help text, and startup banner formatting', () => {
  it('parses CLI options including --ca-cert and --insecure-tls and rejects missing option values', () => {
    const parsed = parseCliArgs([
      '--remote',
      '192.0.2.50',
      '--scheme=https',
      '--ca-cert',
      './corp-ca.pem',
      '--insecure-tls',
      '--check-only',
      '--allow-offline',
      'files-web',
      'pm',
    ]);
    expect(parsed.remoteHostOverride).toBe('192.0.2.50');
    expect(parsed.schemeOverride).toBe('https');
    expect(parsed.caCertOverride).toBe('./corp-ca.pem');
    expect(parsed.insecureTls).toBe(true);
    expect(parsed.checkOnly).toBe(true);
    expect(parsed.allowOffline).toBe(true);
    expect(Array.from(parsed.selectedKeys).sort()).toEqual(['files', 'production-management']);

    expect(() => parseCliArgs(['--ca-cert'])).toThrow(/Missing value for option: --ca-cert/);
    expect(() => parseCliArgs(['--remote', '--check-only'])).toThrow(
      /Missing value for option: --remote/
    );
    expect(() => parseCliArgs(['--bogus'])).toThrow(/Unknown option/);

    const usage = formatUsageText();
    expect(usage).toContain('--ca-cert <path>');
    expect(usage).toContain('--insecure-tls');
    expect(usage).toContain('SWHI_DEV_CA_CERT');
    expect(usage).toContain('SWHI_DEV_INSECURE_TLS=1');
  });

  it('formats startup banner with remote target, protocol, source, TLS mode, data-write warning, and HTTPS cookie notice', () => {
    const certs = createEphemeralTestCerts();
    const remoteHttpsCa = resolveRemoteConfig(
      {
        remoteHostOverride: '192.0.2.20',
        schemeOverride: 'https',
        caCertOverride: certs.caCertPath,
      },
      { env: {}, deployEnvPath: path.join(certs.dir, 'no-such-env') }
    );
    const bannerHttpsCa = formatStartupBanner(remoteHttpsCa);
    expect(bannerHttpsCa).toContain('https://192.0.2.20');
    expect(bannerHttpsCa).toContain('Protocol        : https');
    expect(bannerHttpsCa).toContain('CLI (--remote)');
    expect(bannerHttpsCa).toContain(`custom-ca (${certs.caCertPath})`);
    expect(bannerHttpsCa).toContain(
      '本地前端产生的业务写操作将直接作用于该远端后端，请确认目标为内网开发/测试服务器而非生产环境'
    );
    expect(bannerHttpsCa).toContain('Set-Cookie');
    expect(bannerHttpsCa).toContain('127.0.0.1');
    expect(bannerHttpsCa).not.toContain('SECURITY WARNING');

    const remoteInsecure = resolveRemoteConfig(
      {
        remoteHostOverride: '192.0.2.20',
        schemeOverride: 'https',
        insecureTls: true,
      },
      { env: {}, deployEnvPath: path.join(certs.dir, 'no-such-env') }
    );
    const bannerInsecure = formatStartupBanner(remoteInsecure);
    expect(bannerInsecure).toContain('insecure (--insecure-tls)');
    expect(bannerInsecure).toContain('SECURITY WARNING');

    const remoteHttp = resolveRemoteConfig(
      {
        remoteHostOverride: '192.0.2.20',
      },
      { env: {}, deployEnvPath: path.join(certs.dir, 'no-such-env') }
    );
    const bannerHttp = formatStartupBanner(remoteHttp);
    expect(bannerHttp).toContain('Protocol        : http');
    expect(bannerHttp).toContain('TLS Mode        : n/a (http)');
    expect(bannerHttp).not.toContain('Cookie Notice');
  });
});

describe('P1-1 health check evaluation and CLI exit code behavior', () => {
  it('evaluates required, selected, and unselected offline states cleanly for both --check-only and normal startup', () => {
    const sampleResults = [
      {
        app: { key: 'system', requiredRemote: true },
        remoteOrigin: 'http://127.0.0.1:3080',
        result: { ok: true, status: 200, detail: 'ok' },
      },
      {
        app: { key: 'production-management', requiredRemote: false },
        remoteOrigin: 'http://127.0.0.1:3082',
        result: { ok: true, status: 200, detail: 'ok' },
      },
      {
        app: { key: 'files', requiredRemote: false },
        remoteOrigin: 'http://127.0.0.1:3083',
        result: { ok: false, status: null, detail: 'ECONNREFUSED' },
      },
      {
        app: { key: 'app-factory', requiredRemote: false },
        remoteOrigin: 'http://127.0.0.1:3085',
        result: { ok: false, status: null, detail: 'ECONNREFUSED' },
      },
    ];

    // Selected "files" is offline -> normal startup refuses to start and hints --allow-offline
    const selectedFailStart = evaluateHealthResults(sampleResults, {
      selectedKeys: new Set(['system', 'files']),
      allowOffline: false,
      checkOnly: false,
    });
    expect(selectedFailStart.requiredFailure).toBe(false);
    expect(selectedFailStart.selectedFailure).toBe(true);
    expect(selectedFailStart.shouldAbort).toBe(true);
    expect(selectedFailStart.exitCode).toBe(1);
    expect(selectedFailStart.errors.join('\n')).toContain('files');
    expect(selectedFailStart.errors.join('\n')).toContain('--allow-offline');
    expect(selectedFailStart.warnings.join('\n')).toContain('app-factory');

    // Same failure with --allow-offline -> proceeds in degraded mode with explicit notice
    const selectedOverrideStart = evaluateHealthResults(sampleResults, {
      selectedKeys: new Set(['system', 'files']),
      allowOffline: true,
      checkOnly: false,
    });
    expect(selectedOverrideStart.shouldAbort).toBe(false);
    expect(selectedOverrideStart.exitCode).toBe(0);
    expect(selectedOverrideStart.notices.join('\n')).toContain('--allow-offline');
    expect(selectedOverrideStart.notices.join('\n')).toContain('degraded');

    // Only unselected apps offline -> warning only, exit 0
    const unselectedOnly = evaluateHealthResults(sampleResults, {
      selectedKeys: new Set(['system', 'production-management']),
      allowOffline: false,
      checkOnly: false,
    });
    expect(unselectedOnly.requiredFailure).toBe(false);
    expect(unselectedOnly.selectedFailure).toBe(false);
    expect(unselectedOnly.shouldAbort).toBe(false);
    expect(unselectedOnly.exitCode).toBe(0);
    expect(unselectedOnly.warnings).toHaveLength(2);
  });

  it('returns exit 1 when system is offline in --check-only and exit 0 with --allow-offline', async () => {
    const closedSystemPort = await getClosedPort();
    const pmSrv = await startMockHttpHealthServer();
    const filesSrv = await startMockHttpHealthServer();
    const factorySrv = await startMockHttpHealthServer();

    const env = {
      SYSTEM_HTTP_PORT: String(closedSystemPort),
      PRODUCTION_HTTP_PORT: String(pmSrv.port),
      FILES_HTTP_PORT: String(filesSrv.port),
      FACTORY_HTTP_PORT: String(factorySrv.port),
    };

    const failRun = await runDevWebCli(['--remote', '127.0.0.1', '--check-only'], env);
    expect(failRun.code).toBe(1);
    expect(failRun.stderr).toContain('system');
    expect(failRun.stderr).toContain('--allow-offline');

    const allowRun = await runDevWebCli(
      ['--remote', '127.0.0.1', '--check-only', '--allow-offline'],
      env
    );
    expect(allowRun.code).toBe(0);
    expect(allowRun.stderr).toContain('--allow-offline');
    expect(allowRun.stderr).toContain('degraded');

    // Normal startup without --check-only also refuses to start when required system is offline
    const normalFailRun = await runDevWebCli(['--remote', '127.0.0.1'], env);
    expect(normalFailRun.code).toBe(1);
    expect(normalFailRun.stderr).toContain('--allow-offline');
  });

  it('returns exit 1 when selected files app is offline in --check-only, exit 0 with --allow-offline, and exit 0 when only unselected apps are offline', async () => {
    const systemSrv = await startMockHttpHealthServer();
    const pmSrv = await startMockHttpHealthServer();
    const closedFilesPort = await getClosedPort();
    const closedFactoryPort = await getClosedPort();

    const env = {
      SYSTEM_HTTP_PORT: String(systemSrv.port),
      PRODUCTION_HTTP_PORT: String(pmSrv.port),
      FILES_HTTP_PORT: String(closedFilesPort),
      FACTORY_HTTP_PORT: String(closedFactoryPort),
    };

    // Select "files" (which is offline) -> exit 1
    const filesFail = await runDevWebCli(
      ['--remote', '127.0.0.1', '--check-only', 'files'],
      env
    );
    expect(filesFail.code).toBe(1);
    expect(filesFail.stderr).toContain('Selected app "files"');
    expect(filesFail.stderr).toContain('--allow-offline');

    // Same selection with --allow-offline -> exit 0 + degraded notice
    const filesAllow = await runDevWebCli(
      ['--remote', '127.0.0.1', '--check-only', '--allow-offline', 'files'],
      env
    );
    expect(filesAllow.code).toBe(0);
    expect(filesAllow.stderr).toContain('--allow-offline');

    // Select only "pm" (online) while "files" and "app-factory" are unselected and offline -> exit 0 + warnings
    const unselectedWarn = await runDevWebCli(
      ['--remote', '127.0.0.1', '--check-only', 'pm'],
      env
    );
    expect(unselectedWarn.code).toBe(0);
    expect(unselectedWarn.stderr).toContain('WARNING: Unselected app "files"');
    expect(unselectedWarn.stderr).toContain('WARNING: Unselected app "app-factory"');

    // Normal startup with selected "files" offline also refuses to start
    const normalFilesFail = await runDevWebCli(['--remote', '127.0.0.1', 'files'], env);
    expect(normalFilesFail.code).toBe(1);
    expect(normalFilesFail.stderr).toContain('files');
    expect(normalFilesFail.stderr).toContain('--allow-offline');
  });
});

describe('P1-2 HTTPS/TLS strict verification for probeHealth and CLI', () => {
  it('rejects untrusted self-signed HTTPS cert by default in probeHealth and accepts custom CA or explicit insecure opt-in', async () => {
    const certs = createEphemeralTestCerts();
    const httpsSrv = await startMockHttpsHealthServer({
      key: certs.serverKeyPem,
      cert: certs.serverCertPem,
    });
    const healthUrl = `${httpsSrv.origin}/health/ready`;

    // Default strict TLS fails
    const strictRes = await probeHealth(healthUrl, { env: {} });
    expect(strictRes.ok).toBe(false);
    expect(strictRes.status).toBeNull();
    expect(strictRes.detail).toMatch(/self-signed|unable to verify|certificate/i);

    // Custom CA via caCertPath passes
    const caRes = await probeHealth(healthUrl, { caCertPath: certs.caCertPath, env: {} });
    expect(caRes.ok).toBe(true);
    expect(caRes.status).toBe(200);

    // Custom CA via SWHI_DEV_CA_CERT passes
    const envCaRes = await probeHealth(healthUrl, {
      env: { SWHI_DEV_CA_CERT: certs.caCertPath },
    });
    expect(envCaRes.ok).toBe(true);
    expect(envCaRes.status).toBe(200);

    // Explicit insecureTls passes
    const insecureRes = await probeHealth(healthUrl, { insecureTls: true, env: {} });
    expect(insecureRes.ok).toBe(true);
    expect(insecureRes.status).toBe(200);

    // Explicit SWHI_DEV_INSECURE_TLS=1 passes
    const envInsecureRes = await probeHealth(healthUrl, {
      env: { SWHI_DEV_INSECURE_TLS: '1' },
    });
    expect(envInsecureRes.ok).toBe(true);
    expect(envInsecureRes.status).toBe(200);
  });

  it('enforces strict TLS in CLI --check-only and supports --ca-cert, SWHI_DEV_CA_CERT, --insecure-tls, and SWHI_DEV_INSECURE_TLS=1', async () => {
    const certs = createEphemeralTestCerts();
    const creds = { key: certs.serverKeyPem, cert: certs.serverCertPem };
    const systemSrv = await startMockHttpsHealthServer(creds);
    const pmSrv = await startMockHttpsHealthServer(creds);
    const filesSrv = await startMockHttpsHealthServer(creds);
    const factorySrv = await startMockHttpsHealthServer(creds);

    const baseEnv = {
      SYSTEM_HTTP_PORT: String(systemSrv.port),
      PRODUCTION_HTTP_PORT: String(pmSrv.port),
      FILES_HTTP_PORT: String(filesSrv.port),
      FACTORY_HTTP_PORT: String(factorySrv.port),
    };

    // 1. Default strict TLS rejects self-signed HTTPS server
    const defaultRun = await runDevWebCli(
      ['--remote', '127.0.0.1', '--scheme', 'https', '--check-only'],
      baseEnv
    );
    expect(defaultRun.code).toBe(1);
    expect(defaultRun.stdout).toContain('TLS Mode        : strict (default)');
    expect(defaultRun.stdout).toContain(
      '本地前端产生的业务写操作将直接作用于该远端后端，请确认目标为内网开发/测试服务器而非生产环境'
    );
    expect(defaultRun.stdout).toContain('Set-Cookie');

    // 2. CLI --ca-cert passes
    const cliCaRun = await runDevWebCli(
      [
        '--remote',
        '127.0.0.1',
        '--scheme',
        'https',
        '--ca-cert',
        certs.caCertPath,
        '--check-only',
      ],
      baseEnv
    );
    expect(cliCaRun.code).toBe(0);
    expect(cliCaRun.stdout).toContain(`TLS Mode        : custom-ca (${certs.caCertPath})`);
    expect(cliCaRun.stdout).not.toContain('SECURITY WARNING');

    // 3. Env SWHI_DEV_CA_CERT passes
    const envCaRun = await runDevWebCli(
      ['--remote', '127.0.0.1', '--scheme', 'https', '--check-only'],
      { ...baseEnv, SWHI_DEV_CA_CERT: certs.caCertPath }
    );
    expect(envCaRun.code).toBe(0);
    expect(envCaRun.stdout).toContain(`TLS Mode        : custom-ca (${certs.caCertPath})`);

    // 4. CLI --insecure-tls passes with prominent security warning
    const cliInsecureRun = await runDevWebCli(
      ['--remote', '127.0.0.1', '--scheme', 'https', '--insecure-tls', '--check-only'],
      baseEnv
    );
    expect(cliInsecureRun.code).toBe(0);
    expect(cliInsecureRun.stdout).toContain('TLS Mode        : insecure (--insecure-tls)');
    expect(cliInsecureRun.stdout).toContain('SECURITY WARNING');

    // 5. Env SWHI_DEV_INSECURE_TLS=1 passes with prominent security warning
    const envInsecureRun = await runDevWebCli(
      ['--remote', '127.0.0.1', '--scheme', 'https', '--check-only'],
      { ...baseEnv, SWHI_DEV_INSECURE_TLS: '1' }
    );
    expect(envInsecureRun.code).toBe(0);
    expect(envInsecureRun.stdout).toContain('TLS Mode        : insecure (SWHI_DEV_INSECURE_TLS=1)');
    expect(envInsecureRun.stdout).toContain('SECURITY WARNING');

    // 6. Native NODE_EXTRA_CA_CERTS is preserved automatically in strict default mode
    const extraCaRun = await runDevWebCli(
      ['--remote', '127.0.0.1', '--scheme', 'https', '--check-only'],
      { ...baseEnv, NODE_EXTRA_CA_CERTS: certs.caCertPath }
    );
    expect(extraCaRun.code).toBe(0);
    expect(extraCaRun.stdout).toContain('NODE_EXTRA_CA_CERTS');
    expect(extraCaRun.stdout).not.toContain('SECURITY WARNING');

    // 7. Nonexistent --ca-cert fails immediately with clear error
    const missingCaRun = await runDevWebCli(
      [
        '--remote',
        '127.0.0.1',
        '--scheme',
        'https',
        '--ca-cert',
        path.join(certs.dir, 'nonexistent-ca.pem'),
        '--check-only',
      ],
      baseEnv
    );
    expect(missingCaRun.code).toBe(1);
    expect(missingCaRun.stderr).toContain('Failed to read CA certificate');
  });
});
