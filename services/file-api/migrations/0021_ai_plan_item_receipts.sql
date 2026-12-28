-- 0021_ai_plan_item_receipts.sql
-- Per-item transactional idempotency receipts for two-phase AI file mutations (`convert`, `zip`, `unzip`, `organize`)
-- Prevents duplicate file creation when retrying partially-succeeded or unverified plans across retries/instances.

CREATE TABLE IF NOT EXISTS fs_ai_plan_item_receipts (
  plan_id uuid NOT NULL,
  item_key text NOT NULL,
  result_node_id uuid NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, item_key)
);

CREATE INDEX IF NOT EXISTS idx_fs_ai_plan_receipts_created
  ON fs_ai_plan_item_receipts (created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_files_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON fs_ai_plan_item_receipts TO swhi_files_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON fs_ai_plan_item_receipts TO swhi_app;
  END IF;
END $$;
