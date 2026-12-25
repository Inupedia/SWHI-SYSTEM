import { mkdir } from 'node:fs/promises';
import { createFactoryAiClient } from './ai/policy-helper.js';
import { buildFactoryApp } from './app.js';
import { loadAppFactoryConfig } from './config/env.js';
import { createPool } from './db/pool.js';
import { createHttpPlatformClient } from './auth/platform-client.js';
import { createRunnerClient } from './runner/client.js';
import { startBackgroundWork } from './jobs/background.js';
import { rebuildGatewayRegistry } from './gateway/registry.js';
import { reconcilePendingOperations } from './release/operations.js';

async function main() {
  const config = loadAppFactoryConfig();
  const pool = createPool(config.databaseUrl);

  await Promise.all([
    mkdir(config.artifactRoot, { recursive: true }),
    mkdir(config.workspaceRoot, { recursive: true }),
    mkdir(config.dshHomeRoot, { recursive: true }),
    mkdir(`${config.artifactRoot}/releases`, { recursive: true }),
    mkdir(`${config.artifactRoot}/previews`, { recursive: true }),
  ]);

  const platform = createHttpPlatformClient(config);
  const runner = createRunnerClient(config);
  const aiClient = createFactoryAiClient(config);
  const app = await buildFactoryApp({
    pool,
    config,
    platformClient: platform,
    runnerClient: runner,
    aiClient,
  });

  await reconcilePendingOperations({ pool, config, platform }, 0).catch((error) => {
    app.log.warn({ err: error }, 'Could not reconcile pending release operations on startup');
  });

  await rebuildGatewayRegistry(pool, config).catch((error) => {
    app.log.warn({ err: error }, 'Could not rebuild gateway registry on startup');
  });

  const background = startBackgroundWork({ pool, config, runner, platform, aiClient });

  const shutdown = async () => {
    await background.stop();
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    { port: config.port, enabled: config.enabled, runner: config.runnerUrl },
    'App Factory service ready'
  );
}

main().catch((error) => {
  console.error('Failed to start @swhi/app-factory-service:', error);
  process.exit(1);
});
