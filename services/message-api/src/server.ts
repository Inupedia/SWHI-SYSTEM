import { Pool } from 'pg';
import { buildApp } from './app.js';
import { loadMessageApiConfig } from './config/env.js';

async function main() {
  const config = loadMessageApiConfig();
  const pool = new Pool({ connectionString: config.databaseUrl });
  const app = await buildApp({ pool, config });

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
