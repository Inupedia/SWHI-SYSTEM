-- 0012_collab_task_idempotency.sql
-- Adds operation_id unique partial index on collab_tasks so Message-to-Task retries
-- never create duplicate tasks across service boundaries.

ALTER TABLE collab_tasks
  ADD COLUMN IF NOT EXISTS operation_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_collab_tasks_operation_id
  ON collab_tasks (operation_id)
  WHERE operation_id IS NOT NULL;
