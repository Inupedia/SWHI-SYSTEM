import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSqlMigrations } from '@swhi/service-kit';

const MIGRATION_LOCK_KEY = 48201931;

export async function runMigrations(connectionString: string): Promise<{ applied: string[] }> {
  const migrationsDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../migrations'
  );
  const applied = await runSqlMigrations({
    databaseUrl: connectionString,
    migrationsDir,
    lockKey: MIGRATION_LOCK_KEY,
    filePattern: /^\d+_.+\.sql$/,
  });
  return { applied };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const url = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error('Missing DATABASE_MIGRATION_URL (or DATABASE_URL) environment variable.');
    process.exit(1);
  }
  runMigrations(url)
    .then(({ applied }) => {
      if (applied.length === 0) {
        console.log('[db:migrate] Database schema is up to date.');
      } else {
        console.log(`[db:migrate] Applied ${applied.length} migration(s): ${applied.join(', ')}`);
      }
    })
    .catch((err) => {
      console.error('[db:migrate] Migration failed:', err);
      process.exit(1);
    });
}
