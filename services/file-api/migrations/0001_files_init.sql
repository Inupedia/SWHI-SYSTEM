-- 0001_files_init.sql
-- Independent File Service schema (swhi_files isolated DB)
-- Resource-centric VFS metadata, multi-location storage adapters, per-user ACL, shares, favorites & audit.

CREATE TABLE IF NOT EXISTS fs_platform_users (
  platform_user_id TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  user_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fs_platform_users_login
  ON fs_platform_users (user_login);

CREATE TABLE IF NOT EXISTS fs_business_sessions (
  id UUID PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  platform_business_session_id UUID NOT NULL,
  user_id UUID NOT NULL,
  user_login TEXT NOT NULL,
  user_display_name TEXT NOT NULL,
  user_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  granted_capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fs_sessions_token_active
  ON fs_business_sessions (token_hash) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS fs_locations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('personal', 'department', 'project', 'knowledge', 'chat', 'location')),
  mode TEXT NOT NULL CHECK (mode IN ('managed', 'external_ro', 'local_browser')),
  read_only BOOLEAN NOT NULL DEFAULT false,
  adapter_kind TEXT NOT NULL CHECK (adapter_kind IN ('managed_posix', 'mounted_dir_ro')),
  root_path TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fs_space_memberships (
  location_id TEXT NOT NULL REFERENCES fs_locations(id) ON DELETE CASCADE,
  user_login TEXT NOT NULL,
  permission TEXT NOT NULL CHECK (permission IN ('read', 'write', 'admin')),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (location_id, user_login)
);

CREATE INDEX IF NOT EXISTS idx_fs_memberships_user
  ON fs_space_memberships (user_login, active);

CREATE TABLE IF NOT EXISTS fs_nodes (
  id UUID PRIMARY KEY,
  location_id TEXT NOT NULL REFERENCES fs_locations(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES fs_nodes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('file', 'folder')),
  name TEXT NOT NULL,
  virtual_path TEXT NOT NULL,
  storage_key TEXT,
  external_fingerprint TEXT,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  extension TEXT NOT NULL DEFAULT '',
  size_bytes BIGINT NOT NULL DEFAULT 0,
  sha256 TEXT,
  etag TEXT,
  version INT NOT NULL DEFAULT 1,
  owner_login TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trashed', 'missing')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  trashed_at TIMESTAMPTZ,
  last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fs_nodes_browse
  ON fs_nodes (location_id, parent_id, status, kind, name);

CREATE INDEX IF NOT EXISTS idx_fs_nodes_owner_status
  ON fs_nodes (owner_login, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_fs_nodes_vpath
  ON fs_nodes (location_id, virtual_path);

CREATE INDEX IF NOT EXISTS idx_fs_nodes_recent
  ON fs_nodes (last_accessed_at DESC) WHERE status = 'active' AND kind = 'file';

CREATE TABLE IF NOT EXISTS fs_favorites (
  user_login TEXT NOT NULL,
  node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_login, node_id)
);

CREATE TABLE IF NOT EXISTS fs_shares (
  id UUID PRIMARY KEY,
  node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  shared_by_login TEXT NOT NULL,
  shared_with_login TEXT NOT NULL,
  permission TEXT NOT NULL CHECK (permission IN ('read', 'write')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (node_id, shared_with_login)
);

CREATE INDEX IF NOT EXISTS idx_fs_shares_recipient
  ON fs_shares (shared_with_login, created_at DESC);

CREATE TABLE IF NOT EXISTS fs_audit_events (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID,
  actor_login TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  outcome TEXT NOT NULL,
  request_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
