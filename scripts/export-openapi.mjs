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
    name: 'app-factory',
    packageName: '@swhi/app-factory-service',
    distEntry: 'services/app-factory/dist/app.js',
    outputFile: 'contracts/openapi/app-factory.json',
    async createApp(mod, stubPool) {
      const syntheticConfig = {
        nodeEnv: 'test',
        host: '127.0.0.1',
        port: 3004,
        logLevel: 'silent',
        databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_openapi_export',
        platformApiInternalUrl: 'http://127.0.0.1:3001',
        appId: 'factory.workspace',
        serviceId: 'factory.workspace',
        serviceSecret: 'offline-openapi-synthetic-factory-service-secret-01',
        audienceOrigin: 'http://127.0.0.1:3085',
        sessionCookieName: 'swhi_factory_session',
        trustedOrigins: ['http://127.0.0.1:3085'],
        csrfSecret: 'offline-openapi-synthetic-factory-csrf-secret-01',
        enabled: true,
        publicOrigin: 'http://127.0.0.1:3085',
        publicHost: '127.0.0.1',
        systemOrigin: 'http://127.0.0.1:3080',
        originScheme: 'http',
        gatewayInternalHost: null,
        officialPortBase: 3110,
        officialPortCount: 100,
        previewPortBase: 3210,
        previewPortCount: 100,
        artifactRoot: '/offline-openapi/artifacts',
        workspaceRoot: '/offline-openapi/workspaces',
        dshHomeRoot: '/offline-openapi/dsh-home',
        templateRoot: '/offline-openapi/template',
        distributionRoot: '/offline-openapi/distribution',
        skillsRoot: '/offline-openapi/skills',
        hiddenTestRoot: '/offline-openapi/hidden-tests',
        gatewayRegistryPath: '/offline-openapi/gateway/registry.json',
        gatewayTicketSecret: 'offline-openapi-synthetic-gateway-ticket-secret-01',
        runnerUrl: 'http://127.0.0.1:3010',
        runnerToken: 'offline-openapi-synthetic-runner-token-01',
        callbackBaseUrl: 'http://127.0.0.1:3004',
        internalToken: 'offline-openapi-synthetic-internal-token-01',
        publisherServiceId: 'factory.publisher',
        publisherSecret: 'offline-openapi-synthetic-publisher-secret-01',
        maxConcurrentJobs: 2,
        maxActiveSubagents: 3,
        maxModelCalls: 150,
        maxTokens: 4_000_000,
        softTokens: 2_500_000,
        deadlineMinutes: 30,
        modelProvider: 'deepseek-official',
        model: 'deepseek-chat',
        visualModel: 'deepseek-chat',
        allowedModelOrigins: [],
        previewTtlMinutes: 120,
        requirementsPerDay: 20,
      };
      const stubPlatformClient = {
        async redeemLaunchTicket() {
          throw new Error('PlatformAuthClient.redeemLaunchTicket() must not be called during OpenAPI export');
        },
        async checkBusinessSessionStatus() {
          throw new Error('PlatformAuthClient.checkBusinessSessionStatus() must not be called during OpenAPI export');
        },
        async publishApp() {
          throw new Error('PlatformAuthClient.publishApp() must not be called during OpenAPI export');
        },
        async unpublishApp() {
          throw new Error('PlatformAuthClient.unpublishApp() must not be called during OpenAPI export');
        },
        async getPublishOperation() {
          throw new Error('PlatformAuthClient.getPublishOperation() must not be called during OpenAPI export');
        },
      };
      const stubRunnerClient = {
        async start() {
          throw new Error('RunnerClient.start() must not be called during OpenAPI export');
        },
        async cancel() {
          throw new Error('RunnerClient.cancel() must not be called during OpenAPI export');
        },
        async status() {
          throw new Error('RunnerClient.status() must not be called during OpenAPI export');
        },
        async health() {
          throw new Error('RunnerClient.health() must not be called during OpenAPI export');
        },
      };
      return mod.buildFactoryApp({
        pool: stubPool,
        config: syntheticConfig,
        platformClient: stubPlatformClient,
        runnerClient: stubRunnerClient,
        logger: false,
      });
    },
  },
  {
    name: 'file-api',
    packageName: '@swhi/file-api',
    distEntry: 'services/file-api/dist/app.js',
    outputFile: 'contracts/openapi/file-api.json',
    async createApp(mod, stubPool) {
      const syntheticConfig = {
        nodeEnv: 'test',
        host: '127.0.0.1',
        port: 3003,
        databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_openapi_export',
        platformApiInternalUrl: 'http://127.0.0.1:3001',
        serviceId: 'files.workspace',
        serviceSecret: 'offline-openapi-synthetic-file-service-secret-01',
        appId: 'files.workspace',
        audienceOrigin: 'http://127.0.0.1:3083',
        providerToken: 'offline-openapi-synthetic-file-provider-token-01',
        sessionCookieName: 'swhi_files_session',
        trustedOrigins: ['http://127.0.0.1:3083'],
        managedStorageRoot: '/offline-openapi/files/managed',
        externalNasRoot: '/offline-openapi/files/external-nas',
        externalNasRequireMount: false,
        externalMounts: {},
        remoteLocations: [],
        maxUploadBytes: 256 * 1024 * 1024,
      };
      const stubPlatformClient = {
        async redeemLaunchTicket() {
          throw new Error('PlatformAuthClient.redeemLaunchTicket() must not be called during OpenAPI export');
        },
        async checkBusinessSessionStatus() {
          throw new Error('PlatformAuthClient.checkBusinessSessionStatus() must not be called during OpenAPI export');
        },
      };
      const stubAdapters = {
        managed: {
          mode: 'managed',
          async ensureReady() {},
        },
        externalNas: {
          mode: 'external_ro',
        },
        mounts: new Map(),
      };
      return mod.buildApp({
        pool: stubPool,
        config: syntheticConfig,
        platformClient: stubPlatformClient,
        adapters: stubAdapters,
        enableBackgroundWorkers: false,
        logger: false,
      });
    },
  },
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
        diagnosticsEnabled: false,
        diagnosticsOrigin: null,
        diagnosticsSessionCookieName: 'swhi_diagnostics_session',
        productionDiagnosticsUrl: null,
        productionDiagnosticsToken: null,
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
        serviceId: 'production.management',
        serviceSecret: 'offline-openapi-synthetic-service-secret-01',
        appId: 'production.management',
        audienceOrigin: 'http://127.0.0.1:5175',
        providerToken: 'offline-openapi-synthetic-provider-token-01',
        sessionCookieName: 'swhi_production_session',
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
