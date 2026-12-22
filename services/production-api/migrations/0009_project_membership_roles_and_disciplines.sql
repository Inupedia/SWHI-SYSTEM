-- 0009_project_membership_roles_and_disciplines.sql
-- Formalize UUID user_id, discipline, scope_level, and updated_at on pm_project_memberships for ReBAC file space sync.

ALTER TABLE pm_project_memberships
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS discipline TEXT,
  ADD COLUMN IF NOT EXISTS scope_level TEXT NOT NULL DEFAULT 'project',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_pm_project_memberships_project_login
  ON pm_project_memberships (project_id, user_login)
  WHERE role_code IN ('project_lead', 'lead', 'member');

CREATE INDEX IF NOT EXISTS idx_pm_project_memberships_user_id
  ON pm_project_memberships (user_id, active)
  WHERE user_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_prod_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON pm_project_memberships TO swhi_prod_app;
  END IF;
END $$;
