import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { MountedDirectoryAdapter } from './adapter.js';
import { extractExtension, inferMimeType } from './mime.js';
import { lockFileLocation, subtreeSql, withFileTransaction } from './tree.js';

export async function syncExternalMountToDb(
  pool: Pool,
  locationId: string,
  adapter: MountedDirectoryAdapter
): Promise<{ scanned: number; missing: number; complete: boolean }> {
  return withFileTransaction(pool, async (db) => {
    await lockFileLocation(db, locationId);
    const { entries, complete } = await adapter.scanTree();
    const existing = await db.query<{
      id: string;
      virtual_path: string;
      external_identity: string | null;
      external_fingerprint: string | null;
      parent_id: string | null;
      kind: 'file' | 'folder';
    }>(
      `SELECT id, virtual_path, external_identity, external_fingerprint, parent_id, kind
       FROM fs_nodes WHERE location_id = $1 AND status = 'active'`,
      [locationId]
    );
    const activeByPath = new Map(existing.rows.map((row) => [row.virtual_path, row]));
    const scannedIds = new Map<string, string>();
    let missing = 0;

    for (const entry of entries) {
      const virtualPath = `/${entry.relativePath}`;
      const previous = activeByPath.get(virtualPath);
      activeByPath.delete(virtualPath);
      const parentId = entry.parentRelativePath === null
        ? null
        : scannedIds.get(entry.parentRelativePath)!;
      const isSameEntry = previous?.kind === entry.kind &&
        (previous.external_identity === null
          ? previous.external_fingerprint === entry.fingerprint
          : previous.external_identity === entry.identity);

      if (previous && isSameEntry) {
        scannedIds.set(entry.relativePath, previous.id);
        if (previous.external_identity !== entry.identity ||
            previous.external_fingerprint !== entry.fingerprint || previous.parent_id !== parentId) {
          await db.query(
            `UPDATE fs_nodes SET parent_id = $1, external_identity = $2, external_fingerprint = $3,
                size_bytes = $4, etag = $5, updated_at = now() WHERE id = $6`,
            [parentId, entry.identity, entry.fingerprint, entry.sizeBytes, `"nas-${entry.fingerprint}"`, previous.id]
          );
        }
        continue;
      }

      if (previous) {
        const result = await db.query(
          `${subtreeSql}
           UPDATE fs_nodes SET status = 'missing', updated_at = now()
           WHERE id IN (SELECT id FROM subtree) AND status = 'active'`,
          [previous.id]
        );
        missing += result.rowCount ?? 0;
        for (const virtualPath of activeByPath.keys()) {
          if (virtualPath.startsWith(`/${entry.relativePath}/`)) activeByPath.delete(virtualPath);
        }
      }

      const id = randomUUID();
      scannedIds.set(entry.relativePath, id);
      await db.query(
        `INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path,
           storage_key, external_identity, external_fingerprint, mime_type, extension, size_bytes,
           etag, owner_login, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'system','active')`,
        [id, locationId, parentId, entry.kind, entry.name, virtualPath, entry.relativePath,
          entry.identity, entry.fingerprint, entry.kind === 'file' ? inferMimeType(entry.name) : 'inode/directory',
          entry.kind === 'file' ? extractExtension(entry.name) : '', entry.sizeBytes, `"nas-${entry.fingerprint}"`]
      );
    }

    if (complete && activeByPath.size) {
      const result = await db.query(
        "UPDATE fs_nodes SET status = 'missing', updated_at = now() WHERE id = ANY($1::uuid[])",
        [[...activeByPath.values()].map((row) => row.id)]
      );
      missing += result.rowCount ?? 0;
    }
    return { scanned: entries.length, missing, complete };
  });
}
