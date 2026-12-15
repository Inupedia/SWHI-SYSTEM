#!/usr/bin/env node
/**
 * Offline OpenAPI 3.1 contract exporter & drift checker.
 *
 * Runs strictly without PostgreSQL or network access:
 *  - Instantiates each registered service via its app factory with synthetic config,
 *    stub outbound clients, and a fail-closed stub Pool whose query() throws immediately.
 *  - Calls `await app.ready()` -> `app.swagger()` -> deterministic canonical JSON -> `await app.close()`.
 *  - Verifies OpenAPI 3.1.0 version and ensures zero `/internal/` routes leak into public specs.
 *
 * Usage:
 *   node scripts/export-openapi.mjs [--build] [--service <name>]   # write contracts/openapi/*.json
 *   node scripts/export-openapi.mjs --check [--service <name>]     # byte-for-byte drift check
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function createFailClosedPool(serviceName) {
  let touches = 0;
  const fail = (method) => {
    touches += 1;
    throw new Error(
      `[openapi:${serviceName}] Unexpected database Pool.${method}() call during offline OpenAPI export`
    );
  };
  return {
    get touches() {
      return touches;
    },
    pool: {
      query: () => fail('query'),
      connect: () => fail('connect'),
      end: () => fail('end'),
    },
  };
}

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function canonicalizeJson(value) {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJson(item));
  }
  if (value !== null && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort(compareCodeUnit)) {
      const entry = value[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeJson(entry);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Service registry for Phase 1–4 OpenAPI contract extraction.
 * Add platform-api, app-factory, and file-api entries here in subsequent phases.
 */
const SERVICES = [
  {
    name: 'platform-api',
    packageName: '@swhi/platform-api',
    distEntry: 'services/platform-api/dist/app.js',
    outputFile: 'contracts/openapi/platform-api.json',
    async createApp(mod, stubPool) {
      const syntheticConfig = {
        enterprise: null,
        nodeEnv: 'test',
        host: '127.0.0.1',
        port: 3001,
        databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_openapi_export',
        sessionTtlMs: 8 * 3_600_000,
        sessionCookieName: 'swhi_dev_session',
        cookieSecure: false,
        csrfSecret: 'offline-openapi-synthetic-platform-csrf-secret-01',
        serviceCredentials: new Map(),
        remoteProviders: [],
        trustedOrigins: ['http://127.0.0.1:5173'],
        allowedAppOrigins: [],
        businessTimezone: 'Asia/Shanghai',
        loginRateLimitMax: 10,
        loginRateLimitWindowMs: 60_000,
        appFactoryPublisherServiceId: 'factory.publisher',
        appFactoryInternalUrl: null,
        appFactoryInternalToken: null,
      };
      const instance = mod.buildPlatformApiApp({
        config: syntheticConfig,
        pool: stubPool,
        logger: false,
      });
      return instance.app;
    },
  },
  {
    name: 'production-api',
    packageName: '@swhi/production-api',
    distEntry: 'services/production-api/dist/app.js',
    outputFile: 'contracts/openapi/production-api.json',
    async createApp(mod, stubPool) {
      const syntheticConfig = {
        nodeEnv: 'test',
        host: '127.0.0.1',
        port: 3002,
        databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_openapi_export',
        platformApiInternalUrl: 'http://127.0.0.1:3001',
        serviceId: 's01.production',
        serviceSecret: 'offline-openapi-synthetic-service-secret-01',
        appId: 's01.production',
        audienceOrigin: 'http://127.0.0.1:5175',
        providerToken: 'offline-openapi-synthetic-provider-token-01',
        sessionCookieName: 'swhi_s01_session',
        trustedOrigins: ['http://127.0.0.1:5175'],
        statusRevalidateMs: 15_000,
      };
      const stubPlatformClient = {
        async redeemLaunchTicket() {
          throw new Error('PlatformAuthClient.redeemLaunchTicket() must not be called during OpenAPI export');
        },
        async checkBusinessSessionStatus() {
          throw new Error('PlatformAuthClient.checkBusinessSessionStatus() must not be called during OpenAPI export');
        },
      };
      return mod.buildApp({
        pool: stubPool,
        config: syntheticConfig,
        platformClient: stubPlatformClient,
        logger: false,
      });
    },
  },
];

function parseArgs(argv) {
  let check = false;
  let build = false;
  let serviceFilter = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') {
      check = true;
    } else if (arg === '--build') {
      build = true;
    } else if (arg === '--service') {
      serviceFilter = argv[i + 1] ?? null;
      i += 1;
      if (!serviceFilter) {
        throw new Error('Missing value for --service');
      }
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { check, build, serviceFilter };
}

function buildServicePackages(services) {
  const filterArgs = services.flatMap((svc) => ['--filter', `${svc.packageName}...`]);
  execFileSync('pnpm', [...filterArgs, 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function validateSpecInvariants(serviceName, doc) {
  if (!doc || typeof doc !== 'object') {
    throw new Error(`[openapi:${serviceName}] Exported OpenAPI document is empty`);
  }
  if (doc.openapi !== '3.1.0') {
    throw new Error(
      `[openapi:${serviceName}] Expected OpenAPI version "3.1.0", received "${String(doc.openapi)}"`
    );
  }
  const paths = Object.keys(doc.paths ?? {});
  if (paths.length === 0) {
    throw new Error(`[openapi:${serviceName}] Exported OpenAPI document contains zero paths`);
  }
  const leakedInternal = paths.filter((p) => p.includes('/internal/'));
  if (leakedInternal.length > 0) {
    throw new Error(
      `[openapi:${serviceName}] Internal routes leaked into public OpenAPI spec: ${leakedInternal.join(', ')}`
    );
  }
}

async function exportServiceSpec(service) {
  const absEntry = path.join(ROOT, service.distEntry);
  if (!fs.existsSync(absEntry)) {
    throw new Error(
      `[openapi:${service.name}] Missing build output "${service.distEntry}". Run "pnpm build" or "pnpm openapi:generate" first.`
    );
  }

  const mod = await import(pathToFileURL(absEntry).href);
  const { pool: stubPool, touches: getTouches } = (() => {
    const tracker = createFailClosedPool(service.name);
    return { pool: tracker.pool, touches: () => tracker.touches };
  })();

  const app = await service.createApp(mod, stubPool);
  try {
    await app.ready();
    const rawDoc = app.swagger();
    validateSpecInvariants(service.name, rawDoc);
    if (getTouches() !== 0) {
      throw new Error(`[openapi:${service.name}] Database Pool was touched during OpenAPI export`);
    }
    const canonical = canonicalizeJson(rawDoc);
    const serialized = `${JSON.stringify(canonical, null, 2)}\n`;
    const routeCount = Object.values(canonical.paths ?? {}).reduce(
      (sum, item) => sum + Object.keys(item ?? {}).length,
      0
    );
    return { serialized, routeCount, pathCount: Object.keys(canonical.paths ?? {}).length };
  } finally {
    await app.close();
  }
}

async function main() {
  const { check, build, serviceFilter } = parseArgs(process.argv.slice(2));
  const targetServices = serviceFilter
    ? SERVICES.filter((svc) => svc.name === serviceFilter)
    : SERVICES;

  if (targetServices.length === 0) {
    throw new Error(
      `Unknown service "${serviceFilter}". Registered services: ${SERVICES.map((s) => s.name).join(', ')}`
    );
  }

  if (build) {
    buildServicePackages(targetServices);
  }

  const drifted = [];
  for (const service of targetServices) {
    const absOutput = path.join(ROOT, service.outputFile);
    const { serialized, routeCount, pathCount } = await exportServiceSpec(service);

    if (check) {
      if (!fs.existsSync(absOutput)) {
        drifted.push(`${service.outputFile} (missing)`);
        continue;
      }
      const existing = fs.readFileSync(absOutput, 'utf8');
      if (existing !== serialized) {
        drifted.push(`${service.outputFile} (out of date)`);
        continue;
      }
      console.log(
        `✅ OpenAPI contract up to date: ${service.outputFile} (${routeCount} operations across ${pathCount} paths, OpenAPI 3.1.0, 0 DB queries)`
      );
    } else {
      fs.mkdirSync(path.dirname(absOutput), { recursive: true });
      fs.writeFileSync(absOutput, serialized, 'utf8');
      console.log(
        `✅ Generated OpenAPI contract: ${service.outputFile} (${routeCount} operations across ${pathCount} paths, OpenAPI 3.1.0, 0 DB queries)`
      );
    }
  }

  if (drifted.length > 0) {
    console.error(
      `❌ OpenAPI contract drift detected:\n${drifted.map((d) => `  - ${d}`).join('\n')}\n\nRun "pnpm openapi:generate" and commit the updated files under contracts/openapi/.`
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`❌ OpenAPI export failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
