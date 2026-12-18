-- 0016_dynamic_storage_and_remote_nas.sql
-- Runtime-switchable managed storage backend settings (wg_oss / s3 / posix)
-- and admin-managed external NAS locations (Synology DSM & SMB) for per-user login.

CREATE TABLE IF NOT EXISTS fs_storage_settings (
  singleton_id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (singleton_id = 1),
  active_backend TEXT NOT NULL CHECK (active_backend IN ('wg_oss', 's3', 'posix')),
  s3_endpoint TEXT,
  s3_bucket TEXT,
  s3_region TEXT,
  s3_access_key_id TEXT,
  s3_secret_ciphertext TEXT,
  s3_secret_iv TEXT,
  s3_secret_tag TEXT,
  s3_force_path_style BOOLEAN NOT NULL DEFAULT true,
  updated_by_user_id UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fs_remote_locations (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 1 AND 80),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  description TEXT NOT NULL DEFAULT '',
  protocol TEXT NOT NULL CHECK (protocol IN ('synology', 'smb')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 50,
  base_url TEXT,
  host TEXT,
  port INT,
  share_name TEXT,
  base_path TEXT NOT NULL DEFAULT '',
  auth_mode TEXT NOT NULL DEFAULT 'per_user' CHECK (auth_mode IN ('per_user', 'guest')),
  default_domain TEXT NOT NULL DEFAULT '',
  created_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fs_remote_locations_sort
  ON fs_remote_locations (enabled, sort_order ASC, id ASC);
