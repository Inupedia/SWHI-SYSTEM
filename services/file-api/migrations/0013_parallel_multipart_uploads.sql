-- 0013_parallel_multipart_uploads.sql
-- Upgrade resumable uploads to support parallel multipart streaming (up to 5 GiB+ & 0-byte files),
-- add per-part tracking table fs_upload_parts, and add Keyset Cursor composite indexes for
-- 10,000+ item directories.

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'fs_resumable_uploads'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* 'size_bytes\s*>\s*0'
  LOOP
    EXECUTE format('ALTER TABLE fs_resumable_uploads DROP CONSTRAINT %I', c.conname);
  END LOOP;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'fs_resumable_uploads'::regclass
      AND conname = 'fs_resumable_uploads_size_bytes_check'
  ) THEN
    ALTER TABLE fs_resumable_uploads
      ADD CONSTRAINT fs_resumable_uploads_size_bytes_check CHECK (size_bytes >= 0);
  END IF;
END
$$;

ALTER TABLE fs_resumable_uploads
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'sequential'
    CHECK (mode IN ('sequential', 'multipart')),
  ADD COLUMN IF NOT EXISTS part_size INT,
  ADD COLUMN IF NOT EXISTS max_concurrency INT,
  ADD COLUMN IF NOT EXISTS conflict_policy TEXT NOT NULL DEFAULT 'ask'
    CHECK (conflict_policy IN ('ask', 'keepBoth', 'skip', 'replace')),
  ADD COLUMN IF NOT EXISTS expected_etag TEXT,
  ADD COLUMN IF NOT EXISTS storage_upload_id TEXT,
  ADD COLUMN IF NOT EXISTS storage_key TEXT;

CREATE TABLE IF NOT EXISTS fs_upload_parts (
  upload_id UUID NOT NULL REFERENCES fs_resumable_uploads(id) ON DELETE CASCADE,
  part_index INT NOT NULL CHECK (part_index >= 0),
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  sha256 TEXT NOT NULL,
  etag TEXT,
  temp_key TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (upload_id, part_index)
);

CREATE INDEX IF NOT EXISTS idx_fs_upload_parts_upload_id
  ON fs_upload_parts (upload_id, part_index);

-- Composite indexes for Keyset Cursor pagination on 10,000+ item directories.
-- Covers both general status filtering and exact ORDER BY directions used by GET /api/v1/nodes.
CREATE INDEX IF NOT EXISTS idx_fs_nodes_browse_keyset_status
  ON fs_nodes (location_id, parent_id, status, kind DESC, name ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_fs_nodes_browse_keyset_name
  ON fs_nodes (location_id, parent_id, kind DESC, name ASC, id ASC)
  WHERE status IN ('active', 'missing');

CREATE INDEX IF NOT EXISTS idx_fs_nodes_browse_keyset_updated
  ON fs_nodes (location_id, parent_id, kind DESC, updated_at DESC, name ASC, id ASC)
  WHERE status IN ('active', 'missing');

CREATE INDEX IF NOT EXISTS idx_fs_nodes_browse_keyset_size
  ON fs_nodes (location_id, parent_id, kind DESC, size_bytes DESC, name ASC, id ASC)
  WHERE status IN ('active', 'missing');
