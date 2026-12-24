import { createHttpPlatformAuthClient } from '../auth/platform-client.js';
import { loadFileApiConfig } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { locateUnassignedBlobs, type LocateBlobsCursor } from '../storage/blob-locate.js';
import { createStorageRegistry } from '../storage/registry.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const limitArg = args.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.slice('--limit='.length)) : 500;

  const config = loadFileApiConfig();
  const pool = createPool(config.databaseUrl);
  const platformClient = createHttpPlatformAuthClient(config);
  const adapters = createStorageRegistry(config, { pool, platformClient });

  try {
    await adapters.managed.ensureReady();
    let totalScanned = 0;
    let totalLocated = 0;
    let totalAmbiguous = 0;
    let totalMissing = 0;
    const sampleAmbiguousKeys: string[] = [];
    const sampleMissingKeys: string[] = [];
    let cursor: LocateBlobsCursor | null = null;

    while (true) {
      const batch = await locateUnassignedBlobs(pool, adapters, { limit, dryRun, cursor });
      totalScanned += batch.scannedCount;
      totalLocated += batch.locatedCount;
      totalAmbiguous += batch.ambiguousCount;
      totalMissing += batch.missingCount;
      for (const k of batch.ambiguousKeys) {
        if (sampleAmbiguousKeys.length < 10) sampleAmbiguousKeys.push(k);
      }
      for (const k of batch.missingKeys) {
        if (sampleMissingKeys.length < 10) sampleMissingKeys.push(k);
      }

      if (!batch.nextCursor) {
        console.log(
          JSON.stringify(
            {
              dryRun,
              scannedCount: totalScanned,
              locatedCount: totalLocated,
              ambiguousCount: totalAmbiguous,
              missingCount: totalMissing,
              sampleAmbiguousKeys,
              sampleMissingKeys,
            },
            null,
            2
          )
        );
        break;
      }
      cursor = batch.nextCursor;
    }
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('blobs:locate failed:', err);
    process.exit(1);
  });
}
