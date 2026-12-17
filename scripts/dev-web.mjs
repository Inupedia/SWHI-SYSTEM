#!/usr/bin/env node
/**
 * Local frontend development launcher backed by the remote LAN local server.
 *
 * - Zero local Docker, zero local PostgreSQL, zero remote config/DB changes.
 * - Official app topology is loaded from `infra/apps.catalog.json`.
 * - Selected frontend apps run locally via Vite HMR on 127.0.0.1:517x.
 * - Unselected frontend apps are served seamlessly via a local passthrough proxy
 *   from the remote local server so iframe embedding, SDK handshake, Launch Ticket
 *   SSO, SameSite=Lax cookies, CSRF, SSE, and uploads all work out of the box.
 * - Backend edits are pushed via existing `pnpm deploy:local:api` (or module deploy)
 *   without restarting local Vite servers.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildHttpsRequestTlsOptions,
  createRemoteProxyServer,
  LOCAL_DEV_HOST,
  parseEnvFile,
  resolveTlsConfig,
} from './dev-web-proxy.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Windows cannot spawn pnpm.cmd directly. Reuse the CLI running this script without a shell.
const pnpmCli = process.platform === 'win32' && /[/\\]pnpm\.[cm]?js$/i.test(process.env.npm_execpath ?? '')
  ? process.env.npm_execpath : undefined;
const pnpmBinary = pnpmCli ? process.execPath : 'pnpm';
const pnpmArgs = pnpmCli ? [pnpmCli] : [];

export const DEFAULT_APPS_CATALOG_PATH = path.join(ROOT_DIR, 'infra', 'apps.catalog.json');

const WORKSPACE_DIST_SENTINELS = [
  'packages/system-contracts/dist/index.js',
  'packages/system-core/dist/index.js',
  'packages/system-sdk/dist/index.js',
  'packages/system-runtime/dist/index.js',
  'packages/system-theme/dist/index.js',
  'packages/system-theme-adapters/dist/index.js',
  'packages/api-client/dist/index.js',
  'packages/app-factory-contracts/dist/index.js',
];

/**
 * @typedef {{
 *   key: string;
 *   aliases: string[];
 *   appId: string | null;
 *   pkg: string;
 *   dir: string;
 *   label: string;
 *   localPort: number;
 *   remotePortEnv: string;
 *   defaultRemotePort: number;
 *   proxyEnvVar: string;
 *   role: 'system' | 'app';
 *   module: string;
 *   healthPath: string;
 *   defaultSelected: boolean;
 *   requiredRemote: boolean;
 * }} AppCatalogEntry
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {string}
 */
function assertNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid apps catalog: "${fieldName}" must be a non-empty string.`);
  }
  return value;
}

/**
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {number}
 */
function assertPort(value, fieldName) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`Invalid apps catalog: "${fieldName}" must be an integer between 1 and 65535.`);
  }
  return value;
}

/**
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {boolean}
 */
function assertBoolean(value, fieldName) {
  if (typeof value !== 'boolean') {
    throw new Error(`Invalid apps catalog: "${fieldName}" must be a boolean.`);
  }
  return value;
}

/**
 * Strictly validates an `infra/apps.catalog.json` document.
 *
 * @param {unknown} rawCatalog
 * @returns {{ schemaVersion: 1; apps: AppCatalogEntry[] }}
 */
export function validateAppsCatalog(rawCatalog) {
  if (!isPlainObject(rawCatalog)) {
    throw new Error('Invalid apps catalog: root value must be a JSON object.');
  }
  if (rawCatalog.schemaVersion !== 1) {
    throw new Error(
      `Invalid apps catalog: expected "schemaVersion" === 1, received ${JSON.stringify(rawCatalog.schemaVersion)}.`
    );
  }
  if (!Array.isArray(rawCatalog.apps) || rawCatalog.apps.length === 0) {
    throw new Error('Invalid apps catalog: "apps" must be a non-empty array.');
  }

  /** @type {Set<string>} */
  const seenKeys = new Set();
  /** @type {Set<string>} */
  const seenAliases = new Set();
  /** @type {Set<number>} */
  const seenLocalPorts = new Set();
  /** @type {AppCatalogEntry[]} */
  const validatedApps = [];

  for (let i = 0; i < rawCatalog.apps.length; i += 1) {
    const entry = rawCatalog.apps[i];
    const prefix = `apps[${i}]`;
    if (!isPlainObject(entry)) {
      throw new Error(`Invalid apps catalog: "${prefix}" must be an object.`);
    }

    const key = assertNonEmptyString(entry.key, `${prefix}.key`);
    const normalizedKey = key.trim().toLowerCase();
    if (seenKeys.has(normalizedKey)) {
      throw new Error(`Invalid apps catalog: duplicate app key "${key}".`);
    }
    seenKeys.add(normalizedKey);

    if (!Array.isArray(entry.aliases) || entry.aliases.length === 0) {
      throw new Error(`Invalid apps catalog: "${prefix}.aliases" must be a non-empty array of strings.`);
    }
    /** @type {string[]} */
    const aliases = [];
    for (let j = 0; j < entry.aliases.length; j += 1) {
      const alias = assertNonEmptyString(entry.aliases[j], `${prefix}.aliases[${j}]`);
      const normalizedAlias = alias.trim().toLowerCase();
      if (seenAliases.has(normalizedAlias)) {
        throw new Error(`Invalid apps catalog: duplicate app alias "${alias}".`);
      }
      seenAliases.add(normalizedAlias);
      aliases.push(alias);
    }

    if (entry.appId !== null && (typeof entry.appId !== 'string' || entry.appId.trim().length === 0)) {
      throw new Error(`Invalid apps catalog: "${prefix}.appId" must be null or a non-empty string.`);
    }

    const pkg = assertNonEmptyString(entry.pkg, `${prefix}.pkg`);
    const dir = assertNonEmptyString(entry.dir, `${prefix}.dir`);
    const label = assertNonEmptyString(entry.label, `${prefix}.label`);
    const localPort = assertPort(entry.localPort, `${prefix}.localPort`);
    if (seenLocalPorts.has(localPort)) {
      throw new Error(`Invalid apps catalog: duplicate localPort ${localPort}.`);
    }
    seenLocalPorts.add(localPort);

    const remotePortEnv = assertNonEmptyString(entry.remotePortEnv, `${prefix}.remotePortEnv`);
    const defaultRemotePort = assertPort(entry.defaultRemotePort, `${prefix}.defaultRemotePort`);
    const proxyEnvVar = assertNonEmptyString(entry.proxyEnvVar, `${prefix}.proxyEnvVar`);

    if (entry.role !== 'system' && entry.role !== 'app') {
      throw new Error(
        `Invalid apps catalog: "${prefix}.role" must be "system" or "app", received ${JSON.stringify(entry.role)}.`
      );
    }
    const role = entry.role;
    const moduleName = assertNonEmptyString(entry.module, `${prefix}.module`);
    const healthPath = assertNonEmptyString(entry.healthPath, `${prefix}.healthPath`);
    if (!healthPath.startsWith('/')) {
      throw new Error(`Invalid apps catalog: "${prefix}.healthPath" must start with "/".`);
    }
    const defaultSelected = assertBoolean(entry.defaultSelected, `${prefix}.defaultSelected`);
    const requiredRemote = assertBoolean(entry.requiredRemote, `${prefix}.requiredRemote`);

    validatedApps.push({
      key,
      aliases,
      appId: entry.appId,
      pkg,
      dir,
      label,
      localPort,
      remotePortEnv,
      defaultRemotePort,
      proxyEnvVar,
      role,
      module: moduleName,
      healthPath,
      defaultSelected,
      requiredRemote,
    });
  }

  return { schemaVersion: 1, apps: validatedApps };
}

/**
 * Loads and validates official app definitions from `infra/apps.catalog.json`.
 *
 * @param {string} [catalogPath]
 * @returns {AppCatalogEntry[]}
 */
export function loadAppsCatalog(catalogPath = DEFAULT_APPS_CATALOG_PATH) {
  let rawText;
  try {
    rawText = fs.readFileSync(catalogPath, 'utf8');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to read apps catalog "${catalogPath}": ${message}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse apps catalog "${catalogPath}" as JSON: ${message}`);
  }

  return validateAppsCatalog(parsed).apps;
}

const APP_CATALOG = loadAppsCatalog();

/**
 * @param {readonly AppCatalogEntry[]} [catalog]
 */
export function formatUsageText(catalog = APP_CATALOG) {
  const appLines = catalog.map((app) => {
    const aliasText = app.aliases.join(' | ');
    return `  ${aliasText.padEnd(42)} ${app.label.padEnd(22)} (http://${LOCAL_DEV_HOST}:${app.localPort})`;
  });
  const defaultSelected = catalog.filter((a) => a.defaultSelected).map((a) => a.key).join(' + ');
  const defaultPassthrough = catalog.filter((a) => !a.defaultSelected).map((a) => a.key).join(' + ');

  return `Usage: pnpm dev:web [options] [apps...]

Apps (select which frontends run locally with Vite HMR; unselected apps pass through from local server):
${appLines.join('\n')}
  ${'all'.padEnd(42)} All ${catalog.length} official frontends in Vite HMR

Default (no app args): ${defaultSelected} in Vite HMR${defaultPassthrough ? `, ${defaultPassthrough} in passthrough proxy` : ''}.

Options:
  --remote <host-or-ip>          Override remote local server host (default: resolved from .env.deploy.local)
  --scheme <http|https>          Override remote scheme (default: http)
  --ca-cert <path>               PEM CA certificate path for trusting internal HTTPS servers (overrides SWHI_DEV_CA_CERT)
  --insecure-tls                 Disable HTTPS TLS certificate verification (INSECURE; overrides default strict TLS)
  --build-deps                   Rebuild workspace shared packages (packages/*) before starting
  --check-only                   Probe remote local server health and exit (non-zero if required or selected app is offline)
  --allow-offline                Allow --check-only or startup to proceed even if required/selected remote backends are offline
  -h, --help                     Show this help

Environment Variables:
  SWHI_DEV_REMOTE_HOST           Override remote local server host
  SWHI_DEV_REMOTE_SCHEME         Override remote scheme (http | https)
  SWHI_DEV_CA_CERT               PEM CA certificate path for internal HTTPS servers (lower priority than --ca-cert)
  SWHI_DEV_INSECURE_TLS=1        Explicitly disable HTTPS TLS verification (equivalent to --insecure-tls)
  NODE_EXTRA_CA_CERTS            Node.js native extra CA bundle (preserved automatically)

Examples:
  pnpm dev:web                   Daily frontends locally against local server
  pnpm dev:web:pm                Only Production Management in Vite HMR; System/Files pass through
  pnpm dev:web:system            Only System Shell in Vite HMR; business apps pass through
  pnpm dev:web -- pm files       Run both PM and Files in Vite HMR; System passes through
  pnpm dev:web -- --scheme https --ca-cert ./internal-ca.pem --check-only`;
}

function printUsage(catalog = APP_CATALOG) {
  console.log(formatUsageText(catalog));
}

/**
 * Resolves a CLI app alias (or canonical key) to its canonical app key.
 *
 * @param {string} raw
 * @param {readonly AppCatalogEntry[]} [catalog]
 * @returns {string | null}
 */
export function resolveAppAlias(raw, catalog = APP_CATALOG) {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return null;
  for (const app of catalog) {
    if (app.key.toLowerCase() === normalized) return app.key;
    if (app.aliases.some((alias) => alias.toLowerCase() === normalized)) return app.key;
  }
  return null;
}

/**
 * Parses CLI arguments for `scripts/dev-web.mjs`.
 *
 * @param {string[]} argv
 * @param {readonly AppCatalogEntry[]} [catalog]
 */
export function parseCliArgs(argv, catalog = APP_CATALOG) {
  /** @type {Set<string>} */
  const requested = new Set();
  let explicitApps = false;
  let remoteHostOverride = '';
  let schemeOverride = '';
  let caCertOverride = '';
  let insecureTls = false;
  let buildDeps = false;
  let checkOnly = false;
  let allowOffline = false;
  let showHelp = false;

  /**
   * @param {string} flag
   * @param {number} index
   * @returns {string}
   */
  const requireNextValue = (flag, index) => {
    const val = argv[index + 1];
    if (!val || val.startsWith('-')) {
      throw new Error(`Missing value for option: ${flag}`);
    }
    return val;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg || arg === '--') continue;
    if (arg === '-h' || arg === '--help') {
      showHelp = true;
    } else if (arg === '--remote') {
      remoteHostOverride = requireNextValue(arg, i);
      i += 1;
    } else if (arg.startsWith('--remote=')) {
      remoteHostOverride = arg.slice('--remote='.length);
      if (!remoteHostOverride.trim()) throw new Error('Missing value for option: --remote');
    } else if (arg === '--scheme') {
      schemeOverride = requireNextValue(arg, i);
      i += 1;
    } else if (arg.startsWith('--scheme=')) {
      schemeOverride = arg.slice('--scheme='.length);
      if (!schemeOverride.trim()) throw new Error('Missing value for option: --scheme');
    } else if (arg === '--ca-cert') {
      caCertOverride = requireNextValue(arg, i);
      i += 1;
    } else if (arg.startsWith('--ca-cert=')) {
      caCertOverride = arg.slice('--ca-cert='.length);
      if (!caCertOverride.trim()) throw new Error('Missing value for option: --ca-cert');
    } else if (arg === '--insecure-tls') {
      insecureTls = true;
    } else if (arg === '--build-deps') {
      buildDeps = true;
    } else if (arg === '--check-only') {
      checkOnly = true;
    } else if (arg === '--allow-offline') {
      allowOffline = true;
    } else if (arg === 'all' || arg === '--all') {
      explicitApps = true;
      for (const app of catalog) requested.add(app.key);
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      const resolved = resolveAppAlias(arg, catalog);
      if (!resolved) {
        const expected = [...catalog.map((a) => a.key), 'all'].join(', ');
        throw new Error(`Unknown app "${arg}". Expected one of: ${expected}`);
      }
      explicitApps = true;
      requested.add(resolved);
    }
  }

  if (!explicitApps) {
    for (const app of catalog) {
      if (app.defaultSelected) requested.add(app.key);
    }
  }

  return {
    selectedKeys: requested,
    remoteHostOverride: remoteHostOverride.trim(),
    schemeOverride: schemeOverride.trim(),
    caCertOverride: caCertOverride.trim(),
    insecureTls,
    buildDeps,
    checkOnly,
    allowOffline,
    showHelp,
  };
}

/**
 * Resolves the remote server hostname/IP, ports, and TLS policy from CLI overrides,
 * environment variables, or `.env.deploy.local` (reusing the exact same SSH alias resolution
 * as `scripts/deploy/lib/common.sh`).
 *
 * @param {{
 *   remoteHostOverride?: string;
 *   schemeOverride?: string;
 *   caCertOverride?: string;
 *   insecureTls?: boolean;
 * }} [overrides]
 * @param {{
 *   env?: Record<string, string | undefined>;
 *   deployEnvPath?: string;
 *   catalog?: readonly AppCatalogEntry[];
 *   cwd?: string;
 *   resolveSshHostname?: (sshHost: string) => string;
 * }} [options]
 */
export function resolveRemoteConfig(overrides = {}, options = {}) {
  const env = options.env ?? process.env;
  const deployEnvPath = options.deployEnvPath ?? path.join(ROOT_DIR, '.env.deploy.local');
  const catalog = options.catalog ?? APP_CATALOG;

  const fileEnv = fs.existsSync(deployEnvPath)
    ? parseEnvFile(fs.readFileSync(deployEnvPath, 'utf8'))
    : {};

  /** @param {string} key */
  const readVar = (key) => env[key]?.trim() || fileEnv[key]?.trim() || '';

  const envScheme = env.SWHI_DEV_REMOTE_SCHEME?.trim() || '';
  const fileScheme = fileEnv.SWHI_DEV_REMOTE_SCHEME?.trim() || '';
  const schemeOverride = overrides.schemeOverride?.trim() || '';
  const scheme = schemeOverride || envScheme || fileScheme || 'http';
  const schemeSource = schemeOverride
    ? 'CLI (--scheme)'
    : envScheme
      ? 'env (SWHI_DEV_REMOTE_SCHEME)'
      : fileScheme
        ? '.env.deploy.local (SWHI_DEV_REMOTE_SCHEME)'
        : 'default (http)';

  if (scheme !== 'http' && scheme !== 'https') {
    throw new Error(`Invalid scheme "${scheme}" (expected "http" or "https")`);
  }

  const remoteHostOverride = overrides.remoteHostOverride?.trim() || '';
  const envRemoteHost = env.SWHI_DEV_REMOTE_HOST?.trim() || '';
  const fileRemoteHost = fileEnv.SWHI_DEV_REMOTE_HOST?.trim() || '';
  const envSshHost = env.SWHI_DEPLOY_HOST?.trim() || '';
  const fileSshHost = fileEnv.SWHI_DEPLOY_HOST?.trim() || '';
  const sshHost = envSshHost || fileSshHost;

  let remoteHost = remoteHostOverride || envRemoteHost || fileRemoteHost;
  let hostSource = remoteHostOverride
    ? 'CLI (--remote)'
    : envRemoteHost
      ? 'env (SWHI_DEV_REMOTE_HOST)'
      : fileRemoteHost
        ? '.env.deploy.local (SWHI_DEV_REMOTE_HOST)'
        : '';

  if (!remoteHost && sshHost) {
    const sshOrigin = envSshHost ? 'env (SWHI_DEPLOY_HOST)' : '.env.deploy.local';
    try {
      if (options.resolveSshHostname) {
        remoteHost = options.resolveSshHostname(sshHost) || sshHost;
      } else {
        const out = execFileSync('ssh', ['-G', sshHost], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const match = out.match(/^hostname\s+(.+)$/im);
        remoteHost = match?.[1]?.trim() || sshHost;
      }
      hostSource = `${sshOrigin} (ssh alias "${sshHost}")`;
    } catch {
      remoteHost = sshHost;
      hostSource = `${sshOrigin} (${sshHost})`;
    }
  }

  if (!remoteHost) {
    throw new Error(
      'Unable to resolve remote local server host. Configure SWHI_DEPLOY_HOST in .env.deploy.local (see .env.deploy.example) or pass --remote <host-or-ip>.'
    );
  }

  /** @type {Record<string, number>} */
  const ports = {};
  for (const app of catalog) {
    const rawPort = readVar(app.remotePortEnv);
    const parsedPort = rawPort ? Number(rawPort) : app.defaultRemotePort;
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error(`Invalid port for ${app.remotePortEnv}: ${rawPort}`);
    }
    ports[app.key] = parsedPort;
  }

  const tlsConfig = resolveTlsConfig({
    scheme,
    caCertPath: overrides.caCertOverride,
    insecureTls: Boolean(overrides.insecureTls),
    fileEnv,
    env,
    cwd: options.cwd,
  });

  const source = `${hostSource}; scheme: ${schemeSource}`;

  return {
    scheme,
    schemeSource,
    remoteHost,
    hostSource,
    source,
    ports,
    tls: tlsConfig,
  };
}

/**
 * Formats the startup target & security warning banner shown before health checks and startup.
 *
 * @param {{
 *   scheme: 'http' | 'https';
 *   remoteHost: string;
 *   source: string;
 *   tls: {
 *     mode: string;
 *     insecureTls: boolean;
 *     insecureSource?: string;
 *     caSource?: string;
 *   };
 * }} remote
 * @returns {string}
 */
export function formatStartupBanner(remote) {
  const lines = [
    '======================================================================',
    ' SWHI Local Frontend Dev — Remote Backend Target',
    '----------------------------------------------------------------------',
    `  Remote Server   : ${remote.scheme}://${remote.remoteHost}`,
    `  Protocol        : ${remote.scheme}`,
    `  Config Source   : ${remote.source}`,
    `  TLS Mode        : ${remote.tls.mode}`,
    '  Data Notice     : 本地前端产生的业务写操作将直接作用于该远端后端，请确认目标为内网开发/测试服务器而非生产环境。',
  ];

  if (remote.tls.insecureTls) {
    const trigger = remote.tls.insecureSource || '--insecure-tls / SWHI_DEV_INSECURE_TLS=1';
    lines.push(
      `  SECURITY WARNING: TLS 证书校验已禁用 (${trigger})，连接易受中间人攻击，仅限受控内网临时调试！`
    );
  }

  if (remote.scheme === 'https') {
    lines.push(
      `  Cookie Notice   : 远端为 HTTPS 且本地代理绑定 ${LOCAL_DEV_HOST} HTTP，代理仅在 ${LOCAL_DEV_HOST} 回环剥离 Set-Cookie 的 Secure 标志。`
    );
  }

  lines.push('======================================================================');
  return lines.join('\n');
}

/**
 * Formats the post-startup workspace routing table banner.
 *
 * @param {{
 *   remote: {
 *     scheme: 'http' | 'https';
 *     remoteHost: string;
 *     ports: Record<string, number>;
 *     tls: { mode: string };
 *   };
 *   catalog: readonly AppCatalogEntry[];
 *   selectedKeys: ReadonlySet<string>;
 *   systemLocalOrigin: string;
 * }} params
 * @returns {string}
 */
export function formatWorkspaceReadyBanner({ remote, catalog, selectedKeys, systemLocalOrigin }) {
  const lines = [
    '',
    '======================================================================',
    ' SWHI Local Frontend Dev (Zero Docker -> Remote Local Server Backends)',
    ` Open Workspace : ${systemLocalOrigin}   (use 127.0.0.1, not localhost)`,
    ` Remote Target  : ${remote.scheme}://${remote.remoteHost}  [TLS: ${remote.tls.mode}]`,
    '----------------------------------------------------------------------',
  ];
  for (const app of catalog) {
    const modeLabel = selectedKeys.has(app.key) ? 'Vite HMR   ' : 'Passthrough';
    const localUrl = `http://${LOCAL_DEV_HOST}:${app.localPort}`;
    const remoteUrl = `${remote.scheme}://${remote.remoteHost}:${remote.ports[app.key]}`;
    lines.push(`  ${app.key.padEnd(22)} [${modeLabel}]  ${localUrl}  ->  ${remoteUrl}`);
  }
  lines.push(
    '----------------------------------------------------------------------',
    ' Notes:',
    '  - Editing packages/system-ui hot-reloads immediately in Vite.',
    '  - After editing backend services, push with `pnpm deploy:local:api`',
    '    (or `pnpm deploy:local:production` / `:files`); no need to restart this.',
    '  - Press Ctrl+C to stop all Vite servers and local proxies cleanly.',
    '======================================================================',
    ''
  );
  return lines.join('\n');
}

/**
 * Checks whether a local TCP port on 127.0.0.1 is available.
 *
 * @param {number} port
 * @returns {Promise<boolean>}
 */
function isLocalPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, LOCAL_DEV_HOST);
  });
}

/**
 * Probes an upstream health URL with a short timeout using strict HTTPS/TLS verification by default.
 *
 * @param {string} url
 * @param {{
 *   timeoutMs?: number;
 *   tls?: {
 *     rejectUnauthorized?: boolean;
 *     ca?: string | Buffer | Array<string | Buffer>;
 *     caCertPath?: string;
 *     caCert?: string | Buffer | Array<string | Buffer>;
 *     insecureTls?: boolean;
 *   };
 *   caCertPath?: string;
 *   caCert?: string | Buffer | Array<string | Buffer>;
 *   insecureTls?: boolean;
 *   env?: Record<string, string | undefined>;
 *   cwd?: string;
 * }} [options]
 * @returns {Promise<{ ok: boolean; status: number | null; detail: string }>}
 */
export async function probeHealth(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 3000;
  let parsed;
  try {
    parsed = new URL(url);
  } catch (err) {
    return {
      ok: false,
      status: null,
      detail: err instanceof Error ? err.message : String(err),
    };
  }

  const isHttps = parsed.protocol === 'https:';
  const transport = isHttps ? https : http;
  let httpsTlsOptions = null;
  if (isHttps) {
    try {
      httpsTlsOptions = buildHttpsRequestTlsOptions(options);
    } catch (err) {
      return {
        ok: false,
        status: null,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return new Promise((resolve) => {
    let settled = false;
    /** @param {{ ok: boolean; status: number | null; detail: string }} result */
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        method: 'GET',
        path: `${parsed.pathname}${parsed.search}`,
        agent: false,
        ...(httpsTlsOptions ?? {}),
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        /** @type {Buffer[]} */
        const chunks = [];
        let totalBytes = 0;
        const maxBytes = 4096;

        res.on('data', (chunk) => {
          if (totalBytes >= maxBytes) return;
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          chunks.push(buf.subarray(0, maxBytes - totalBytes));
          totalBytes += buf.length;
        });

        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8').trim();
          finish({
            ok: statusCode >= 200 && statusCode < 300,
            status: statusCode,
            detail: text.length > 80 ? `${text.slice(0, 77)}...` : text || `HTTP ${statusCode}`,
          });
        });

        res.on('error', (err) => {
          const message = err instanceof Error ? err.message : String(err);
          finish({ ok: false, status: null, detail: message });
        });
      }
    );

    const timer = setTimeout(() => {
      req.destroy(new Error(`Health probe timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    req.on('error', (err) => {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : '';
      const message = err instanceof Error ? err.message : String(err);
      const detail = code && !message.includes(code) ? `${message} (${code})` : message;
      finish({ ok: false, status: null, detail });
    });

    req.end();
  });
}

/**
 * Evaluates remote backend health results against required and user-selected apps.
 *
 * - Required app (`requiredRemote === true`) offline -> `requiredFailure = true` (blocking)
 * - Selected non-required app offline -> `selectedFailure = true` (blocking)
 * - Unselected non-required app offline -> warning only (non-blocking)
 *
 * @param {Array<{
 *   app: Pick<AppCatalogEntry, 'key' | 'requiredRemote'>;
 *   remoteOrigin: string;
 *   result: { ok: boolean; status: number | null; detail: string };
 * }>} healthResults
 * @param {{
 *   selectedKeys: ReadonlySet<string>;
 *   allowOffline?: boolean;
 *   checkOnly?: boolean;
 * }} options
 */
export function evaluateHealthResults(healthResults, options) {
  const { selectedKeys, allowOffline = false, checkOnly = false } = options;

  /** @type {typeof healthResults} */
  const requiredOffline = [];
  /** @type {typeof healthResults} */
  const selectedOffline = [];
  /** @type {typeof healthResults} */
  const unselectedOffline = [];

  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  /** @type {string[]} */
  const notices = [];

  for (const item of healthResults) {
    if (item.result.ok) continue;
    const isSelected = selectedKeys.has(item.app.key);
    if (item.app.requiredRemote) {
      requiredOffline.push(item);
      errors.push(
        `ERROR: Required app "${item.app.key}" backend ${item.remoteOrigin} is offline (${item.result.detail}).`
      );
    } else if (isSelected) {
      selectedOffline.push(item);
      errors.push(
        `ERROR: Selected app "${item.app.key}" backend ${item.remoteOrigin} is offline (${item.result.detail}).`
      );
    } else {
      unselectedOffline.push(item);
      warnings.push(
        `WARNING: Unselected app "${item.app.key}" passthrough backend ${item.remoteOrigin} is offline (${item.result.detail}); continuing without blocking.`
      );
    }
  }

  const requiredFailure = requiredOffline.length > 0;
  const selectedFailure = selectedOffline.length > 0;
  const hasBlockingFailure = requiredFailure || selectedFailure;
  const shouldAbort = hasBlockingFailure && !allowOffline;
  const exitCode = shouldAbort ? 1 : 0;

  const blockingNames = [...requiredOffline, ...selectedOffline].map((item) => item.app.key);

  if (shouldAbort) {
    if (requiredFailure && selectedFailure) {
      errors.push(
        `\nERROR: Required (${requiredOffline.map((i) => i.app.key).join(', ')}) and selected (${selectedOffline.map((i) => i.app.key).join(', ')}) remote backend(s) are unreachable. Verify LAN/VPN connectivity or run \`pnpm deploy:local -- --status\`.`
      );
    } else if (requiredFailure) {
      errors.push(
        `\nERROR: Required remote backend (${requiredOffline.map((i) => i.app.key).join(', ')}) is unreachable. Verify LAN/VPN connectivity or run \`pnpm deploy:local -- --status\`.`
      );
    } else {
      errors.push(
        `\nERROR: Selected remote backend(s) (${selectedOffline.map((i) => i.app.key).join(', ')}) are unreachable. Verify LAN/VPN connectivity or run \`pnpm deploy:local -- --status\`.`
      );
    }
    errors.push(
      '       (Pass `--allow-offline` if you intentionally want to override offline backend checks.)'
    );
  } else if (hasBlockingFailure && allowOffline) {
    if (checkOnly) {
      notices.push(
        `\nWARNING: --allow-offline was specified; bypassing offline backend failure(s) [${blockingNames.join(', ')}] in degraded mode and exiting with code 0.`
      );
    } else {
      notices.push(
        `\nWARNING: --allow-offline was specified; continuing local Vite startup in degraded mode despite offline backend(s) [${blockingNames.join(', ')}].`
      );
    }
  }

  return {
    requiredFailure,
    selectedFailure,
    hasBlockingFailure,
    shouldAbort,
    exitCode,
    requiredOffline,
    selectedOffline,
    unselectedOffline,
    errors,
    warnings,
    notices,
  };
}

/**
 * Ensures compiled workspace packages exist before launching Vite dev servers.
 * (`@swhi/system-ui` exports `./src/*` directly for live HMR; other shared packages export `./dist/*`.)
 *
 * @param {boolean} force
 */
function ensureWorkspacePackageBuilds(force) {
  const missing = WORKSPACE_DIST_SENTINELS.filter((rel) => !fs.existsSync(path.join(ROOT_DIR, rel)));
  if (!force && missing.length === 0) return;

  console.log(
    force
      ? '==> Rebuilding shared workspace packages (packages/*) ...'
      : `==> Building missing workspace packages (${missing.length} dist outputs missing) ...`
  );
  execFileSync(pnpmBinary, [...pnpmArgs, 'turbo', 'run', 'build', '--filter=./packages/*'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
}

/**
 * Pipes a child stream line-by-line with a concise prefix.
 *
 * @param {NodeJS.ReadableStream | null} stream
 * @param {string} prefix
 * @param {NodeJS.WriteStream} target
 */
function pipeWithPrefix(stream, prefix, target) {
  if (!stream) return;
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      target.write(`${prefix} ${line}\n`);
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      target.write(`${prefix} ${buffer}\n`);
    }
  });
}

async function main() {
  const catalog = loadAppsCatalog();
  const args = parseCliArgs(process.argv.slice(2), catalog);
  if (args.showHelp) {
    printUsage(catalog);
    return;
  }

  const remote = resolveRemoteConfig(
    {
      remoteHostOverride: args.remoteHostOverride,
      schemeOverride: args.schemeOverride,
      caCertOverride: args.caCertOverride,
      insecureTls: args.insecureTls,
    },
    { catalog }
  );

  console.log(formatStartupBanner(remote));
  console.log('==> Probing remote backend health ...');

  const healthResults = await Promise.all(
    catalog.map(async (app) => {
      const remoteOrigin = `${remote.scheme}://${remote.remoteHost}:${remote.ports[app.key]}`;
      const result = await probeHealth(`${remoteOrigin}${app.healthPath}`, { tls: remote.tls });
      return { app, remoteOrigin, result };
    })
  );

  for (const { app, remoteOrigin, result } of healthResults) {
    const selected = args.selectedKeys.has(app.key);
    const badge = result.ok ? 'ONLINE ' : 'OFFLINE';
    const modeTag = selected ? 'vite-hmr   ' : 'passthrough';
    console.log(`    [${badge}] ${app.key.padEnd(22)} (${modeTag}) -> ${remoteOrigin} (${result.detail})`);
  }

  const evaluation = evaluateHealthResults(healthResults, {
    selectedKeys: args.selectedKeys,
    allowOffline: args.allowOffline,
    checkOnly: args.checkOnly,
  });

  for (const warning of evaluation.warnings) {
    console.warn(`    ${warning}`);
  }
  for (const error of evaluation.errors) {
    console.error(error.startsWith('\n') || error.startsWith(' ') ? error : `    ${error}`);
  }
  for (const notice of evaluation.notices) {
    console.warn(notice);
  }

  if (args.checkOnly) {
    process.exit(evaluation.exitCode);
  }

  if (evaluation.shouldAbort) {
    process.exit(1);
  }

  // Verify all canonical local ports are free before binding or spawning Vite.
  const occupied = [];
  for (const app of catalog) {
    const free = await isLocalPortAvailable(app.localPort);
    if (!free) {
      occupied.push(`${app.key} (${LOCAL_DEV_HOST}:${app.localPort})`);
    }
  }
  if (occupied.length > 0) {
    console.error(`\nERROR: Local dev port(s) already in use: ${occupied.join(', ')}`);
    console.error('       Stop the existing dev servers before running `pnpm dev:web`.');
    process.exit(1);
  }

  ensureWorkspacePackageBuilds(args.buildDeps);

  const systemApp = catalog.find((a) => a.role === 'system');
  const systemLocalOrigin = `http://${LOCAL_DEV_HOST}:${systemApp?.localPort ?? 5173}`;
  const appLocalOrigins = catalog
    .filter((a) => a.role === 'app')
    .map((a) => `http://${LOCAL_DEV_HOST}:${a.localPort}`);
  /** @type {Record<string, string>} */
  const appOriginMap = {};
  for (const app of catalog) {
    if (app.appId) {
      appOriginMap[app.appId] = `http://${LOCAL_DEV_HOST}:${app.localPort}`;
    }
  }

  /** @type {Array<{ close: () => Promise<void> }>} */
  const proxies = [];
  /** @type {Array<{ key: string; child: import('node:child_process').ChildProcess }>} */
  const children = [];

  let shuttingDown = false;
  const shutdown = async (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n==> Stopping local frontend dev servers and remote proxy bridges ...');
    for (const { child } of children) {
      if (child.exitCode === null && !child.killed) {
        child.kill('SIGTERM');
      }
    }
    await Promise.allSettled(proxies.map((proxy) => proxy.close()));
    setTimeout(() => process.exit(exitCode), 150).unref();
  };

  process.on('SIGINT', () => void shutdown(0));
  process.on('SIGTERM', () => void shutdown(0));

  for (const app of catalog) {
    const remoteOrigin = `${remote.scheme}://${remote.remoteHost}:${remote.ports[app.key]}`;
    const isVite = args.selectedKeys.has(app.key);

    if (isVite) {
      const bridge = await createRemoteProxyServer({
        mode: 'api-bridge',
        role: app.role,
        localPort: app.localPort,
        remoteOrigin,
        systemLocalOrigin,
        appLocalOrigins,
        appOriginMap: app.role === 'system' ? appOriginMap : undefined,
        tls: remote.tls,
        onError: (err) => {
          console.error(`[proxy:${app.key}] ${err.message}`);
        },
      });
      proxies.push(bridge);

      const bridgeUrl = `http://${LOCAL_DEV_HOST}:${bridge.listenPort}`;
      const child = spawn(pnpmBinary, [...pnpmArgs, '--filter', app.pkg, 'dev'], {
        cwd: ROOT_DIR,
        env: {
          ...process.env,
          [app.proxyEnvVar]: bridgeUrl,
          VITE_DEV_API_TARGET: bridgeUrl,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      children.push({ key: app.key, child });

      const tag = `[${app.key}]`;
      pipeWithPrefix(child.stdout, tag, process.stdout);
      pipeWithPrefix(child.stderr, tag, process.stderr);

      child.on('exit', (code, signal) => {
        if (shuttingDown) return;
        console.error(
          `\nERROR: Vite dev server "${app.key}" exited unexpectedly (code=${code}, signal=${signal}).`
        );
        void shutdown(code ?? 1);
      });
    } else {
      const passthrough = await createRemoteProxyServer({
        mode: 'passthrough',
        role: app.role,
        localPort: app.localPort,
        listenPort: app.localPort,
        remoteOrigin,
        systemLocalOrigin,
        appLocalOrigins,
        appOriginMap: app.role === 'system' ? appOriginMap : undefined,
        tls: remote.tls,
        onError: (err) => {
          console.error(`[passthrough:${app.key}] ${err.message}`);
        },
      });
      proxies.push(passthrough);
    }
  }

  console.log(
    formatWorkspaceReadyBanner({
      remote,
      catalog,
      selectedKeys: args.selectedKeys,
      systemLocalOrigin,
    })
  );
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isMainModule()) {
  main().catch((err) => {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
