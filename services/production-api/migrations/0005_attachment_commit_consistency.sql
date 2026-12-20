-- 0005_attachment_commit_consistency.sql
-- Adds explicit commit lifecycle state, idempotency key, hold tracking, and retry/reconciliation
-- metadata to pm_business_attachments so partial File API failures never silently appear committed.

ALTER TABLE pm_business_attachments
  ADD COLUMN IF NOT EXISTS commit_status TEXT NOT NULL DEFAULT 'committed'
    CHECK (commit_status IN ('pending', 'committed', 'failed', 'deleting')),
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS hold_id UUID,
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS committed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE pm_business_attachments
SET committed_at = COALESCE(committed_at, created_at)
WHERE commit_status = 'committed' AND committed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_pm_business_attachments_reconcile
  ON pm_business_attachments (commit_status, updated_at ASC)
  WHERE commit_status IN ('pending', 'failed', 'deleting');

CREATE INDEX IF NOT EXISTS idx_pm_business_attachments_idempotency
  ON pm_business_attachments (business_type, business_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
