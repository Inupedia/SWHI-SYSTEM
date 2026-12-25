import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSqlMigrations } from '@swhi/service-kit';

const __filename = fileURLToPath(import.meta.url);
const MIGRATIONS_DIR = path.resolve(path.dirname(__filename), '../../migrations');
const AI_MIGRATION_LOCK_KEY = 21420306;

async function main() {
  const databaseUrl = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for @swhi/ai-api migrations');
  }
  const applied = await runSqlMigrations({
    databaseUrl,
    migrationsDir: MIGRATIONS_DIR,
    lockKey: AI_MIGRATION_LOCK_KEY,
  });
  console.log(`[ai-api:migrate] Applied ${applied.length} migration(s).`);
}

main().catch((err) => {
  console.error('[ai-api:migrate] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
