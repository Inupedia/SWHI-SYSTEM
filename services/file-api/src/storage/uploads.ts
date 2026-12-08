import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { ManagedPosixStorageAdapter } from './adapter.js';
import { withFileTransaction } from './tree.js';

export async function cleanPendingUpload(
  pool: Pool,
  adapter: ManagedPosixStorageAdapter,
  id: string
): Promise<void> {
  await withFileTransaction(pool, async (db) => {
    const pending = await db.query('SELECT id FROM fs_pending_uploads WHERE id = $1 FOR UPDATE SKIP LOCKED', [id]);
    if (!pending.rowCount) return;
    await adapter.discardUpload(id);
    await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [id]);
  });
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
      "SELECT id FROM fs_pending_uploads WHERE created_at < now() - interval '1 hour' ORDER BY created_at LIMIT 50"
    );
    for (const { id } of rows) {
      await cleanPendingUpload(pool, adapter, id)
        .catch((err: unknown) => app.log.error({ err, uploadId: id }, 'Pending upload cleanup failed'));
    }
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
