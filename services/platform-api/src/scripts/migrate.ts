import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

const MIGRATION_LOCK_KEY = 48201931;

export async function runMigrations(connectionString: string): Promise<{ applied: string[] }> {
  const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();

  const client = new Client({ connectionString });
  await client.connect();
  const appliedNow: string[] = [];

  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const existingRes = await client.query<{ version: string; checksum: string }>(
      `SELECT version, checksum FROM schema_migrations`
    );
    const existingMap = new Map(existingRes.rows.map((r) => [r.version, r.checksum]));

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql, 'utf8').digest('hex');
      const prevChecksum = existingMap.get(file);

      if (prevChecksum) {
        if (prevChecksum !== checksum) {
          throw new Error(
            `Migration checksum mismatch for "${file}": applied migrations are immutable!`
          );
        }
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)`,
          [file, checksum]
        );
        await client.query('COMMIT');
        appliedNow.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    } catch {
      // Ignore unlock error on broken connection
    }
    await client.end();
  }

  return { applied: appliedNow };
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
