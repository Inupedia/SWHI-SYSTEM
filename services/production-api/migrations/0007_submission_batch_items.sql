-- 0007_submission_batch_items.sql
-- Models immutable formal submission versions and batch-to-attachment items so historical
-- deliverable revisions remain auditable and reusable across batches.

CREATE TABLE IF NOT EXISTS pm_submission_versions (
  batch_id UUID PRIMARY KEY,
  business_type TEXT NOT NULL,
  business_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_type, business_id, revision)
);

CREATE INDEX IF NOT EXISTS idx_pm_submission_versions_target
  ON pm_submission_versions (business_type, business_id, revision DESC);

CREATE TABLE IF NOT EXISTS pm_submission_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES pm_submission_versions(batch_id) ON DELETE CASCADE,
  attachment_id UUID REFERENCES pm_business_attachments(id) ON DELETE SET NULL,
  resource_id UUID NOT NULL,
  version_id UUID,
  file_link_id UUID,
  purpose TEXT NOT NULL CHECK (purpose IN ('reference', 'submission')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pm_submission_items_batch
  ON pm_submission_items (batch_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_prod_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON pm_submission_versions TO swhi_prod_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON pm_submission_items TO swhi_prod_app;
  END IF;
END
$$$;
