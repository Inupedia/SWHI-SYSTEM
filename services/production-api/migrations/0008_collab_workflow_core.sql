-- 0008_collab_workflow_core.sql
-- Adds collaborative design workflow tables and cross-app link pointers (Files & Message)
-- to swhi_production for real end-to-end PM -> Files -> Message workflow execution.

ALTER TABLE pm_projects
  ADD COLUMN IF NOT EXISTS enterprise_project_id TEXT,
  ADD COLUMN IF NOT EXISTS conversation_id UUID,
  ADD COLUMN IF NOT EXISTS file_space_root_id UUID,
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID;

CREATE INDEX IF NOT EXISTS idx_pm_projects_enterprise
  ON pm_projects (enterprise_project_id)
  WHERE enterprise_project_id IS NOT NULL;

ALTER TABLE pm_tasks
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS designer_user_id UUID,
  ADD COLUMN IF NOT EXISTS checker_user_id UUID,
  ADD COLUMN IF NOT EXISTS checker_name TEXT,
  ADD COLUMN IF NOT EXISTS reviewer_user_id UUID,
  ADD COLUMN IF NOT EXISTS reviewer_name TEXT,
  ADD COLUMN IF NOT EXISTS current_submission_batch_id UUID,
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS pm_task_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id TEXT NOT NULL REFERENCES pm_tasks(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES pm_projects(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL REFERENCES pm_stages(id) ON DELETE CASCADE,
  round INTEGER NOT NULL DEFAULT 1,
  action TEXT NOT NULL CHECK (action IN ('submit', 'check_pass', 'check_reject', 'review_pass', 'review_reject')),
  actor_user_id UUID NOT NULL,
  actor_name TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  batch_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pm_task_reviews_task
  ON pm_task_reviews (task_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pm_handoffs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL REFERENCES pm_projects(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL REFERENCES pm_stages(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  from_discipline TEXT NOT NULL,
  to_discipline TEXT NOT NULL,
  sender_user_id UUID NOT NULL,
  sender_name TEXT NOT NULL,
  receiver_user_id UUID,
  receiver_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'accepted', 'rejected')),
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  batch_id UUID,
  decision_note TEXT NOT NULL DEFAULT '',
  decided_by_user_id UUID,
  decided_by_name TEXT,
  decided_at TIMESTAMPTZ,
  conversation_id UUID,
  message_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pm_handoffs_project_stage
  ON pm_handoffs (project_id, stage_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pm_delivery_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL REFERENCES pm_projects(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL REFERENCES pm_stages(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'archived' CHECK (status IN ('draft', 'archived')),
  task_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by_user_id UUID NOT NULL,
  created_by_name TEXT NOT NULL,
  archived_at TIMESTAMPTZ,
  conversation_id UUID,
  message_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pm_delivery_batches_project_stage
  ON pm_delivery_batches (project_id, stage_id, created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_prod_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      pm_task_reviews,
      pm_handoffs,
      pm_delivery_batches
    TO swhi_prod_app;
  END IF;
END
$$;
