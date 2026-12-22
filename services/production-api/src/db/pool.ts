import type { Pool } from 'pg';
import { createPgPool } from '@swhi/service-kit';

export function createPool(databaseUrl: string): Pool {
  return createPgPool(databaseUrl, {
    max: 12,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    applicationName: '@swhi/production-api',
  });
}
