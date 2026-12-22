import type { Pool } from 'pg';
import { createPgPool } from '@swhi/service-kit';

export function createDbPool(connectionString: string): Pool {
  return createPgPool(connectionString, {
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statementTimeoutMs: 15_000,
    applicationName: '@swhi/platform-api',
  });
}
