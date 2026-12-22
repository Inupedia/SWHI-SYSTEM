import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSqlMigrations } from '@swhi/service-kit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');
const MIGRATION_LOCK_KEY = 918273645;

export async function runFactoryMigrations(databaseUrl: string): Promise<string[]> {
  return runSqlMigrations({
    databaseUrl,
    migrationsDir: MIGRATIONS_DIR,
    lockKey: MIGRATION_LOCK_KEY,
  });
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);

if (isMain) {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  runFactoryMigrations(url)
    .then((applied) => {
      console.log(
        applied.length === 0
          ? 'App Factory database is up to date.'
          : `Applied App Factory migrations: ${applied.join(', ')}`
      );
    })
    .catch((error) => {
      console.error('App Factory migration failed:', error);
      process.exit(1);
    });
}
