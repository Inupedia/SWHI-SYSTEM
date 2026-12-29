-- 0022_fix_ai_plan_item_receipts.sql
-- Aligns fs_ai_plan_item_receipts DDL with services/file-api/src/routes/ai-tools/plan-item-receipts.ts:
--   - result_node_id (NOT NULL) -> created_node_id (nullable for batch organize receipts)
--   - metadata -> result_meta
--   - adds tool_id, actor_user_id, updated_at
--   - revokes cross-database platform role swhi_app privilege (least-privilege DB isolation)

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'fs_ai_plan_item_receipts'
      AND column_name = 'result_node_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'fs_ai_plan_item_receipts'
      AND column_name = 'created_node_id'
  ) THEN
    ALTER TABLE fs_ai_plan_item_receipts RENAME COLUMN result_node_id TO created_node_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'fs_ai_plan_item_receipts'
      AND column_name = 'metadata'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'fs_ai_plan_item_receipts'
      AND column_name = 'result_meta'
  ) THEN
    ALTER TABLE fs_ai_plan_item_receipts RENAME COLUMN metadata TO result_meta;
  END IF;
END $$;

ALTER TABLE fs_ai_plan_item_receipts
  ADD COLUMN IF NOT EXISTS created_node_id uuid,
  ADD COLUMN IF NOT EXISTS result_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS tool_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS actor_user_id uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE fs_ai_plan_item_receipts
  ALTER COLUMN created_node_id DROP NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    REVOKE ALL PRIVILEGES ON TABLE fs_ai_plan_item_receipts FROM swhi_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_files_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE fs_ai_plan_item_receipts TO swhi_files_app;
  END IF;
END $$;
