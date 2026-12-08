import { buildApp } from './app.js';
import { loadFileApiConfig } from './config/env.js';
import { createPool } from './db/pool.js';

async function main() {
  const config = loadFileApiConfig();
  const pool = createPool(config.databaseUrl);

  const app = await buildApp({ pool, config });

  const shutdown = async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ host: config.host, port: config.port });
}

main().catch((err) => {
  console.error('Failed to start @swhi/file-api:', err);
  process.exit(1);
});
