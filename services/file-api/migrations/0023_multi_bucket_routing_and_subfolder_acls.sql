-- 0023_multi_bucket_routing_and_subfolder_acls.sql
-- Multi-active domain S3 buckets (with single default write backend), space & folder subtree
-- storage routing + capacity quotas, enterprise permission persistence on file sessions,
-- and enterprise_login lookup index for subfolder ACL resolution.

-- 1. Persist optional enterprise fine-grained permissions on Files business sessions
ALTER TABLE fs_business_sessions
  ADD COLUMN IF NOT EXISTS granted_permissions JSONB;

-- 2. Persist readable enterprise account login (e.g. zhouyu) alongside internal hash login
ALTER TABLE fs_platform_users
  ADD COLUMN IF NOT EXISTS enterprise_login TEXT;

CREATE INDEX IF NOT EXISTS idx_fs_platform_users_enterprise_login
  ON fs_platform_users (lower(enterprise_login))
  WHERE enterprise_login IS NOT NULL;

-- 3. Upgrade fs_storage_backends from single-active to multi-active domain buckets + single default
DROP INDEX IF EXISTS idx_fs_storage_backends_single_active;

ALTER TABLE fs_storage_backends
  ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT false;

UPDATE fs_storage_backends
SET is_default = true
WHERE id = (
  SELECT id
  FROM fs_storage_backends
  WHERE state = 'active'
  ORDER BY updated_at DESC
  LIMIT 1
)
AND NOT EXISTS (SELECT 1 FROM fs_storage_backends WHERE is_default = true);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_storage_backends_single_default
  ON fs_storage_backends ((1))
  WHERE is_default = true;

-- 4. Space-level and folder-subtree storage backend routing + quota overrides
ALTER TABLE fs_locations
  ADD COLUMN IF NOT EXISTS storage_backend_id UUID REFERENCES fs_storage_backends(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS quota_bytes BIGINT CHECK (quota_bytes IS NULL OR quota_bytes > 0);

ALTER TABLE fs_nodes
  ADD COLUMN IF NOT EXISTS storage_backend_id UUID REFERENCES fs_storage_backends(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS quota_bytes BIGINT CHECK (quota_bytes IS NULL OR quota_bytes > 0);

CREATE INDEX IF NOT EXISTS idx_fs_nodes_routed_subtrees
  ON fs_nodes (storage_backend_id)
  WHERE storage_backend_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_nodes_quota_subtrees
  ON fs_nodes (id)
  WHERE quota_bytes IS NOT NULL;

-- 5. Bind multipart / resumable upload sessions to the destination backend resolved at init time
ALTER TABLE fs_resumable_uploads
  ADD COLUMN IF NOT EXISTS storage_backend_id UUID REFERENCES fs_storage_backends(id) ON DELETE SET NULL;

-- 6. Index fs_node_acls for fast ancestor traversal discovery when user holds subfolder-only ACLs
CREATE INDEX IF NOT EXISTS idx_fs_node_acls_effect_node
  ON fs_node_acls (effect, node_id);

-- 7. Keep version-to-blob fallback trigger deterministic when multiple active S3 backends exist
CREATE OR REPLACE FUNCTION fs_versions_bind_blob_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_blob_id UUID;
  v_storage_key TEXT;
  v_state TEXT;
  v_target_backend_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.blob_id IS NOT DISTINCT FROM OLD.blob_id
       AND NEW.storage_key IS NOT DISTINCT FROM OLD.storage_key THEN
      RETURN NEW;
    END IF;
    IF NEW.blob_id IS NOT DISTINCT FROM OLD.blob_id
       AND NEW.storage_key IS DISTINCT FROM OLD.storage_key THEN
      NEW.blob_id := NULL;
    END IF;
  END IF;

  IF NEW.blob_id IS NOT NULL THEN
    SELECT id, storage_key, state
    INTO v_blob_id, v_storage_key, v_state
    FROM fs_blobs
    WHERE id = NEW.blob_id AND state = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
      SELECT id, storage_key, state
      INTO v_blob_id, v_storage_key, v_state
      FROM fs_blobs
      WHERE id = NEW.blob_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Referenced blob % does not exist', NEW.blob_id
          USING ERRCODE = '23503';
      END IF;
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM fs_nodes n
      JOIN fs_locations l ON l.id = n.location_id
      WHERE n.id = NEW.node_id
        AND l.adapter_kind = 'managed_posix'
    ) THEN
      RETURN NEW;
    END IF;

    IF NEW.storage_key LIKE 'wg-oss/%' THEN
      SELECT id INTO v_target_backend_id
      FROM fs_storage_backends
      WHERE identity_key = 'wg_oss:default'
      LIMIT 1;
    ELSE
      WITH RECURSIVE anc AS (
        SELECT n.id, n.parent_id, n.location_id, n.storage_backend_id, 0 AS depth
        FROM fs_nodes n
        WHERE n.id = NEW.node_id
        UNION ALL
        SELECT p.id, p.parent_id, p.location_id, p.storage_backend_id, anc.depth + 1
        FROM fs_nodes p
        JOIN anc ON p.id = anc.parent_id
      )
      SELECT anc.storage_backend_id INTO v_target_backend_id
      FROM anc
      JOIN fs_storage_backends sb ON sb.id = anc.storage_backend_id
      WHERE anc.storage_backend_id IS NOT NULL
        AND sb.state = 'active'
      ORDER BY anc.depth ASC
      LIMIT 1;

      IF v_target_backend_id IS NULL THEN
        SELECT l.storage_backend_id INTO v_target_backend_id
        FROM fs_nodes n
        JOIN fs_locations l ON l.id = n.location_id
        JOIN fs_storage_backends sb ON sb.id = l.storage_backend_id
        WHERE n.id = NEW.node_id
          AND l.storage_backend_id IS NOT NULL
          AND sb.state = 'active'
        LIMIT 1;
      END IF;

      IF v_target_backend_id IS NULL THEN
        SELECT id INTO v_target_backend_id
        FROM fs_storage_backends
        WHERE state = 'active' AND kind IN ('posix', 's3')
        ORDER BY is_default DESC, updated_at DESC
        LIMIT 1;
      END IF;

      IF v_target_backend_id IS NULL THEN
        SELECT id INTO v_target_backend_id
        FROM fs_storage_backends
        WHERE identity_key = 'posix:default'
        LIMIT 1;
      END IF;
    END IF;

    SELECT id, storage_key, state
    INTO v_blob_id, v_storage_key, v_state
    FROM fs_blobs
    WHERE storage_key = NEW.storage_key
      AND state = 'active'
    ORDER BY
      (backend_id IS NOT DISTINCT FROM v_target_backend_id) DESC,
      (backend_id IS NOT NULL) DESC,
      created_at DESC
    LIMIT 1
    FOR SHARE;

    IF NOT FOUND THEN
      SELECT id, storage_key, state
      INTO v_blob_id, v_storage_key, v_state
      FROM fs_blobs
      WHERE storage_key = NEW.storage_key
        AND state = 'orphaned'
      ORDER BY
        (backend_id IS NOT DISTINCT FROM v_target_backend_id) DESC,
        (backend_id IS NOT NULL) DESC,
        created_at DESC
      LIMIT 1
      FOR UPDATE;
    END IF;

    IF NOT FOUND THEN
      SELECT id, storage_key, state
      INTO v_blob_id, v_storage_key, v_state
      FROM fs_blobs
      WHERE storage_key = NEW.storage_key
      ORDER BY
        (backend_id IS NOT DISTINCT FROM v_target_backend_id) DESC,
        (state = 'destroyed') DESC,
        updated_at DESC
      LIMIT 1
      FOR UPDATE;
    END IF;

    IF NOT FOUND THEN
      INSERT INTO fs_blobs (backend_id, storage_key, sha256, size_bytes, canonical, state)
      VALUES (
        v_target_backend_id,
        NEW.storage_key,
        NULLIF(btrim(COALESCE(NEW.sha256, '')), ''),
        GREATEST(COALESCE(NEW.size_bytes, 0), 0),
        false,
        'active'
      )
      RETURNING id, storage_key, state INTO v_blob_id, v_storage_key, v_state;
    END IF;
  END IF;

  IF v_state NOT IN ('active', 'orphaned') THEN
    RAISE EXCEPTION 'Cannot bind version to blob % in non-live state %', v_blob_id, v_state
      USING ERRCODE = '23514';
  END IF;

  IF v_state = 'orphaned' THEN
    UPDATE fs_blobs
    SET state = 'active',
        orphaned_at = NULL,
        next_retry_at = NULL,
        updated_at = now()
    WHERE id = v_blob_id;
  END IF;

  NEW.blob_id := v_blob_id;
  NEW.storage_key := v_storage_key;
  RETURN NEW;
END
$$;
