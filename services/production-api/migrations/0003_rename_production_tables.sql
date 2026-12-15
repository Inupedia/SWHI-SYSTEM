-- 0003_rename_production_tables.sql
-- Rename legacy s01_* tables and indexes to pm_* for Production Management.

DO $$
BEGIN
  IF to_regclass('public.s01_business_sessions') IS NOT NULL AND to_regclass('public.pm_business_sessions') IS NULL THEN
    ALTER TABLE s01_business_sessions RENAME TO pm_business_sessions;
  END IF;
  IF to_regclass('public.s01_projects') IS NOT NULL AND to_regclass('public.pm_projects') IS NULL THEN
    ALTER TABLE s01_projects RENAME TO pm_projects;
  END IF;
  IF to_regclass('public.s01_stages') IS NOT NULL AND to_regclass('public.pm_stages') IS NULL THEN
    ALTER TABLE s01_stages RENAME TO pm_stages;
  END IF;
  IF to_regclass('public.s01_tasks') IS NOT NULL AND to_regclass('public.pm_tasks') IS NULL THEN
    ALTER TABLE s01_tasks RENAME TO pm_tasks;
  END IF;
  IF to_regclass('public.s01_milestones') IS NOT NULL AND to_regclass('public.pm_milestones') IS NULL THEN
    ALTER TABLE s01_milestones RENAME TO pm_milestones;
  END IF;
  IF to_regclass('public.s01_audit_events') IS NOT NULL AND to_regclass('public.pm_audit_events') IS NULL THEN
    ALTER TABLE s01_audit_events RENAME TO pm_audit_events;
  END IF;
  IF to_regclass('public.s01_platform_users') IS NOT NULL AND to_regclass('public.pm_platform_users') IS NULL THEN
    ALTER TABLE s01_platform_users RENAME TO pm_platform_users;
  END IF;
  IF to_regclass('public.s01_project_memberships') IS NOT NULL AND to_regclass('public.pm_project_memberships') IS NULL THEN
    ALTER TABLE s01_project_memberships RENAME TO pm_project_memberships;
  END IF;

  IF to_regclass('public.idx_s01_sessions_user') IS NOT NULL AND to_regclass('public.idx_pm_sessions_user') IS NULL THEN
    ALTER INDEX idx_s01_sessions_user RENAME TO idx_pm_sessions_user;
  END IF;
  IF to_regclass('public.idx_s01_sessions_expires') IS NOT NULL AND to_regclass('public.idx_pm_sessions_expires') IS NULL THEN
    ALTER INDEX idx_s01_sessions_expires RENAME TO idx_pm_sessions_expires;
  END IF;
  IF to_regclass('public.idx_s01_projects_status') IS NOT NULL AND to_regclass('public.idx_pm_projects_status') IS NULL THEN
    ALTER INDEX idx_s01_projects_status RENAME TO idx_pm_projects_status;
  END IF;
  IF to_regclass('public.idx_s01_projects_region') IS NOT NULL AND to_regclass('public.idx_pm_projects_region') IS NULL THEN
    ALTER INDEX idx_s01_projects_region RENAME TO idx_pm_projects_region;
  END IF;
  IF to_regclass('public.idx_s01_projects_basin') IS NOT NULL AND to_regclass('public.idx_pm_projects_basin') IS NULL THEN
    ALTER INDEX idx_s01_projects_basin RENAME TO idx_pm_projects_basin;
  END IF;
  IF to_regclass('public.idx_s01_projects_updated') IS NOT NULL AND to_regclass('public.idx_pm_projects_updated') IS NULL THEN
    ALTER INDEX idx_s01_projects_updated RENAME TO idx_pm_projects_updated;
  END IF;
  IF to_regclass('public.idx_s01_stages_project') IS NOT NULL AND to_regclass('public.idx_pm_stages_project') IS NULL THEN
    ALTER INDEX idx_s01_stages_project RENAME TO idx_pm_stages_project;
  END IF;
  IF to_regclass('public.idx_s01_tasks_project_stage') IS NOT NULL AND to_regclass('public.idx_pm_tasks_project_stage') IS NULL THEN
    ALTER INDEX idx_s01_tasks_project_stage RENAME TO idx_pm_tasks_project_stage;
  END IF;
  IF to_regclass('public.idx_s01_tasks_state') IS NOT NULL AND to_regclass('public.idx_pm_tasks_state') IS NULL THEN
    ALTER INDEX idx_s01_tasks_state RENAME TO idx_pm_tasks_state;
  END IF;
  IF to_regclass('public.idx_s01_milestones_project') IS NOT NULL AND to_regclass('public.idx_pm_milestones_project') IS NULL THEN
    ALTER INDEX idx_s01_milestones_project RENAME TO idx_pm_milestones_project;
  END IF;
  IF to_regclass('public.idx_s01_platform_users_login') IS NOT NULL AND to_regclass('public.idx_pm_platform_users_login') IS NULL THEN
    ALTER INDEX idx_s01_platform_users_login RENAME TO idx_pm_platform_users_login;
  END IF;
  IF to_regclass('public.idx_s01_project_memberships_user') IS NOT NULL AND to_regclass('public.idx_pm_project_memberships_user') IS NULL THEN
    ALTER INDEX idx_s01_project_memberships_user RENAME TO idx_pm_project_memberships_user;
  END IF;
  IF to_regclass('public.idx_s01_tasks_assignee_state') IS NOT NULL AND to_regclass('public.idx_pm_tasks_assignee_state') IS NULL THEN
    ALTER INDEX idx_s01_tasks_assignee_state RENAME TO idx_pm_tasks_assignee_state;
  END IF;
END
$$;

UPDATE pm_audit_events
SET action = 'production.auth.redeem_ticket'
WHERE action = 's01.auth.redeem_ticket';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_prod_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      pm_business_sessions,
      pm_projects,
      pm_stages,
      pm_tasks,
      pm_milestones,
      pm_audit_events,
      pm_platform_users,
      pm_project_memberships
    TO swhi_prod_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO swhi_prod_app;
  END IF;
END
$$;
