-- 0016_department_leads_and_clearance.sql
-- Department leads, hierarchy lookup index, and user employee badge + clearance attributes for ReBAC & MAC.

ALTER TABLE directory_departments
  ADD COLUMN IF NOT EXISTS leader_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_directory_departments_parent
  ON directory_departments (auth_realm, parent_id)
  WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_directory_departments_leader
  ON directory_departments (leader_user_id)
  WHERE leader_user_id IS NOT NULL;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS employee_no TEXT,
  ADD COLUMN IF NOT EXISTS clearance_level TEXT NOT NULL DEFAULT 'controlled'
    CHECK (clearance_level IN ('public', 'internal', 'controlled'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON directory_departments TO swhi_app;
  END IF;
END $$;
