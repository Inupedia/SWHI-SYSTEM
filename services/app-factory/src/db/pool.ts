import type pg from 'pg';
import { createPgPool } from '@swhi/service-kit';

export function createPool(databaseUrl: string): pg.Pool {
  return createPgPool(databaseUrl, {
    max: 12,
    idleTimeoutMillis: 30_000,
    applicationName: '@swhi/app-factory-service',
  });
}
