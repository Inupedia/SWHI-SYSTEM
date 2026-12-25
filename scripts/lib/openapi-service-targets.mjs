/**
 * Offline OpenAPI 3.1 service extraction registry.
 *
 * Each target instantiates its Fastify service with synthetic config and fail-closed
 * outbound stubs so `app.ready()` -> `app.swagger()` runs strictly offline.
 */
function createFailClosedClient(clientName, methods) {
  const stub = {};
  for (const method of methods) {
    stub[method] = async () => {
      throw new Error(`${clientName}.${method}() must not be called during OpenAPI export`);
    };
  }
  return stub;
}

const STUB_PLATFORM_AUTH_CLIENT = createFailClosedClient('PlatformAuthClient', [
  'redeemLaunchTicket',
  'checkBusinessSessionStatus',
]);

const STUB_FACTORY_PLATFORM_CLIENT = createFailClosedClient('PlatformAuthClient', [
  'redeemLaunchTicket',
  'checkBusinessSessionStatus',
  'publishApp',
  'unpublishApp',
  'getPublishOperation',
]);

const STUB_RUNNER_CLIENT = createFailClosedClient('RunnerClient', [
  'start',
  'cancel',
  'status',
  'health',
]);

const STUB_AI_CLIENT = createFailClosedClient('AiInternalClient', [
  'getStatus',
  'createLease',
  'topupLease',
  'completeLease',
  'complete',
  'stream',
  'resolveSpotlightIntent',
]);

export const OPENAPI_SERVICES = [
  {
    name: 'ai-api',
    packageName: '@swhi/ai-api',
    distEntry: 'services/ai-api/dist/app.js',
    outputFile: 'contracts/openapi/ai-api.json',
    async createApp(mod, stubPool) {
      return mod.buildAiApp({
        pool: stubPool,
        platformClient: STUB_PLATFORM_AUTH_CLIENT,
        logger: false,
        config: {
          nodeEnv: 'test',
          host: '127.0.0.1',
          port: 3006,
          logLevel: 'silent',
          databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_openapi_export',
          platformApiInternalUrl: 'http://127.0.0.1:3001',
          appId: 'ai.workspace',
          serviceId: 'ai.workspace',
          serviceSecret: 'offline-openapi-synthetic-ai-service-secret-01',
          audienceOrigin: 'http://127.0.0.1:3088',
          trustedOrigins: ['http://127.0.0.1:3088'],
          sessionCookieName: 'swhi_ai_session',
          csrfSecret: 'offline-openapi-synthetic-ai-csrf-secret-01',
          statusRevalidateMs: 15_000,
          internalToken: 'offline-openapi-synthetic-ai-internal-token-01',
          modelSettingsSecret: 'offline-openapi-synthetic-ai-model-secret-01',
          internalPublicUrl: 'http://ai-api:3006',
          allowedModelOrigins: [],
          fallbackProvider: 'deepseek',
          fallbackModel: 'deepseek-chat',
          fallbackVisualModel: 'deepseek-chat',
          fallbackReasoningModel: null,
          fallbackApiKey: null,
        },
      });
    },
  },
  {
    name: 'app-factory',
    packageName: '@swhi/app-factory-service',
    distEntry: 'services/app-factory/dist/app.js',
    outputFile: 'contracts/openapi/app-factory.json',
    async createApp(mod, stubPool) {
      return mod.buildFactoryApp({
        pool: stubPool,
        platformClient: STUB_FACTORY_PLATFORM_CLIENT,
        runnerClient: STUB_RUNNER_CLIENT,
        aiClient: STUB_AI_CLIENT,
        logger: false,
        config: {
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
          aiApiInternalUrl: 'http://127.0.0.1:3006',
          aiInternalToken: 'offline-openapi-synthetic-ai-internal-token-01',
          publisherServiceId: 'factory.publisher',
          publisherSecret: 'offline-openapi-synthetic-publisher-secret-01',
          maxConcurrentJobs: 2,
          maxActiveSubagents: 3,
          maxModelCalls: 150,
          maxTokens: 4_000_000,
          softTokens: 2_500_000,
          deadlineMinutes: 30,
          previewTtlMinutes: 120,
          requirementsPerDay: 20,
        },
      });
    },
  },
  {
    name: 'file-api',
    packageName: '@swhi/file-api',
    distEntry: 'services/file-api/dist/app.js',
    outputFile: 'contracts/openapi/file-api.json',
    async createApp(mod, stubPool) {
      return mod.buildApp({
        pool: stubPool,
        platformClient: STUB_PLATFORM_AUTH_CLIENT,
        adapters: {
          managed: { mode: 'managed', async ensureReady() {} },
          externalNas: { mode: 'external_ro' },
          mounts: new Map(),
        },
        enableBackgroundWorkers: false,
        logger: false,
        config: {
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
        },
      });
    },
  },
  {
    name: 'platform-api',
    packageName: '@swhi/platform-api',
    distEntry: 'services/platform-api/dist/app.js',
    outputFile: 'contracts/openapi/platform-api.json',
    async createApp(mod, stubPool) {
      const instance = mod.buildPlatformApiApp({
        pool: stubPool,
        logger: false,
        config: {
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
          aiApiInternalUrl: null,
          aiInternalToken: null,
        },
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
      return mod.buildApp({
        pool: stubPool,
        platformClient: STUB_PLATFORM_AUTH_CLIENT,
        logger: false,
        config: {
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
        },
      });
    },
  },
];
