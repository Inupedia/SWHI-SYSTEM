-- 0017_rebac_grants_and_constraints.sql
-- ReBAC principal memberships, department hierarchy, unified fs_grants (replacing fs_shares &
-- fs_resource_links.authorized_*), resource security policy constraints, and blob sha256 index.

-- 1. Actor security & watermark identity attributes on fs_platform_users
ALTER TABLE fs_platform_users
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS employee_no TEXT,
  ADD COLUMN IF NOT EXISTS dept_id TEXT,
  ADD COLUMN IF NOT EXISTS clearance_level TEXT NOT NULL DEFAULT 'controlled'
    CHECK (clearance_level IN ('public', 'internal', 'controlled'));

-- 2. Department hierarchy mirror & department space root mapping
CREATE TABLE IF NOT EXISTS fs_departments (
  dept_id TEXT PRIMARY KEY CHECK (char_length(dept_id) BETWEEN 1 AND 128),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  parent_id TEXT REFERENCES fs_departments(dept_id) ON DELETE SET NULL,
  location_id TEXT REFERENCES fs_locations(id) ON DELETE SET NULL,
  root_node_id UUID REFERENCES fs_nodes(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fs_departments_parent
  ON fs_departments (parent_id)
  WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_departments_root_node
  ON fs_departments (root_node_id)
  WHERE root_node_id IS NOT NULL;

-- 3. Local ReBAC tuple mirror synced from platform-api, production-api, and message-api
CREATE TABLE IF NOT EXISTS fs_principal_members (
  principal_type TEXT NOT NULL CHECK (
    principal_type IN ('dept', 'dept_lead', 'project_role', 'conversation', 'org_role')
  ),
  principal_id TEXT NOT NULL CHECK (char_length(principal_id) BETWEEN 1 AND 192),
  user_id UUID NOT NULL,
  visible_from_seq BIGINT NOT NULL DEFAULT 0,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_to TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (principal_type, principal_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_fs_principal_members_active_user
  ON fs_principal_members (user_id, principal_type, principal_id)
  WHERE valid_to IS NULL;

CREATE INDEX IF NOT EXISTS idx_fs_principal_members_principal
  ON fs_principal_members (principal_type, principal_id)
  WHERE valid_to IS NULL;

-- 4. Expand fs_node_acls.principal_type to cover dept, dept_lead, project_role, and org_role
ALTER TABLE fs_node_acls
  DROP CONSTRAINT IF EXISTS fs_node_acls_principal_type_check;

ALTER TABLE fs_node_acls
  ADD CONSTRAINT fs_node_acls_principal_type_check
  CHECK (principal_type IN ('user', 'role', 'org_role', 'dept', 'dept_lead', 'project_role'));

-- 5. Resource Mandatory Access Control (MAC) constraints & sha256 dedup index
ALTER TABLE fs_nodes
  ADD COLUMN IF NOT EXISTS sensitivity_level TEXT NOT NULL DEFAULT 'internal'
    CHECK (sensitivity_level IN ('public', 'internal', 'controlled')),
  ADD COLUMN IF NOT EXISTS no_external_share BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_access_tier TEXT NOT NULL DEFAULT 'full'
    CHECK (max_access_tier IN ('full', 'download_watermarked', 'preview_only', 'preview_only_timed'));

CREATE INDEX IF NOT EXISTS idx_fs_file_versions_sha256
  ON fs_file_versions (sha256)
  WHERE sha256 IS NOT NULL;

-- Scope active sibling uniqueness by owner for both 'personal' and 'chat' spaces
CREATE OR REPLACE FUNCTION fs_validate_hierarchy() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  node fs_nodes%ROWTYPE;
  space_category text;
  destination_adapter text;
  owner_scoped boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND
      ROW(NEW.location_id, NEW.parent_id, NEW.owner_login, NEW.owner_user_id, NEW.kind, NEW.name, NEW.status)
      IS NOT DISTINCT FROM
      ROW(OLD.location_id, OLD.parent_id, OLD.owner_login, OLD.owner_user_id, OLD.kind, OLD.name, OLD.status) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO node FROM fs_nodes WHERE id = NEW.id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT category, adapter_kind INTO STRICT space_category, destination_adapter
  FROM fs_locations WHERE id = node.location_id FOR UPDATE;
  owner_scoped := space_category IN ('personal', 'chat');

  IF TG_OP = 'UPDATE' THEN
    IF node.kind <> OLD.kind OR (
      owner_scoped AND node.location_id = OLD.location_id AND (
        (OLD.owner_user_id IS NOT NULL AND node.owner_user_id IS DISTINCT FROM OLD.owner_user_id)
        OR (OLD.owner_user_id IS NULL AND node.owner_login <> OLD.owner_login)
      )
    ) THEN
      RAISE check_violation USING MESSAGE = 'Cannot change file type or personal scope in place';
    END IF;
    IF node.location_id <> OLD.location_id AND (
      destination_adapter <> 'managed_posix' OR NOT EXISTS (
        SELECT 1 FROM fs_locations WHERE id = OLD.location_id AND adapter_kind = 'managed_posix'
      )
    ) THEN
      RAISE check_violation USING MESSAGE = 'Only managed subtrees can be moved between spaces';
    END IF;
    IF EXISTS (
      SELECT 1 FROM fs_nodes child WHERE child.parent_id = node.id
        AND (
          child.location_id <> node.location_id
          OR (
            owner_scoped AND NOT (
              (child.owner_user_id IS NOT NULL AND node.owner_user_id IS NOT NULL AND child.owner_user_id = node.owner_user_id)
              OR ((child.owner_user_id IS NULL OR node.owner_user_id IS NULL) AND child.owner_login = node.owner_login)
            )
          )
        )
    ) THEN
      RAISE check_violation USING MESSAGE = 'A folder and its children must move together';
    END IF;
  END IF;

  IF node.parent_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM fs_nodes p WHERE p.id = node.parent_id AND p.kind = 'folder'
        AND p.location_id = node.location_id
        AND (
          NOT owner_scoped
          OR (p.owner_user_id IS NOT NULL AND node.owner_user_id IS NOT NULL AND p.owner_user_id = node.owner_user_id)
          OR ((p.owner_user_id IS NULL OR node.owner_user_id IS NULL) AND p.owner_login = node.owner_login)
        )
    ) THEN
      RAISE check_violation USING MESSAGE = 'Parent must be a folder in the same file scope';
    END IF;
    IF EXISTS (
      WITH RECURSIVE ancestors AS (
        SELECT id, parent_id FROM fs_nodes WHERE id = node.parent_id
        UNION
        SELECT n.id, n.parent_id FROM fs_nodes n JOIN ancestors a ON n.id = a.parent_id
      )
      SELECT 1 FROM ancestors WHERE id = node.id
    ) THEN
      RAISE check_violation USING MESSAGE = 'File hierarchy cannot contain a cycle';
    END IF;
  END IF;

  IF node.status = 'active' AND EXISTS (
    SELECT 1 FROM fs_nodes sibling
    WHERE sibling.location_id = node.location_id
      AND sibling.parent_id IS NOT DISTINCT FROM node.parent_id
      AND sibling.name = node.name
      AND sibling.status = 'active'
      AND sibling.id <> node.id
      AND (
        NOT owner_scoped
        OR (sibling.owner_user_id IS NOT NULL AND node.owner_user_id IS NOT NULL AND sibling.owner_user_id = node.owner_user_id)
        OR ((sibling.owner_user_id IS NULL OR node.owner_user_id IS NULL) AND sibling.owner_login = node.owner_login)
      )
  ) THEN
    RAISE unique_violation USING MESSAGE = 'An active sibling already has that name',
      CONSTRAINT = 'fs_nodes_active_sibling_name';
  END IF;
  RETURN NULL;
END
$$;

-- 6. Unified contextual Grant table (shares, chat attachments, submissions, reviews, deliveries)
CREATE TABLE IF NOT EXISTS fs_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  version_id UUID REFERENCES fs_file_versions(id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL CHECK (
    subject_type IN ('user', 'role', 'org_role', 'dept', 'dept_lead', 'project_role', 'conversation')
  ),
  subject_id TEXT NOT NULL CHECK (char_length(subject_id) BETWEEN 1 AND 192),
  actions TEXT[] NOT NULL CHECK (cardinality(actions) > 0),
  access_tier TEXT NOT NULL DEFAULT 'full' CHECK (
    access_tier IN ('full', 'download_watermarked', 'preview_only', 'preview_only_timed')
  ),
  watermark BOOLEAN NOT NULL DEFAULT false,
  source_type TEXT NOT NULL CHECK (
    source_type IN ('share', 'message', 'submission', 'review', 'delivery')
  ),
  source_id TEXT NOT NULL CHECK (char_length(source_id) BETWEEN 1 AND 192),
  source_seq BIGINT,
  project_id TEXT,
  granted_by_user_id UUID NOT NULL,
  granted_by_login TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by_user_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_grants_active_dedup
  ON fs_grants (
    resource_id,
    COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid),
    subject_type,
    subject_id,
    source_type,
    source_id
  )
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_fs_grants_subject_active
  ON fs_grants (subject_type, subject_id, granted_at DESC)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_fs_grants_resource_active
  ON fs_grants (resource_id, granted_at DESC)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_fs_grants_source_active
  ON fs_grants (source_type, source_id)
  WHERE revoked_at IS NULL;

-- 7. Migrate legacy fs_shares & fs_resource_links.authorized_* into fs_grants, then prune legacy schema
DO $$
BEGIN
  IF to_regclass('public.fs_shares') IS NOT NULL THEN
    INSERT INTO fs_grants (
      id, resource_id, version_id, subject_type, subject_id, actions,
      access_tier, watermark, source_type, source_id,
      granted_by_user_id, granted_by_login, granted_at, metadata
    )
    SELECT
      s.id,
      s.node_id,
      NULL,
      'user',
      s.recipient_user_id::text,
      ARRAY['preview', 'download']::text[],
      'full',
      false,
      'share',
      s.id::text,
      COALESCE(s.shared_by_user_id, s.recipient_user_id),
      s.shared_by_login,
      s.created_at,
      jsonb_build_object('sharedWithLogin', s.shared_with_login)
    FROM fs_shares s
    JOIN fs_nodes n ON n.id = s.node_id
    WHERE s.recipient_user_id IS NOT NULL
      AND s.permission = 'read'
    ON CONFLICT DO NOTHING;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'fs_resource_links' AND column_name = 'authorized_user_ids'
  ) THEN
    INSERT INTO fs_grants (
      resource_id, version_id, subject_type, subject_id, actions,
      access_tier, watermark, source_type, source_id, project_id,
      granted_by_user_id, granted_by_login, granted_at
    )
    SELECT
      rl.node_id,
      rl.version_id,
      'user',
      uid::text,
      ARRAY['preview', 'download']::text[],
      'full',
      false,
      'submission',
      rl.id::text,
      rl.project_id,
      rl.created_by_user_id,
      COALESCE(
        (SELECT u.user_login FROM fs_platform_users u WHERE u.platform_user_id = rl.created_by_user_id::text LIMIT 1),
        'system'
      ),
      rl.created_at
    FROM fs_resource_links rl,
    LATERAL unnest(rl.authorized_user_ids) AS uid
    ON CONFLICT DO NOTHING;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'fs_resource_links' AND column_name = 'authorized_roles'
  ) THEN
    INSERT INTO fs_grants (
      resource_id, version_id, subject_type, subject_id, actions,
      access_tier, watermark, source_type, source_id, project_id,
      granted_by_user_id, granted_by_login, granted_at
    )
    SELECT
      rl.node_id,
      rl.version_id,
      'role',
      role_code,
      ARRAY['preview', 'download']::text[],
      'full',
      false,
      'submission',
      rl.id::text,
      rl.project_id,
      rl.created_by_user_id,
      COALESCE(
        (SELECT u.user_login FROM fs_platform_users u WHERE u.platform_user_id = rl.created_by_user_id::text LIMIT 1),
        'system'
      ),
      rl.created_at
    FROM fs_resource_links rl,
    LATERAL unnest(rl.authorized_roles) AS role_code
    WHERE char_length(trim(role_code)) > 0
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

DROP VIEW IF EXISTS fs_readable_shares;
DROP TABLE IF EXISTS fs_shares;

ALTER TABLE fs_resource_links
  DROP COLUMN IF EXISTS authorized_user_ids,
  DROP COLUMN IF EXISTS authorized_roles;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_files_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON fs_departments, fs_principal_members, fs_grants TO swhi_files_app;
  END IF;
END $$;
