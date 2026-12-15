import { buildFilesystemApp } from './app.js';

const host = process.env.HOST?.trim() || '127.0.0.1';
const port = Number(process.env.PORT ?? 3005);

async function main() {
  const app = await buildFilesystemApp();
  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  await app.listen({ host, port });
}

main().catch((err) => {
  console.error('Failed to start @swhi/filesystem-api:', err);
  process.exit(1);
});
