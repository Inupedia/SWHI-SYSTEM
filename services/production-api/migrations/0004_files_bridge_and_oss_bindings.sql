-- 0004_files_bridge_and_oss_bindings.sql
-- Bidirectional compatibility mapping between SWHI Files UUID (resourceId, versionId)
-- and legacy Enterprise RuoYi Snowflake ossId, plus business record attachment links.

CREATE TABLE IF NOT EXISTS pm_enterprise_file_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL,
  version_id UUID NOT NULL,
  enterprise_oss_id TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  file_size BIGINT NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL DEFAULT 'synced'
    CHECK (sync_status IN ('pending', 'synced', 'local_only', 'failed')),
  last_error TEXT,
  created_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (resource_id, version_id)
);

CREATE INDEX IF NOT EXISTS idx_pm_ent_file_bindings_oss_id
  ON pm_enterprise_file_bindings (enterprise_oss_id);

CREATE TABLE IF NOT EXISTS pm_business_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_type TEXT NOT NULL,
  business_id TEXT NOT NULL,
  project_id TEXT,
  resource_id UUID NOT NULL,
  version_id UUID,
  revision_mode TEXT NOT NULL CHECK (revision_mode IN ('latest', 'pinned')),
  purpose TEXT NOT NULL CHECK (purpose IN ('reference', 'submission')),
  file_link_id UUID,
  enterprise_oss_id TEXT,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pm_business_attachments_dedup
  ON pm_business_attachments (
    business_type,
    business_id,
    resource_id,
    revision_mode,
    COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

CREATE INDEX IF NOT EXISTS idx_pm_business_attachments_target
  ON pm_business_attachments (business_type, business_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_pm_business_attachments_project
  ON pm_business_attachments (project_id)
  WHERE project_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_prod_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      pm_enterprise_file_bindings,
      pm_business_attachments
    TO swhi_prod_app;
  END IF;
END
$$;
