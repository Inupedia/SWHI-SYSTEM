import type { PoolClient } from 'pg';

export interface FileRevision {
  id?: string;
  version: number;
  blob_id?: string | null;
  storage_key: string;
  size_bytes: number | string;
  sha256: string | null;
  etag: string | null;
  mime_type: string;
  retention_state?: 'standard' | 'pending_submission' | 'pinned_submission' | 'archived';
}

export async function appendFileRevision(
  db: PoolClient,
  id: string,
  author: { id: string; login: string },
  revision: Omit<FileRevision, 'version' | 'id' | 'retention_state'>
): Promise<{ version: number; versionId: string }> {
  const {
    rows: [updated],
  } = await db.query<{ version: number }>(
    `UPDATE fs_nodes SET version = version + 1, storage_key = $2, size_bytes = $3, sha256 = $4,
       etag = $5, mime_type = $6, updated_at = now()
     WHERE id = $1 AND kind = 'file' AND status = 'active' RETURNING version`,
    [id, revision.storage_key, revision.size_bytes, revision.sha256, revision.etag, revision.mime_type]
  );
  if (!updated) throw new Error('File version destination no longer available');

  const {
    rows: [inserted],
  } = await db.query<{ id: string }>(
    `INSERT INTO fs_file_versions
       (node_id, version, blob_id, storage_key, size_bytes, sha256, etag, mime_type, author_login, author_user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING id`,
    [
      id,
      updated.version,
      revision.blob_id ?? null,
      revision.storage_key,
      revision.size_bytes,
      revision.sha256,
      revision.etag,
      revision.mime_type,
      author.login,
      author.id,
    ]
  );
  return { version: updated.version, versionId: inserted?.id ?? '' };
}
