-- 0028_enterprise_org_roles_sync.sql
-- Persist upstream enterprise role keys on users so Launch Ticket redemption can sync
-- department & org_role memberships directly to downstream services (such as file-api ReBAC).

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS enterprise_roles TEXT[] NOT NULL DEFAULT '{}'::text[];
