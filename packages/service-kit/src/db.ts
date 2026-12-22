import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { sha256Hex } from './crypto.js';

const { Pool } = pg;

export interface CreatePgPoolOptions {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  statementTimeoutMs?: number;
  applicationName?: string;
}

export function createPgPool(databaseUrl: string, options: CreatePgPoolOptions = {}): pg.Pool {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: options.max ?? 15,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
    ...(options.statementTimeoutMs !== undefined
      ? { statement_timeout: options.statementTimeoutMs }
      : {}),
    ...(options.applicationName ? { application_name: options.applicationName } : {}),
  });
  pool.on('error', (error) => {
    const label = options.applicationName ?? '@swhi/service-kit';
    console.error(`[${label}] idle PostgreSQL client error:`, error.message);
  });
  return pool;
}

export interface RunSqlMigrationsOptions {
  databaseUrl: string;
  migrationsDir: string;
  lockKey: number;
  /** Optional filename pattern filter (defaults to `/\.sql$/`). */
  filePattern?: RegExp;
}

/**
 * Runs idempotent, advisory-locked SQL migrations on a single dedicated PG client.
 * - Uses `pg_advisory_lock(lockKey)` so concurrent replicas cannot race.
 * - Each migration executes in an isolated `BEGIN`/`COMMIT` transaction on the
 *   checked-out client (never scattered across pooled connections).
 * - Adds `checksum` column compatibly when upgrading legacy `schema_migrations`
 *   tables created without checksums, and enforces immutability for recorded checksums.
 */
export async function runSqlMigrations(options: RunSqlMigrationsOptions): Promise<string[]> {
  const pool = new Pool({ connectionString: options.databaseUrl });
  const client = await pool.connect();
  const applied: string[] = [];
  const pattern = options.filePattern ?? /\.sql$/;

  try {
    await client.query('SELECT pg_advisory_lock($1)', [options.lockKey]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        checksum TEXT,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await client.query(`
      ALTER TABLE schema_migrations
      ADD COLUMN IF NOT EXISTS checksum TEXT
    `);

    const files = (await readdir(options.migrationsDir))
      .filter((file) => pattern.test(file))
      .sort();

    for (const file of files) {
      const sql = await readFile(path.join(options.migrationsDir, file), 'utf8');
      const checksum = sha256Hex(sql);
      const existing = await client.query<{ checksum: string | null }>(
        'SELECT checksum FROM schema_migrations WHERE version = $1',
        [file]
      );
      if (existing.rows[0]) {
        const prev = existing.rows[0].checksum;
        if (prev && prev !== checksum) {
          throw new Error(`Checksum mismatch for already-applied migration ${file}`);
        }
        if (!prev) {
          await client.query('UPDATE schema_migrations SET checksum = $1 WHERE version = $2', [
            checksum,
            file,
          ]);
        }
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [
          file,
          checksum,
        ]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [options.lockKey]).catch(() => {});
    client.release();
    await pool.end();
  }
}
