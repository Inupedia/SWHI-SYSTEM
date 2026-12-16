-- 0012_references_versions_and_links.sql
-- Add unguessable UUID versionId, author_user_id, and retention_state to fs_file_versions,
-- plus business resource link registry fs_resource_links with ON DELETE RESTRICT protection.

ALTER TABLE fs_file_versions
  ADD COLUMN IF NOT EXISTS id UUID NOT NULL DEFAULT gen_random_uuid();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fs_file_versions_id_key'
  ) THEN
    ALTER TABLE fs_file_versions ADD CONSTRAINT fs_file_versions_id_key UNIQUE (id);
  END IF;
END
$$;

ALTER TABLE fs_file_versions
  ADD COLUMN IF NOT EXISTS author_user_id UUID;

ALTER TABLE fs_file_versions
  ADD COLUMN IF NOT EXISTS retention_state TEXT NOT NULL DEFAULT 'standard'
  CHECK (retention_state IN ('standard', 'pinned_submission', 'archived'));

-- Safely backfill fs_file_versions.author_user_id using unambiguous identity mappings
WITH known_identities AS (
  SELECT user_login, platform_user_id::uuid AS user_id
  FROM fs_platform_users
  WHERE platform_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  UNION
  SELECT user_login, user_id
  FROM fs_business_sessions
),
unique_login_map AS (
  SELECT user_login, min(user_id::text)::uuid AS user_id
  FROM known_identities
  GROUP BY user_login
  HAVING count(DISTINCT user_id) = 1
)
UPDATE fs_file_versions v
SET author_user_id = COALESCE(
  (SELECT n.owner_user_id FROM fs_nodes n WHERE n.id = v.node_id AND n.owner_login = v.author_login),
  u.user_id
)
FROM unique_login_map u
WHERE v.author_user_id IS NULL
  AND v.author_login = u.user_login;

CREATE INDEX IF NOT EXISTS idx_fs_file_versions_node_retention
  ON fs_file_versions (node_id, retention_state);

CREATE INDEX IF NOT EXISTS idx_fs_file_versions_protected_storage_key
  ON fs_file_versions (storage_key)
  WHERE retention_state <> 'standard';

-- Update initial version trigger so new files record author_user_id alongside author_login
CREATE OR REPLACE FUNCTION fs_record_initial_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind = 'file' AND NEW.storage_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM fs_locations WHERE id = NEW.location_id AND adapter_kind = 'managed_posix'
  ) THEN
    INSERT INTO fs_file_versions
      (node_id, version, storage_key, size_bytes, sha256, etag, mime_type, author_login, author_user_id, created_at)
    VALUES (
      NEW.id,
      NEW.version,
      NEW.storage_key,
      NEW.size_bytes,
      NEW.sha256,
      NEW.etag,
      NEW.mime_type,
      NEW.owner_login,
      NEW.owner_user_id,
      NEW.created_at
    );
  END IF;
  RETURN NEW;
END
$$;

-- Business resource links (deleting a link never deletes the underlying file node/version)
CREATE TABLE IF NOT EXISTS fs_resource_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE RESTRICT,
  version_id UUID REFERENCES fs_file_versions(id) ON DELETE RESTRICT,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  project_id TEXT,
  purpose TEXT NOT NULL CHECK (purpose IN ('reference', 'submission')),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_resource_links_dedup
  ON fs_resource_links (
    node_id,
    COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid),
    target_type,
    target_id
  );

CREATE INDEX IF NOT EXISTS idx_fs_resource_links_node
  ON fs_resource_links (node_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fs_resource_links_version
  ON fs_resource_links (version_id)
  WHERE version_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_resource_links_target
  ON fs_resource_links (target_type, target_id);
