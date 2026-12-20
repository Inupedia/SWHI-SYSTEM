-- 0006_submission_batches.sql
-- Adds submission batch tracking and active batch pointer with optimistic revision
-- so failed replacement commits never tear down previously committed deliverables.

ALTER TABLE pm_business_attachments
  ADD COLUMN IF NOT EXISTS batch_id UUID;

CREATE INDEX IF NOT EXISTS idx_pm_business_attachments_batch
  ON pm_business_attachments (business_type, business_id, batch_id)
  WHERE batch_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pm_submission_batches (
  business_type TEXT NOT NULL,
  business_id TEXT NOT NULL,
  active_batch_id UUID NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_by_user_id UUID NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (business_type, business_id)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_prod_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON pm_submission_batches TO swhi_prod_app;
  END IF;
END
$$;
