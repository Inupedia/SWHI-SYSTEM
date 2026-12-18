-- 0014_engineering_collab_lifecycle.sql
-- ADR-025: Engineering collaboration lifecycle for SWHI Files:
--   1. Decoupled 3-stage submission holds (pending_submission -> pinned_submission / released / expired)
--   2. Business-authorized recipient metadata on fs_resource_links for trashed formal submission access
--   3. Directory-level ACL & inheritance (fs_nodes.acl_inherit + fs_node_acls)
--   4. CAD/WPS collaborative exclusive edit locks (fs_edit_locks)
--   5. PostgreSQL Transactional Outbox & durable consumer cursors (fs_event_outbox + fs_event_consumer_cursors)
--   6. Engineering version dependency graph & upstream impact tracking (fs_version_dependencies)

-- ---------------------------------------------------------------------------
-- 1. Submission retention lifecycle: allow 'pending_submission' + fs_submission_holds
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  con_name TEXT;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'fs_file_versions'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%retention_state%'
  LOOP
    EXECUTE format('ALTER TABLE fs_file_versions DROP CONSTRAINT %I', con_name);
  END LOOP;
END
$$;

ALTER TABLE fs_file_versions
  ADD CONSTRAINT fs_file_versions_retention_state_check
  CHECK (retention_state IN ('standard', 'pending_submission', 'pinned_submission', 'archived'));

CREATE TABLE IF NOT EXISTS fs_submission_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE RESTRICT,
  version_id UUID NOT NULL REFERENCES fs_file_versions(id) ON DELETE RESTRICT,
  actor_user_id UUID NOT NULL,
  intent_session_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'released', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 minutes',
  confirmed_link_id UUID REFERENCES fs_resource_links(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fs_submission_holds_version_status
  ON fs_submission_holds (version_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_fs_submission_holds_pending_expiry
  ON fs_submission_holds (expires_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_fs_submission_holds_node
  ON fs_submission_holds (node_id, status);

-- ---------------------------------------------------------------------------
-- 2. Explicit business authorization scope on fs_resource_links
-- ---------------------------------------------------------------------------

ALTER TABLE fs_resource_links
  ADD COLUMN IF NOT EXISTS authorized_user_ids UUID[] NOT NULL DEFAULT '{}'::uuid[];

ALTER TABLE fs_resource_links
  ADD COLUMN IF NOT EXISTS authorized_roles TEXT[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE fs_resource_links
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- 3. Directory-level ACL & permission inheritance
-- ---------------------------------------------------------------------------

ALTER TABLE fs_nodes
  ADD COLUMN IF NOT EXISTS acl_inherit BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS fs_node_acls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  principal_type TEXT NOT NULL CHECK (principal_type IN ('user', 'role')),
  principal_id TEXT NOT NULL,
  effect TEXT NOT NULL CHECK (effect IN ('allow', 'deny')),
  actions TEXT[] NOT NULL CHECK (cardinality(actions) > 0),
  inherit BOOLEAN NOT NULL DEFAULT true,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (node_id, principal_type, principal_id, effect)
);

CREATE INDEX IF NOT EXISTS idx_fs_node_acls_node
  ON fs_node_acls (node_id);

CREATE INDEX IF NOT EXISTS idx_fs_node_acls_principal
  ON fs_node_acls (principal_type, principal_id);

-- ---------------------------------------------------------------------------
-- 4. Collaborative CAD/WPS exclusive edit locks
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fs_edit_locks (
  node_id UUID PRIMARY KEY REFERENCES fs_nodes(id) ON DELETE CASCADE,
  lock_token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  holder_user_id UUID NOT NULL,
  holder_login TEXT NOT NULL,
  holder_display_name TEXT NOT NULL DEFAULT '',
  client_app TEXT NOT NULL DEFAULT 'files.workspace',
  client_host TEXT,
  base_version_id UUID REFERENCES fs_file_versions(id) ON DELETE SET NULL,
  base_etag TEXT,
  reason TEXT NOT NULL DEFAULT '',
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  renewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fs_edit_locks_expires
  ON fs_edit_locks (expires_at);

CREATE INDEX IF NOT EXISTS idx_fs_edit_locks_holder
  ON fs_edit_locks (holder_user_id);

-- ---------------------------------------------------------------------------
-- 5. PostgreSQL Transactional Outbox & durable consumer cursors
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fs_event_outbox (
  seq BIGSERIAL PRIMARY KEY,
  event_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  location_id TEXT NOT NULL,
  parent_id UUID,
  node_id UUID,
  version_id UUID,
  action TEXT NOT NULL,
  actor_user_id UUID,
  visibility JSONB NOT NULL DEFAULT '{}'::jsonb,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  dispatched_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_fs_event_outbox_undispatched
  ON fs_event_outbox (seq)
  WHERE dispatched_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_fs_event_outbox_type_seq
  ON fs_event_outbox (event_type, seq);

CREATE INDEX IF NOT EXISTS idx_fs_event_outbox_location_seq
  ON fs_event_outbox (location_id, seq);

CREATE TABLE IF NOT EXISTS fs_event_consumer_cursors (
  consumer_id TEXT PRIMARY KEY,
  last_seq BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 6. Engineering version dependency graph & upstream impact tracking
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fs_version_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upstream_node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE RESTRICT,
  upstream_version_id UUID NOT NULL REFERENCES fs_file_versions(id) ON DELETE RESTRICT,
  downstream_node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  downstream_version_id UUID REFERENCES fs_file_versions(id) ON DELETE SET NULL,
  relation_type TEXT NOT NULL DEFAULT 'design_input'
    CHECK (relation_type IN ('design_input', 'reference', 'derived_from', 'supersedes')),
  downstream_discipline TEXT,
  owner_user_id UUID NOT NULL,
  owner_login TEXT NOT NULL,
  project_id TEXT,
  review_required BOOLEAN NOT NULL DEFAULT true,
  review_status TEXT NOT NULL DEFAULT 'current'
    CHECK (review_status IN ('current', 'review_needed', 'verified_valid', 'updated')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (upstream_version_id, downstream_node_id, relation_type)
);

CREATE INDEX IF NOT EXISTS idx_fs_version_deps_upstream_node
  ON fs_version_dependencies (upstream_node_id, review_status);

CREATE INDEX IF NOT EXISTS idx_fs_version_deps_upstream_version
  ON fs_version_dependencies (upstream_version_id);

CREATE INDEX IF NOT EXISTS idx_fs_version_deps_downstream_node
  ON fs_version_dependencies (downstream_node_id);
