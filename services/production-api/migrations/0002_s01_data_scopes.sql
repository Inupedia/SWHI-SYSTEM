-- 0002_s01_data_scopes.sql
-- User-level project/stage/task authorization scopes and platform identity cache for S01 (Fix 1)

CREATE TABLE IF NOT EXISTS s01_platform_users (
  platform_user_id TEXT PRIMARY KEY,
  user_login TEXT NOT NULL,
  user_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_s01_platform_users_login
  ON s01_platform_users (user_login);

CREATE TABLE IF NOT EXISTS s01_project_memberships (
  project_id TEXT NOT NULL REFERENCES s01_projects(id) ON DELETE CASCADE,
  user_login TEXT NOT NULL,
  role_code TEXT NOT NULL,
  stage_id TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_login, role_code)
);

CREATE INDEX IF NOT EXISTS idx_s01_project_memberships_user
  ON s01_project_memberships (user_login, active);

ALTER TABLE s01_tasks
  ADD COLUMN IF NOT EXISTS assignee_login TEXT;

CREATE INDEX IF NOT EXISTS idx_s01_tasks_assignee_state
  ON s01_tasks (assignee_login, state);
