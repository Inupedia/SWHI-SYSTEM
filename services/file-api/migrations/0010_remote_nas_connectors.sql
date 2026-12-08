-- 0010_remote_nas_connectors.sql
-- Per-user encrypted NAS credentials (AES-256-GCM) and on-demand remote node UUID refs
-- for SMB and Synology FileStation read-only locations.

CREATE TABLE IF NOT EXISTS fs_user_nas_credentials (
  user_id UUID NOT NULL,
  user_login TEXT NOT NULL,
  location_id TEXT NOT NULL,
  username TEXT NOT NULL,
  domain TEXT NOT NULL DEFAULT '',
  secret_ciphertext TEXT NOT NULL,
  secret_iv TEXT NOT NULL,
  secret_tag TEXT NOT NULL,
  key_version INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'auth_failed')),
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, location_id)
);

CREATE INDEX IF NOT EXISTS idx_fs_user_nas_creds_location
  ON fs_user_nas_credentials (location_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS fs_remote_node_refs (
  id UUID PRIMARY KEY,
  location_id TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  parent_id UUID REFERENCES fs_remote_node_refs(id) ON DELETE CASCADE,
  remote_path TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('file', 'folder')),
  name TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  extension TEXT NOT NULL DEFAULT '',
  etag TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (location_id, owner_scope, remote_path)
);

CREATE INDEX IF NOT EXISTS idx_fs_remote_refs_lookup
  ON fs_remote_node_refs (location_id, owner_scope, parent_id);
