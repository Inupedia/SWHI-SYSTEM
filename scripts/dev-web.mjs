#!/usr/bin/env node
/**
 * Local frontend development launcher backed by the remote LAN local server.
 *
 * - Zero local Docker, zero local PostgreSQL, zero remote config/DB changes.
 * - Selected frontend apps run locally via Vite HMR on 127.0.0.1:517x.
 * - Unselected frontend apps are served seamlessly via a local passthrough proxy
 *   from the remote local server so iframe embedding, SDK handshake, Launch Ticket
 *   SSO, SameSite=Lax cookies, CSRF, SSE, and uploads all work out of the box.
 * - Backend edits are pushed via existing `pnpm deploy:local:api` (or module deploy)
 *   without restarting local Vite servers.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemoteProxyServer, LOCAL_DEV_HOST, parseEnvFile } from './dev-web-proxy.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const APP_CATALOG = [
  {
    key: 'system',
    aliases: ['system', 'web'],
    appId: null,
    pkg: '@swhi/system',
    label: 'System Shell',
    localPort: 5173,
    remotePortEnv: 'SYSTEM_HTTP_PORT',
    defaultRemotePort: 3080,
    proxyEnvVar: 'VITE_DEV_API_TARGET',
    role: /** @type {const} */ ('system'),
    healthPath: '/health/ready',
    defaultSelected: true,
    requiredRemote: true,
  },
  {
    key: 'production-management',
    aliases: ['production-management', 'pm', 'production'],
    appId: 'production.management',
    pkg: '@swhi/production-management',
    label: 'Production Management',
    localPort: 5177,
    remotePortEnv: 'PRODUCTION_HTTP_PORT',
    defaultRemotePort: 3082,
    proxyEnvVar: 'API_PROXY_TARGET',
    role: /** @type {const} */ ('app'),
    healthPath: '/health/ready',
    defaultSelected: true,
    requiredRemote: false,
  },
  {
    key: 'files',
    aliases: ['files', 'files-web'],
    appId: 'files.workspace',
    pkg: '@swhi/files',
    label: 'Files Workspace',
    localPort: 5175,
    remotePortEnv: 'FILES_HTTP_PORT',
    defaultRemotePort: 3083,
    proxyEnvVar: 'VITE_DEV_API_TARGET',
    role: /** @type {const} */ ('app'),
    healthPath: '/health/ready',
    defaultSelected: true,
    requiredRemote: false,
  },
  {
    key: 'app-factory',
    aliases: ['app-factory', 'factory', 'factory-web'],
    appId: 'factory.workspace',
    pkg: '@swhi/app-factory',
    label: 'App Factory',
    localPort: 5176,
    remotePortEnv: 'FACTORY_HTTP_PORT',
    defaultRemotePort: 3085,
    proxyEnvVar: 'VITE_DEV_API_TARGET',
    role: /** @type {const} */ ('app'),
    healthPath: '/health/ready',
    defaultSelected: false,
    requiredRemote: false,
  },
];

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

function printUsage() {
  console.log(`Usage: pnpm dev:web [options] [apps...]

Apps (select which frontends run locally with Vite HMR; unselected apps pass through from local server):
  system | web                   System Shell           (http://127.0.0.1:5173)
  pm | production-management     Production Management  (http://127.0.0.1:5177)
  files                          Files Workspace        (http://127.0.0.1:5175)
  factory | app-factory          App Factory            (http://127.0.0.1:5176)
  all                            All 4 official frontends in Vite HMR

Default (no app args): system + pm + files in Vite HMR, factory in passthrough proxy.

Options:
  --remote <host-or-ip>          Override remote local server host (default: resolved from .env.deploy.local)
  --scheme <http|https>          Override remote scheme (default: http)
  --build-deps                   Rebuild workspace shared packages (packages/*) before starting
  --check-only                   Probe remote local server health and exit
  --allow-offline                Start even if remote System backend health probe fails
  -h, --help                     Show this help

Examples:
  pnpm dev:web                   Daily frontends (system + pm + files) locally against local server
  pnpm dev:web:pm                Only Production Management in Vite HMR; System/Files pass through
  pnpm dev:web:system            Only System Shell in Vite HMR; business apps pass through
  pnpm dev:web -- pm files       Run both PM and Files in Vite HMR; System passes through`);
}

/**
 * @param {string} raw
 * @returns {string | null}
 */
function resolveAppAlias(raw) {
  const normalized = raw.trim().toLowerCase();
  for (const app of APP_CATALOG) {
    if (app.aliases.includes(normalized)) return app.key;
  }
  return null;
}

/**
 * @param {string[]} argv
 */
function parseCliArgs(argv) {
  /** @type {Set<string>} */
  const requested = new Set();
  let explicitApps = false;
  let remoteHostOverride = '';
  let schemeOverride = '';
  let buildDeps = false;
  let checkOnly = false;
  let allowOffline = false;
  let showHelp = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg || arg === '--') continue;
    if (arg === '-h' || arg === '--help') {
      showHelp = true;
    } else if (arg === '--remote') {
      remoteHostOverride = argv[i + 1] ?? '';
      i += 1;
    } else if (arg.startsWith('--remote=')) {
      remoteHostOverride = arg.slice('--remote='.length);
    } else if (arg === '--scheme') {
      schemeOverride = argv[i + 1] ?? '';
      i += 1;
    } else if (arg.startsWith('--scheme=')) {
      schemeOverride = arg.slice('--scheme='.length);
    } else if (arg === '--build-deps') {
      buildDeps = true;
    } else if (arg === '--check-only') {
      checkOnly = true;
    } else if (arg === '--allow-offline') {
      allowOffline = true;
    } else if (arg === 'all' || arg === '--all') {
      explicitApps = true;
      for (const app of APP_CATALOG) requested.add(app.key);
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      const resolved = resolveAppAlias(arg);
      if (!resolved) {
        throw new Error(`Unknown app "${arg}". Expected one of: system, pm, files, factory, all`);
      }
      explicitApps = true;
      requested.add(resolved);
    }
  }

  if (!explicitApps) {
    for (const app of APP_CATALOG) {
      if (app.defaultSelected) requested.add(app.key);
    }
  }

  return {
    selectedKeys: requested,
    remoteHostOverride: remoteHostOverride.trim(),
    schemeOverride: schemeOverride.trim(),
    buildDeps,
    checkOnly,
    allowOffline,
    showHelp,
  };
}

/**
 * Resolves the remote server hostname/IP and ports from CLI overrides, environment variables,
 * or `.env.deploy.local` (reusing the exact same SSH alias resolution as `scripts/deploy/lib/common.sh`).
 *
 * @param {{ remoteHostOverride: string; schemeOverride: string }} overrides
 */
function resolveRemoteConfig(overrides) {
  const deployEnvPath = path.join(ROOT_DIR, '.env.deploy.local');
  const fileEnv = fs.existsSync(deployEnvPath)
    ? parseEnvFile(fs.readFileSync(deployEnvPath, 'utf8'))
    : {};

  /** @param {string} key */
  const readVar = (key) => process.env[key]?.trim() || fileEnv[key]?.trim() || '';

  const scheme = overrides.schemeOverride || readVar('SWHI_DEV_REMOTE_SCHEME') || 'http';
  if (scheme !== 'http' && scheme !== 'https') {
    throw new Error(`Invalid scheme "${scheme}" (expected "http" or "https")`);
  }

  const sshHost = readVar('SWHI_DEPLOY_HOST');
  let remoteHost = overrides.remoteHostOverride || readVar('SWHI_DEV_REMOTE_HOST');
  let source = overrides.remoteHostOverride
    ? '--remote'
    : readVar('SWHI_DEV_REMOTE_HOST')
      ? 'SWHI_DEV_REMOTE_HOST'
      : '';

  if (!remoteHost && sshHost) {
    try {
      const out = execFileSync('ssh', ['-G', sshHost], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const match = out.match(/^hostname\s+(.+)$/im);
      remoteHost = match?.[1]?.trim() || sshHost;
      source = `.env.deploy.local (ssh alias "${sshHost}")`;
    } catch {
      remoteHost = sshHost;
      source = `.env.deploy.local (${sshHost})`;
    }
  }

  if (!remoteHost) {
    throw new Error(
      'Unable to resolve remote local server host. Configure SWHI_DEPLOY_HOST in .env.deploy.local (see .env.deploy.example) or pass --remote <host-or-ip>.'
    );
  }

  const ports = /** @type {Record<string, number>} */ ({});
  for (const app of APP_CATALOG) {
    const rawPort = readVar(app.remotePortEnv);
    const parsedPort = rawPort ? Number(rawPort) : app.defaultRemotePort;
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error(`Invalid port for ${app.remotePortEnv}: ${rawPort}`);
    }
    ports[app.key] = parsedPort;
  }

  return { scheme, remoteHost, source, ports };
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
 * Probes an upstream health URL with a short timeout.
 *
 * @param {string} url
 * @returns {Promise<{ ok: boolean; status: number | null; detail: string }>}
 */
async function probeHealth(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const text = (await res.text()).trim();
    return {
      ok: res.ok,
      status: res.status,
      detail: text.length > 80 ? `${text.slice(0, 77)}...` : text || `HTTP ${res.status}`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, status: null, detail: message };
  } finally {
    clearTimeout(timer);
  }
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
  execFileSync('pnpm', ['turbo', 'run', 'build', '--filter=./packages/*'], {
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
  const args = parseCliArgs(process.argv.slice(2));
  if (args.showHelp) {
    printUsage();
    return;
  }

  const remote = resolveRemoteConfig({
    remoteHostOverride: args.remoteHostOverride,
    schemeOverride: args.schemeOverride,
  });

  console.log(`==> Remote local server target: ${remote.scheme}://${remote.remoteHost} [from ${remote.source}]`);
  console.log('==> Probing remote backend health ...');

  const healthResults = await Promise.all(
    APP_CATALOG.map(async (app) => {
      const remoteOrigin = `${remote.scheme}://${remote.remoteHost}:${remote.ports[app.key]}`;
      const result = await probeHealth(`${remoteOrigin}${app.healthPath}`);
      return { app, remoteOrigin, result };
    })
  );

  let requiredFailure = false;
  for (const { app, remoteOrigin, result } of healthResults) {
    const selected = args.selectedKeys.has(app.key);
    const badge = result.ok ? 'ONLINE ' : 'OFFLINE';
    const modeTag = selected ? 'vite-hmr   ' : 'passthrough';
    console.log(`    [${badge}] ${app.key.padEnd(22)} (${modeTag}) -> ${remoteOrigin} (${result.detail})`);
    if (!result.ok && (app.requiredRemote || selected)) {
      if (app.requiredRemote) {
        requiredFailure = true;
      } else {
        console.warn(
          `    WARNING: "${app.key}" was selected for local Vite dev, but its remote backend ${remoteOrigin} is offline.`
        );
      }
    }
  }

  if (args.checkOnly) {
    process.exit(requiredFailure ? 1 : 0);
  }

  if (requiredFailure && !args.allowOffline) {
    console.error(
      '\nERROR: Remote System backend is unreachable. Verify LAN/VPN connectivity or run `pnpm deploy:local -- --status`.'
    );
    console.error('       (Pass `--allow-offline` if you intentionally want to start Vite without a reachable backend.)');
    process.exit(1);
  }

  // Verify all 4 canonical local ports are free before binding or spawning Vite.
  const occupied = [];
  for (const app of APP_CATALOG) {
    const free = await isLocalPortAvailable(app.localPort);
    if (!free) {
      occupied.push(`${app.key} (127.0.0.1:${app.localPort})`);
    }
  }
  if (occupied.length > 0) {
    console.error(`\nERROR: Local dev port(s) already in use: ${occupied.join(', ')}`);
    console.error('       Stop the existing dev servers before running `pnpm dev:web`.');
    process.exit(1);
  }

  ensureWorkspacePackageBuilds(args.buildDeps);

  const systemLocalOrigin = `http://${LOCAL_DEV_HOST}:5173`;
  const appLocalOrigins = APP_CATALOG.filter((a) => a.role === 'app').map(
    (a) => `http://${LOCAL_DEV_HOST}:${a.localPort}`
  );
  /** @type {Record<string, string>} */
  const appOriginMap = {};
  for (const app of APP_CATALOG) {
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

  for (const app of APP_CATALOG) {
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
        onError: (err) => {
          console.error(`[proxy:${app.key}] ${err.message}`);
        },
      });
      proxies.push(bridge);

      const bridgeUrl = `http://${LOCAL_DEV_HOST}:${bridge.listenPort}`;
      const child = spawn('pnpm', ['--filter', app.pkg, 'dev'], {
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
        console.error(`\nERROR: Vite dev server "${app.key}" exited unexpectedly (code=${code}, signal=${signal}).`);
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
        onError: (err) => {
          console.error(`[passthrough:${app.key}] ${err.message}`);
        },
      });
      proxies.push(passthrough);
    }
  }

  console.log('');
  console.log('======================================================================');
  console.log(' SWHI Local Frontend Dev (Zero Docker -> Remote Local Server Backends)');
  console.log(` Open Workspace : ${systemLocalOrigin}   (use 127.0.0.1, not localhost)`);
  console.log('----------------------------------------------------------------------');
  for (const app of APP_CATALOG) {
    const modeLabel = args.selectedKeys.has(app.key) ? 'Vite HMR   ' : 'Passthrough';
    const localUrl = `http://${LOCAL_DEV_HOST}:${app.localPort}`;
    const remoteUrl = `${remote.scheme}://${remote.remoteHost}:${remote.ports[app.key]}`;
    console.log(`  ${app.key.padEnd(22)} [${modeLabel}]  ${localUrl}  ->  ${remoteUrl}`);
  }
  console.log('----------------------------------------------------------------------');
  console.log(' Notes:');
  console.log('  - Editing packages/system-ui hot-reloads immediately in Vite.');
  console.log('  - After editing backend services, push with `pnpm deploy:local:api`');
  console.log('    (or `pnpm deploy:local:production` / `:files`); no need to restart this.');
  console.log('  - Press Ctrl+C to stop all Vite servers and local proxies cleanly.');
  console.log('======================================================================');
  console.log('');
}

main().catch((err) => {
  console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
