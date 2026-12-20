import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createPool } from './db/pool.js';
import { startAttachmentReconcileWorker } from './files-bridge/reconcile-links.js';

async function main() {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  const app = await buildApp({ pool, config });
  const reconcileWorker = config.fileApi
    ? startAttachmentReconcileWorker({
        pool,
        fileApi: config.fileApi,
        onError: (err) => app.log.warn({ err }, 'Attachment reconcile worker tick failed'),
      })
    : null;

  const shutdown = async () => {
    reconcileWorker?.stop();
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ host: config.host, port: config.port });
}

main().catch((err) => {
  console.error('Failed to start @swhi/production-api:', err);
  process.exit(1);
});
