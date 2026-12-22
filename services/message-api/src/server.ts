import { createPgPool } from '@swhi/service-kit';
import { buildApp } from './app.js';
import { loadMessageApiConfig } from './config/env.js';

async function main() {
  const config = loadMessageApiConfig();
  const pool = createPgPool(config.databaseUrl, {
    max: 15,
    applicationName: '@swhi/message-api',
  });
  const app = await buildApp({ pool, config, enablePgListen: true });

  const shutdown = async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ host: config.host, port: config.port });
}

void main();
