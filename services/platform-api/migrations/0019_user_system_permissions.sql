-- Host/system-scoped fine-grained permissions synced from enterprise menus (e.g. swhi:admin:storage:*).
-- NULL indicates a local-auth account (role-based fallback); an array (including '{}') enforces exact enterprise grants.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS system_permissions TEXT[] DEFAULT NULL;
