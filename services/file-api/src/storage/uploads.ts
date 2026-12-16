import type { FastifyInstance } from 'fastify';
import type { Readable } from 'node:stream';
import type { Pool } from 'pg';
import { purgeExpiredIdempotencyKeys } from '../http/idempotency.js';
import type { ManagedPosixStorageAdapter } from './adapter.js';
import { withFileTransaction } from './tree.js';

export async function cleanPendingUpload(
  pool: Pool,
  adapter: ManagedPosixStorageAdapter,
  id: string,
  expiredOnly = false
): Promise<void> {
  await withFileTransaction(pool, async (db) => {
    const pending = await db.query(
      'SELECT id FROM fs_pending_uploads WHERE id = $1 AND (NOT $2 OR lease_until < now()) FOR UPDATE SKIP LOCKED',
      [id, expiredOnly]
    );
    if (!pending.rowCount) return;
    await adapter.discardUpload(id);
    await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [id]);
  });
}

export async function stageUpload(
  pool: Pool, adapter: ManagedPosixStorageAdapter, source: Readable, maxBytes: number, id: string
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

export function registerAbandonedUploadCleanup(
  app: FastifyInstance,
  pool: Pool,
  adapter: ManagedPosixStorageAdapter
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
    await withFileTransaction(pool, async (db) => {
      const { rows: expired } = await db.query<{ id: string }>(
        `SELECT id FROM fs_resumable_uploads
         WHERE expires_at < now() AND (publish_until IS NULL OR publish_until < now())
         LIMIT 25 FOR UPDATE SKIP LOCKED`
      );
      for (const { id } of expired) {
        await adapter.removeResumableUpload(id);
        await db.query('DELETE FROM fs_resumable_uploads WHERE id = $1', [id]);
      }
    });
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
