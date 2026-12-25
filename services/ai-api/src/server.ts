import { createPgPool } from '@swhi/service-kit';
import { buildAiApp } from './app.js';
import { loadAiApiConfig } from './config/env.js';

async function start() {
  const config = loadAiApiConfig(process.env);
  const pool = createPgPool(config.databaseUrl, { max: 12, applicationName: '@swhi/ai-api' });
  const app = await buildAiApp({ pool, config });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down @swhi/ai-api');
    await app.close().catch(() => {});
    await pool.end().catch(() => {});
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: config.host, port: config.port });
}

start().catch((err) => {
  console.error('[ai-api] Fatal startup error:', err);
  process.exit(1);
});
