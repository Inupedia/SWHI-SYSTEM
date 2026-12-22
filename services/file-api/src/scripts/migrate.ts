import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSqlMigrations } from '@swhi/service-kit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');
const MIGRATION_LOCK_KEY = 701928412;

export async function runMigrations(databaseUrl: string): Promise<string[]> {
  return runSqlMigrations({
    databaseUrl,
    migrationsDir: MIGRATIONS_DIR,
    lockKey: MIGRATION_LOCK_KEY,
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  runMigrations(url)
    .then((applied) => {
      if (applied.length === 0) {
        console.log('Files database is up to date.');
      } else {
        console.log(`Applied Files migrations: ${applied.join(', ')}`);
      }
    })
    .catch((err) => {
      console.error('Files migration failed:', err);
      process.exit(1);
    });
}
