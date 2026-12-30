-- 0024_datahub_peer_space.sql
-- Elevate "数据中台" (space.datahub) to a first-class peer VFS Space alongside "项目空间" (space.project)
-- in the left navigation bar, controlled by upstream menu permissions (files:datahub:view / write / manage)
-- and bound directly to the dedicated datahub MinIO bucket.

DO $$
DECLARE
  con_name TEXT;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'fs_locations'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%category%'
  LOOP
    EXECUTE format('ALTER TABLE fs_locations DROP CONSTRAINT %I', con_name);
  END LOOP;
END
$$;

ALTER TABLE fs_locations
  ADD CONSTRAINT fs_locations_category_check
  CHECK (category IN ('personal', 'department', 'project', 'datahub', 'knowledge', 'chat', 'location'));

INSERT INTO fs_locations (
  id, name, category, mode, read_only, adapter_kind, root_path, description, sort_order, enabled
)
VALUES (
  'space.datahub',
  '数据中台',
  'datahub',
  'managed',
  false,
  'managed_posix',
  '',
  '数据中台治理与共享资产空间',
  35,
  true
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  mode = EXCLUDED.mode,
  adapter_kind = EXCLUDED.adapter_kind,
  sort_order = EXCLUDED.sort_order,
  enabled = true;

-- Automatically bind space.datahub to an active *datahub* S3 backend if already registered
UPDATE fs_locations
SET storage_backend_id = COALESCE(
      storage_backend_id,
      (
        SELECT sb.id
        FROM fs_storage_backends sb
        WHERE sb.state = 'active'
          AND (sb.config_ref->>'bucket') IN ('swhi-datahub', 'swhi-dev-datahub')
        ORDER BY sb.updated_at DESC
        LIMIT 1
      )
    ),
    quota_bytes = COALESCE(quota_bytes, 536870912000)
WHERE id = 'space.datahub';
