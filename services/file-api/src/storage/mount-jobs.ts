import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { MountedDirectoryAdapter, ScannedExternalEntry } from './adapter.js';
import { extractExtension, inferMimeType } from './mime.js';
import { getMountAdapter, type FileRouteAdapters } from './registry.js';
import { lockFileLocation, subtreeSql, withFileTransaction } from './tree.js';

const batchSize = 240;

type ScanPhase = 'queued' | 'scanning' | 'indexing' | 'complete' | 'failed';
interface ScanJob {
  id: string;
  location_id: string;
  phase: ScanPhase;
  root_identity: string | null;
  indexed: number;
}

export interface MountScanStatus {
  phase: ScanPhase;
  scanned: number;
  indexed: number;
  missing: number;
  errorCode: string | null;
}

export async function enqueueMountScan(pool: Pool, locationId: string): Promise<void> {
  await pool.query(
    `INSERT INTO fs_mount_scans (id, location_id, phase) VALUES ($1, $2, 'queued')
     ON CONFLICT (location_id) WHERE phase IN ('queued', 'scanning', 'indexing') DO NOTHING`,
    [randomUUID(), locationId]
  );
}

async function claimScan(pool: Pool, worker: string): Promise<ScanJob | undefined> {
  const { rows: [job] } = await pool.query<ScanJob>(
    `WITH waiting AS (
       SELECT id FROM fs_mount_scans
       WHERE (phase = 'queued' AND next_attempt_at <= now())
          OR (phase IN ('scanning', 'indexing') AND lease_until < now())
       ORDER BY next_attempt_at, created_at LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE fs_mount_scans s
     SET phase = CASE WHEN s.phase = 'indexing' THEN 'indexing' ELSE 'scanning' END,
         worker_id = $1, lease_until = now() + interval '2 minutes', attempt = attempt + 1
     FROM waiting WHERE s.id = waiting.id RETURNING s.*`,
    [worker]
  );
  return job;
}

async function keepLease(db: PoolClient, job: ScanJob, worker: string): Promise<void> {
  const updated = await db.query(
    `UPDATE fs_mount_scans SET lease_until = now() + interval '2 minutes'
     WHERE id = $1 AND worker_id = $2 AND phase IN ('scanning', 'indexing')`, [job.id, worker]
  );
  if (!updated.rowCount) throw new Error('Mount scan lease lost');
}

async function collect(pool: Pool, job: ScanJob, worker: string, adapter: MountedDirectoryAdapter): Promise<string> {
  const root = await adapter.rootIdentity();
  await withFileTransaction(pool, async (db) => {
    await keepLease(db, job, worker);
    await db.query('DELETE FROM fs_mount_scan_entries WHERE scan_id = $1', [job.id]);
    await db.query(
      'UPDATE fs_mount_scans SET root_identity = $2, scanned = 0, indexed = 0, missing = 0, last_path = NULL WHERE id = $1',
      [job.id, root]
    );
  });
  let scanned = 0;
  let pending: ScannedExternalEntry[] = [];
  const persist = async () => {
    if (!pending.length) return;
    const newCount = scanned + pending.length;
    await withFileTransaction(pool, async (db) => {
      await keepLease(db, job, worker);
      await db.query(
        `INSERT INTO fs_mount_scan_entries (scan_id, ordinal, entry)
         SELECT $1, $2::integer + position, entry
         FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY x(entry, position)`,
        [job.id, scanned, JSON.stringify(pending)]
      );
      await db.query('UPDATE fs_mount_scans SET scanned = $2, last_path = $3 WHERE id = $1',
        [job.id, newCount, pending.at(-1)!.relativePath]);
    });
    scanned = newCount;
    pending = [];
  };

  for await (const entry of adapter.scanEntries()) {
    pending.push(entry);
    if (pending.length === batchSize) await persist();
  }
  await persist();
  if (await adapter.rootIdentity() !== root) throw new Error('External mount changed');
  await withFileTransaction(pool, async (db) => {
    await keepLease(db, job, worker);
    await db.query("UPDATE fs_mount_scans SET phase = 'indexing' WHERE id = $1", [job.id]);
  });
  return root;
}

async function indexEntry(db: PoolClient, job: ScanJob, entry: ScannedExternalEntry): Promise<number> {
  const virtualPath = `/${entry.relativePath}`;
  const existing = await db.query<{
    id: string; kind: string; external_fingerprint: string | null; external_identity: string | null;
  }>(
    `SELECT id, kind, external_fingerprint, external_identity FROM fs_nodes
     WHERE location_id = $1 AND virtual_path = $2 AND status = 'active'`,
    [job.location_id, virtualPath]
  );
  const previous = existing.rows[0];
  const parentId = entry.parentRelativePath
    ? (await db.query<{ id: string }>(
        `SELECT id FROM fs_nodes WHERE location_id = $1 AND virtual_path = $2
         AND status = 'active' AND mount_scan_id = $3`,
        [job.location_id, `/${entry.parentRelativePath}`, job.id]
      )).rows[0]?.id
    : null;
  if (parentId === undefined) throw new Error('Missing indexed parent');
  const same = previous?.kind === entry.kind && (
    previous.external_identity === null ? previous.external_fingerprint === entry.fingerprint : previous.external_identity === entry.identity
  );
  const etag = `"nas-${entry.fingerprint}"`;
  if (previous && same) {
    await db.query(
      `UPDATE fs_nodes SET parent_id = $1, external_identity = $2,
         updated_at = CASE WHEN external_fingerprint IS DISTINCT FROM $3 THEN now() ELSE updated_at END,
         external_fingerprint = $3, size_bytes = $4, etag = $5, mount_scan_id = $6 WHERE id = $7`,
      [parentId, entry.identity, entry.fingerprint, entry.sizeBytes, etag, job.id, previous.id]
    );
    return 0;
  }

  let superseded = 0;
  if (previous) {
    const marked = await db.query(
      `${subtreeSql} UPDATE fs_nodes SET status = 'missing', updated_at = now()
       WHERE id IN (SELECT id FROM subtree) AND status = 'active'`, [previous.id]
    );
    superseded = marked.rowCount ?? 0;
  }

  await db.query(
    `INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path, storage_key,
       external_identity, external_fingerprint, mime_type, extension, size_bytes, etag, owner_login, mount_scan_id)
     VALUES (gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'system',$13)`,
    [job.location_id, parentId, entry.kind, entry.name, virtualPath, entry.relativePath, entry.identity,
      entry.fingerprint, entry.kind === 'file' ? inferMimeType(entry.name) : 'inode/directory',
      entry.kind === 'file' ? extractExtension(entry.name) : '', entry.sizeBytes, etag, job.id]
  );
  return superseded;
}

async function publish(
  pool: Pool, job: ScanJob, worker: string, adapter: MountedDirectoryAdapter, expectedRoot: string
): Promise<void> {
  let cursor = job.phase === 'indexing' ? job.indexed : 0;
  while (true) {
    if (await adapter.rootIdentity() !== expectedRoot) throw new Error('External mount changed');
    const next = await withFileTransaction(pool, async (db) => {
      await keepLease(db, job, worker);
      await lockFileLocation(db, job.location_id);
      const { rows } = await db.query<{ ordinal: number; entry: ScannedExternalEntry }>(
        `SELECT ordinal, entry FROM fs_mount_scan_entries WHERE scan_id = $1 AND ordinal > $2
         ORDER BY ordinal LIMIT $3`, [job.id, cursor, batchSize]
      );
      if (!rows.length) {
        const absent = await db.query(
          `UPDATE fs_nodes SET status = 'missing', updated_at = now()
           WHERE location_id = $1 AND status = 'active' AND mount_scan_id IS DISTINCT FROM $2`,
          [job.location_id, job.id]
        );
        await db.query('DELETE FROM fs_mount_scan_entries WHERE scan_id = $1', [job.id]);
        await db.query(
          "UPDATE fs_mount_scans SET phase = 'complete', completed_at = now(), error_code = NULL, missing = missing + $2 WHERE id = $1",
          [job.id, absent.rowCount ?? 0]
        );
        return null;
      }

      let superseded = 0;
      for (const row of rows) superseded += await indexEntry(db, job, row.entry);
      const through = rows.at(-1)!.ordinal;
      await db.query('UPDATE fs_mount_scans SET indexed = $2, missing = missing + $3, last_path = $4 WHERE id = $1',
        [job.id, through, superseded, rows.at(-1)!.entry.relativePath]);
      return through;
    });
    if (next === null) return;
    cursor = next;
  }
}

export function registerMountWorker(app: FastifyInstance, pool: Pool, adapters: FileRouteAdapters): void {
  const worker = randomUUID();
  let running: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;

  const run = async () => {
    const job = await claimScan(pool, worker);
    if (!job) return;

    try {
      const adapter = getMountAdapter(adapters, job.location_id);
      if (!adapter) throw new Error('External mount is not configured');
      const root = job.phase === 'indexing' ? job.root_identity : await collect(pool, job, worker, adapter);
      if (!root) throw new Error('Missing mount identity');
      await publish(pool, job, worker, adapter, root);
    } catch (error) {
      app.log.warn({ err: error, mountId: job.location_id }, 'Mount scan failed');
      await pool.query(
        `UPDATE fs_mount_scans SET phase = CASE WHEN attempt < 3 THEN 'queued' ELSE 'failed' END,
           next_attempt_at = now() + attempt * interval '10 seconds',
           completed_at = CASE WHEN attempt >= 3 THEN now() END, error_code = 'MOUNT_SCAN_FAILED'
         WHERE id = $1 AND worker_id = $2`,
        [job.id, worker]
      );
    }
  };

  app.addHook('onReady', async () => {
    timer = setInterval(() => {
      running ??= run().catch((err: unknown) => app.log.error({ err }, 'Could not run mount scan'))
        .finally(() => { running = undefined; });
    }, 1000).unref();
  });
  app.addHook('onClose', async () => {
    clearInterval(timer);
    await running;
  });
}
