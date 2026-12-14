-- App-scoped fine-grained business permissions synced from enterprise menus
-- or granted locally per (user_id, app_id).
ALTER TABLE app_grants
  ADD COLUMN IF NOT EXISTS granted_permissions TEXT[] NOT NULL DEFAULT '{}';
