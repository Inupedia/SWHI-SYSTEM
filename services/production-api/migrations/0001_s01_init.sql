-- S01 Production Management initial schema (isolated swhi_production database)

CREATE TABLE IF NOT EXISTS s01_business_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  platform_business_session_id UUID NOT NULL,
  user_id UUID NOT NULL,
  user_login TEXT NOT NULL,
  user_display_name TEXT NOT NULL,
  user_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  granted_capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_s01_sessions_user ON s01_business_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_s01_sessions_expires ON s01_business_sessions(expires_at);

CREATE TABLE IF NOT EXISTS s01_projects (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  region TEXT NOT NULL,
  basin TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  contract_ref TEXT NOT NULL,
  lead_id TEXT NOT NULL,
  lead_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('进行中', '已关闭')),
  current_stage_id TEXT NOT NULL,
  accessible BOOLEAN NOT NULL DEFAULT true,
  description TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_s01_projects_status ON s01_projects(status);
CREATE INDEX IF NOT EXISTS idx_s01_projects_region ON s01_projects(region);
CREATE INDEX IF NOT EXISTS idx_s01_projects_basin ON s01_projects(basin);
CREATE INDEX IF NOT EXISTS idx_s01_projects_updated ON s01_projects(updated_at DESC);

CREATE TABLE IF NOT EXISTS s01_stages (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES s01_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('进行中', '未开始', '已关闭')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  approved_hours INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_s01_stages_project ON s01_stages(project_id, sort_order);

CREATE TABLE IF NOT EXISTS s01_tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES s01_projects(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL REFERENCES s01_stages(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  discipline TEXT NOT NULL,
  state TEXT NOT NULL,
  role_label TEXT NOT NULL DEFAULT '设计主办',
  assignee_name TEXT NOT NULL DEFAULT '陈文远',
  due_date TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_s01_tasks_project_stage ON s01_tasks(project_id, stage_id);
CREATE INDEX IF NOT EXISTS idx_s01_tasks_state ON s01_tasks(state);

CREATE TABLE IF NOT EXISTS s01_milestones (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES s01_projects(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL REFERENCES s01_stages(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  target_date DATE NOT NULL,
  done BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_s01_milestones_project ON s01_milestones(project_id, target_date);

CREATE TABLE IF NOT EXISTS s01_audit_events (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  outcome TEXT NOT NULL,
  request_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
