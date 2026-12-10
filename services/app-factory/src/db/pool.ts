import pg from 'pg';

const { Pool } = pg;

export function createPool(databaseUrl: string): pg.Pool {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 12,
    idleTimeoutMillis: 30_000,
    application_name: '@swhi/app-factory-service',
  });
  pool.on('error', (error) => {
    console.error('[app-factory] idle PostgreSQL client error', error.message);
  });
  return pool;
}
