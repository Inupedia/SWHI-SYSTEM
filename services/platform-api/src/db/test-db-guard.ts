/**
 * Strict safety guard preventing destructive test suites (TRUNCATE/seed) from ever
 * executing against a development or production database (P0-01).
 */
export function assertIsolatedTestDatabaseUrl(
  connectionString: string,
  label = 'DATABASE_URL'
): string {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error(`[SAFETY GUARD] Invalid PostgreSQL connection URL in ${label}`);
  }
  const dbName = parsed.pathname.replace(/^\//, '').trim();
  if (!dbName || !dbName.endsWith('_test')) {
    throw new Error(
      `[SAFETY GUARD] Refusing destructive test operation on non-test database "${dbName || '(empty)'}" (${label}). Database name MUST end with "_test" (e.g. swhi_system_test).`
    );
  }
  return dbName;
}
