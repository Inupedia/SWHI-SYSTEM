import type { FastifyInstance } from 'fastify';
import type { Readable } from 'node:stream';
import type { Pool } from 'pg';
import { purgeExpiredIdempotencyKeys } from '../http/idempotency.js';
import type { ManagedStorageAdapter } from './adapter.js';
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
  adapter: ManagedStorageAdapter
): Promise<number> {
  const expired = await withFileTransaction(pool, async (db) => {
    const { rows } = await db.query<{
      id: string;
      mode: string;
      storage_key: string | null;
      storage_upload_id: string | null;
    }>(
      `DELETE FROM fs_resumable_uploads
       WHERE id IN (
         SELECT id
         FROM fs_resumable_uploads
         WHERE expires_at < now() AND (publish_until IS NULL OR publish_until < now())
         LIMIT 25
         FOR UPDATE SKIP LOCKED
       )
       RETURNING id, mode, storage_key, storage_upload_id`
    );
    return rows;
  });

  for (const row of expired) {
    if (row.mode === 'multipart') {
      await adapter.abortMultipartUpload(row.id, row.storage_key, row.storage_upload_id).catch(() => {});
    }
    await adapter.removeResumableUpload(row.id).catch(() => {});
  }
  return expired.length;
}

export function registerAbandonedUploadCleanup(
  app: FastifyInstance,
  pool: Pool,
  adapter: ManagedStorageAdapter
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
    await cleanupExpiredResumableUploads(pool, adapter);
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
