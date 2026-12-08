import type { PoolClient } from 'pg';

export interface FileRevision {
  version: number;
  storage_key: string;
  size_bytes: number | string;
  sha256: string | null;
  etag: string | null;
  mime_type: string;
}

export async function appendFileRevision(
  db: PoolClient, id: string, authorLogin: string, revision: Omit<FileRevision, 'version'>
): Promise<number> {
  const { rows: [updated] } = await db.query<{ version: number }>(
    `UPDATE fs_nodes SET version = version + 1, storage_key = $2, size_bytes = $3, sha256 = $4,
       etag = $5, mime_type = $6, updated_at = now()
     WHERE id = $1 AND kind = 'file' AND status = 'active' RETURNING version`,
    [id, revision.storage_key, revision.size_bytes, revision.sha256, revision.etag, revision.mime_type]
  );
  if (!updated) throw new Error('File version destination no longer available');

  await db.query(
    `INSERT INTO fs_file_versions (node_id, version, storage_key, size_bytes, sha256, etag, mime_type, author_login)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, updated.version, revision.storage_key, revision.size_bytes, revision.sha256,
      revision.etag, revision.mime_type, authorLogin]
  );
  return updated.version;
}
