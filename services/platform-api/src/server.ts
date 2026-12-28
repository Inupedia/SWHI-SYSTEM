import { buildPlatformApiApp } from './app.js';
import { loadConfig } from './config/env.js';

const config = loadConfig();
const instance = buildPlatformApiApp({ config, logger: true });
void instance.eventBus.startPgBridge(config.databaseUrl);

const shutdown = async () => {
  await instance.close();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

instance.app
  .listen({ host: config.host, port: config.port })
  .then(() => {
    console.log(
      `[platform-api] listening on http://${config.host}:${config.port} (${config.nodeEnv})`
    );
  })
  .catch((err) => {
    console.error('[platform-api] failed to start:', err);
    process.exit(1);
  });
