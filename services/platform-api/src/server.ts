import { buildPlatformApiApp } from './app.js';

const host = process.env.PLATFORM_API_HOST || '127.0.0.1';
const port = Number(process.env.PLATFORM_API_PORT || 3001);

const app = buildPlatformApiApp();
app.listen({ host, port }).catch((err) => {
  console.error(err);
  process.exit(1);
});
