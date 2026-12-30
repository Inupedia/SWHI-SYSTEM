import type { FastifyInstance } from 'fastify';
import type { Readable } from 'node:stream';
import type { Pool } from 'pg';
import { purgeExpiredIdempotencyKeys } from '../http/idempotency.js';
import type { ManagedStorageAdapter } from './adapter.js';
import { resolveDestinationStorageBackend } from './destination-backend.js';
import type { FileRouteAdapters } from './registry.js';
import { withFileTransaction } from './tree.js';

export async function cleanPendingUpload(
  pool: Pool,
  adapter: ManagedStorageAdapter,
  id: string,
  expiredOnly = false
): Promise<void> {
  const claimed = await withFileTransaction(pool, async (db) => {
    const pending = await db.query(
      `DELETE FROM fs_pending_uploads
       WHERE id IN (
         SELECT id
         FROM fs_pending_uploads
         WHERE id = $1 AND (NOT $2 OR lease_until < now())
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id`,
      [id, expiredOnly]
    );
    return (pending.rowCount ?? 0) > 0;
  });
  if (claimed) {
    await adapter.discardUpload(id);
  }
}

export async function stageUpload(
  pool: Pool, adapter: ManagedStorageAdapter, source: Readable, maxBytes: number, id: string
) {
  let renewing = false;
  const timer = setInterval(() => {
    if (renewing) return;
    renewing = true;
    void pool.query(
      "UPDATE fs_pending_uploads SET lease_until = now() + interval '1 hour' WHERE id = $1 AND lease_until > now()",
      [id]
    ).then((result) => {
      if (!result.rowCount) source.destroy(new Error('Upload lease expired'));
    }).catch((error: unknown) => {
      source.destroy(error instanceof Error ? error : new Error('Cannot renew upload lease'));
    }).finally(() => { renewing = false; });
  }, 60_000).unref();

  try {
    return await adapter.putStream(source, maxBytes, id);
  } finally {
    clearInterval(timer);
  }
}

export async function cleanupExpiredResumableUploads(
  pool: Pool,
  adapter: ManagedStorageAdapter,
  adapters?: FileRouteAdapters
): Promise<number> {
  const expired = await withFileTransaction(pool, async (db) => {
    const { rows } = await db.query<{
      id: string;
      location_id: string;
      parent_id: string | null;
      mode: string;
      storage_key: string | null;
      storage_upload_id: string | null;
      storage_backend_id?: string | null;
    }>(
      `DELETE FROM fs_resumable_uploads
       WHERE id IN (
         SELECT id
         FROM fs_resumable_uploads
         WHERE expires_at < now() AND (publish_until IS NULL OR publish_until < now())
         LIMIT 25
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id, location_id, parent_id, mode, storage_key, storage_upload_id, storage_backend_id`
    );
    return rows;
  });

  for (const row of expired) {
    const targetAdapter = adapters
      ? (
          await resolveDestinationStorageBackend(pool, adapters, {
            locationId: row.location_id,
            parentId: row.parent_id,
            explicitBackendId: row.storage_backend_id ?? null,
            storageKeyHint: row.storage_key,
          }).catch(() => ({ adapter }))
        ).adapter
      : adapter;
    if (row.mode === 'multipart') {
      await targetAdapter
        .abortMultipartUpload(row.id, row.storage_key, row.storage_upload_id)
        .catch(() => {});
    }
    await targetAdapter.removeResumableUpload(row.id).catch(() => {});
  }
  return expired.length;
}

export function registerAbandonedUploadCleanup(
  app: FastifyInstance,
  pool: Pool,
  adapter: ManagedStorageAdapter,
  adapters?: FileRouteAdapters
): void {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  const cleanup = async () => {
    const { rows } = await pool.query<{ id: string }>(
      "SELECT id FROM fs_pending_uploads WHERE lease_until < now() ORDER BY lease_until LIMIT 50"
    );
    for (const { id } of rows) {
      await cleanPendingUpload(pool, adapter, id, true)
        .catch((err: unknown) => app.log.error({ err, uploadId: id }, 'Pending upload cleanup failed'));
    }
    await cleanupExpiredResumableUploads(pool, adapter, adapters);
    await purgeExpiredIdempotencyKeys(pool).catch((err: unknown) =>
      app.log.warn({ err }, 'Could not purge expired idempotency keys')
    );
  };

  app.addHook('onReady', async () => {
    timer = setInterval(() => {
      running ??= cleanup()
        .catch((err: unknown) => app.log.error({ err }, 'Could not check for pending uploads'))
        .finally(() => { running = undefined; });
    }, 60_000).unref();
  });
  app.addHook('onClose', async () => {
    if (timer) clearInterval(timer);
    await running;
  });
}
