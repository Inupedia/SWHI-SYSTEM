import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSqlMigrations } from '@swhi/service-kit';
import { loadMessageApiConfig } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const MIGRATIONS_DIR = path.resolve(path.dirname(__filename), '../../migrations');
const MIGRATION_LOCK_KEY = 701928505;

export async function runMigrations(databaseUrl: string): Promise<string[]> {
  return runSqlMigrations({
    databaseUrl,
    migrationsDir: MIGRATIONS_DIR,
    lockKey: MIGRATION_LOCK_KEY,
  });
}

const isMain = Boolean(process.argv[1] && path.resolve(process.argv[1]) === __filename);
if (isMain) {
  const databaseUrl = process.env.DATABASE_URL?.trim() || loadMessageApiConfig().databaseUrl;
  runMigrations(databaseUrl)
    .then((applied) => {
      if (applied.length === 0) {
        console.log('Message database is up to date.');
      } else {
        console.log(`Applied Message migrations: ${applied.join(', ')}`);
      }
    })
    .catch((err) => {
      console.error('Message migration failed:', err);
      process.exit(1);
    });
}
