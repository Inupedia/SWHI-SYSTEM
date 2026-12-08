CREATE INDEX idx_fs_nodes_storage_key ON fs_nodes (storage_key) WHERE storage_key IS NOT NULL;

ALTER TABLE fs_pending_uploads
  ADD COLUMN lease_until TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '1 hour');

CREATE INDEX idx_fs_pending_uploads_lease ON fs_pending_uploads (lease_until);
