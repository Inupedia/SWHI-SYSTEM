import { createHttpPlatformAuthClient } from '../auth/platform-client.js';
import { loadFileApiConfig } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { reconcileOrphanObjects } from '../storage/orphan-reconcile.js';
import { createStorageRegistry } from '../storage/registry.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const dryRun = !apply;
  const backendArg = args.find((a) => a.startsWith('--backend='));
  const backendIdentityKey = backendArg ? backendArg.slice('--backend='.length).trim() : undefined;
  const minAgeHoursArg = args.find((a) => a.startsWith('--min-age-hours='));
  const minAgeMs = minAgeHoursArg
    ? Number(minAgeHoursArg.slice('--min-age-hours='.length)) * 3600_000
    : undefined;

  const config = loadFileApiConfig();
  const pool = createPool(config.databaseUrl);
  const platformClient = createHttpPlatformAuthClient(config);
  const adapters = createStorageRegistry(config, { pool, platformClient });

  try {
    await adapters.managed.ensureReady();
    const report = await reconcileOrphanObjects(pool, config.managedStorageRoot, adapters, {
      dryRun,
      minAgeMs,
      backendIdentityKey,
    });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('blobs:reconcile failed:', err);
    process.exit(1);
  });
}
