-- 0019_blob_layer.sql
-- ADR-034: Content-addressed Blob Layer, Storage Backend Registry, External Reference Protection,
-- Detached Node Lifecycle, and Concurrency-Safe Version-to-Blob Reference Triggers.

-- ---------------------------------------------------------------------------
-- 1. Expand fs_nodes.status CHECK constraint to support 'detached' lifecycle
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  con_name TEXT;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'fs_nodes'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE fs_nodes DROP CONSTRAINT %I', con_name);
  END LOOP;
END
$$;

ALTER TABLE fs_nodes
  ADD CONSTRAINT fs_nodes_status_check
  CHECK (status IN ('active', 'trashed', 'missing', 'detached'));

CREATE INDEX IF NOT EXISTS idx_fs_nodes_detached
  ON fs_nodes (updated_at ASC)
  WHERE status = 'detached';

-- ---------------------------------------------------------------------------
-- 2. Storage Backend Registry (fs_storage_backends)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fs_storage_backends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('posix', 's3', 'wg_oss')),
  label TEXT NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 120),
  identity_key TEXT NOT NULL UNIQUE CHECK (char_length(btrim(identity_key)) BETWEEN 1 AND 320),
  config_ref JSONB NOT NULL DEFAULT '{}'::jsonb,
  state TEXT NOT NULL DEFAULT 'readonly'
    CHECK (state IN ('active', 'readonly', 'retired')),
  created_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_storage_backends_single_active
  ON fs_storage_backends ((1))
  WHERE state = 'active';

INSERT INTO fs_storage_backends (kind, label, identity_key, config_ref, state)
VALUES
  ('posix', '本地托管持久卷 (POSIX)', 'posix:default', '{}'::jsonb, 'readonly'),
  ('wg_oss', '企业 wg-api 对象存储', 'wg_oss:default', '{}'::jsonb, 'readonly')
ON CONFLICT (identity_key) DO NOTHING;

DO $$
DECLARE
  s RECORD;
  s3_identity TEXT;
  target_identity TEXT := 'posix:default';
BEGIN
  IF to_regclass('public.fs_storage_settings') IS NOT NULL THEN
    SELECT * INTO s FROM fs_storage_settings WHERE singleton_id = 1;
    IF FOUND THEN
      IF s.s3_endpoint IS NOT NULL AND btrim(s.s3_endpoint) <> ''
         AND s.s3_bucket IS NOT NULL AND btrim(s.s3_bucket) <> '' THEN
        s3_identity := 's3:' || lower(rtrim(btrim(s.s3_endpoint), '/')) || '/' || btrim(s.s3_bucket);
        INSERT INTO fs_storage_backends (
          kind, label, identity_key, config_ref, state, created_by_user_id, updated_at
        )
        VALUES (
          's3',
          'S3 兼容对象存储 (' || btrim(s.s3_bucket) || ')',
          s3_identity,
          jsonb_build_object(
            'endpoint', rtrim(btrim(s.s3_endpoint), '/'),
            'bucket', btrim(s.s3_bucket),
            'region', COALESCE(NULLIF(btrim(s.s3_region), ''), 'us-east-1'),
            'accessKeyId', COALESCE(btrim(s.s3_access_key_id), ''),
            'forcePathStyle', COALESCE(s.s3_force_path_style, true),
            'secretCiphertext', s.s3_secret_ciphertext,
            'secretIv', s.s3_secret_iv,
            'secretTag', s.s3_secret_tag,
            'aadMode', 'legacy_settings_v1'
          ),
          'readonly',
          s.updated_by_user_id,
          s.updated_at
        )
        ON CONFLICT (identity_key) DO UPDATE SET
          config_ref = EXCLUDED.config_ref,
          updated_at = EXCLUDED.updated_at;
      END IF;

      IF s.active_backend = 'wg_oss' THEN
        target_identity := 'wg_oss:default';
      ELSIF s.active_backend = 's3' AND s3_identity IS NOT NULL THEN
        target_identity := s3_identity;
      ELSE
        target_identity := 'posix:default';
      END IF;
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM fs_storage_backends WHERE state = 'active') THEN
    UPDATE fs_storage_backends
    SET state = 'active', updated_at = now()
    WHERE identity_key = target_identity;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 3. Content-Addressed Blob Registry (fs_blobs) & External Refs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS fs_blobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backend_id UUID REFERENCES fs_storage_backends(id) ON DELETE RESTRICT,
  storage_key TEXT NOT NULL CHECK (char_length(btrim(storage_key)) > 0),
  sha256 TEXT,
  size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  canonical BOOLEAN NOT NULL DEFAULT false,
  state TEXT NOT NULL DEFAULT 'active'
    CHECK (state IN ('active', 'orphaned', 'deleting', 'deleted', 'destroyed')),
  orphaned_at TIMESTAMPTZ,
  delete_attempts INT NOT NULL DEFAULT 0 CHECK (delete_attempts >= 0),
  next_retry_at TIMESTAMPTZ,
  last_error TEXT,
  destroyed_at TIMESTAMPTZ,
  destroyed_by_user_id UUID,
  destroy_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fs_blobs_canonical_requires_identity
    CHECK (NOT canonical OR (backend_id IS NOT NULL AND sha256 IS NOT NULL AND state = 'active'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_blobs_backend_key
  ON fs_blobs (backend_id, storage_key)
  WHERE backend_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_blobs_unassigned_key
  ON fs_blobs (storage_key)
  WHERE backend_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_blobs_canonical_dedup
  ON fs_blobs (backend_id, sha256, size_bytes)
  WHERE canonical AND state = 'active' AND backend_id IS NOT NULL AND sha256 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_blobs_gc_candidates
  ON fs_blobs (state, orphaned_at, next_retry_at)
  WHERE state IN ('orphaned', 'deleting') AND backend_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_blobs_unhashed
  ON fs_blobs (created_at ASC)
  WHERE sha256 IS NULL AND state IN ('active', 'orphaned') AND backend_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_blobs_unlocated
  ON fs_blobs (created_at ASC)
  WHERE backend_id IS NULL AND state IN ('active', 'orphaned');

CREATE INDEX IF NOT EXISTS idx_fs_blobs_sha_size
  ON fs_blobs (sha256, size_bytes)
  WHERE sha256 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_blobs_storage_key
  ON fs_blobs (storage_key);

CREATE TABLE IF NOT EXISTS fs_blob_external_refs (
  blob_id UUID NOT NULL REFERENCES fs_blobs(id) ON DELETE CASCADE,
  system TEXT NOT NULL CHECK (char_length(btrim(system)) BETWEEN 1 AND 64),
  external_id TEXT NOT NULL CHECK (char_length(btrim(external_id)) BETWEEN 1 AND 256),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blob_id, system, external_id)
);

CREATE INDEX IF NOT EXISTS idx_fs_blob_external_refs_lookup
  ON fs_blob_external_refs (system, external_id);

-- ---------------------------------------------------------------------------
-- 4. Link fs_file_versions -> fs_blobs and backfill strictly from managed versions
-- ---------------------------------------------------------------------------

ALTER TABLE fs_file_versions
  ADD COLUMN IF NOT EXISTS blob_id UUID REFERENCES fs_blobs(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_fs_file_versions_blob_id
  ON fs_file_versions (blob_id)
  WHERE blob_id IS NOT NULL;

DO $$
DECLARE
  v_wg_backend_id UUID;
  v_has_s3_settings BOOLEAN := false;
BEGIN
  SELECT id INTO v_wg_backend_id
  FROM fs_storage_backends
  WHERE identity_key = 'wg_oss:default'
  LIMIT 1;

  IF to_regclass('public.fs_storage_settings') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM fs_storage_settings
      WHERE s3_endpoint IS NOT NULL AND btrim(s3_endpoint) <> ''
    ) INTO v_has_s3_settings;
  END IF;

  -- Backfill wg-oss blobs (unambiguous backend, authentic stream-computed sha256)
  WITH wg_distinct AS (
    SELECT
      v.storage_key,
      MAX(NULLIF(btrim(COALESCE(v.sha256, '')), '')) AS sha256,
      MAX(GREATEST(v.size_bytes, 0)) AS size_bytes,
      MIN(v.created_at) AS first_seen_at
    FROM fs_file_versions v
    JOIN fs_nodes n ON n.id = v.node_id
    JOIN fs_locations l ON l.id = n.location_id
    WHERE l.adapter_kind = 'managed_posix'
      AND v.storage_key LIKE 'wg-oss/%'
    GROUP BY v.storage_key
  ),
  wg_ranked AS (
    SELECT
      storage_key,
      sha256,
      size_bytes,
      first_seen_at,
      CASE
        WHEN sha256 IS NOT NULL AND ROW_NUMBER() OVER (
          PARTITION BY sha256, size_bytes
          ORDER BY first_seen_at ASC, storage_key ASC
        ) = 1 THEN true
        ELSE false
      END AS is_canonical
    FROM wg_distinct
  )
  INSERT INTO fs_blobs (backend_id, storage_key, sha256, size_bytes, canonical, state, created_at, updated_at)
  SELECT
    v_wg_backend_id,
    r.storage_key,
    r.sha256,
    r.size_bytes,
    r.is_canonical,
    'active',
    r.first_seen_at,
    r.first_seen_at
  FROM wg_ranked r
  ON CONFLICT (backend_id, storage_key) WHERE backend_id IS NOT NULL DO NOTHING;

  -- Backfill non-wg-oss managed blobs with backend_id = NULL until located by blobs:locate / boot probe.
  -- Suspect S3 multipart hashes (or any objects/ hash when S3 was configured) are nulled for re-hashing.
  WITH obj_distinct AS (
    SELECT
      v.storage_key,
      CASE
        WHEN v_has_s3_settings THEN NULL
        WHEN BOOL_OR(COALESCE(v.etag, '') ~ '^"[0-9a-fA-F]{32}-[0-9]+"$') THEN NULL
        ELSE MAX(NULLIF(btrim(COALESCE(v.sha256, '')), ''))
      END AS trusted_sha256,
      MAX(GREATEST(v.size_bytes, 0)) AS size_bytes,
      MIN(v.created_at) AS first_seen_at
    FROM fs_file_versions v
    JOIN fs_nodes n ON n.id = v.node_id
    JOIN fs_locations l ON l.id = n.location_id
    WHERE l.adapter_kind = 'managed_posix'
      AND btrim(v.storage_key) <> ''
      AND v.storage_key NOT LIKE 'wg-oss/%'
    GROUP BY v.storage_key
  )
  INSERT INTO fs_blobs (backend_id, storage_key, sha256, size_bytes, canonical, state, created_at, updated_at)
  SELECT
    NULL,
    d.storage_key,
    d.trusted_sha256,
    d.size_bytes,
    false,
    'active',
    d.first_seen_at,
    d.first_seen_at
  FROM obj_distinct d
  ON CONFLICT (storage_key) WHERE backend_id IS NULL DO NOTHING;

  -- Bind existing managed fs_file_versions rows to their backfilled fs_blobs rows
  UPDATE fs_file_versions v
  SET blob_id = b.id
  FROM fs_blobs b,
       fs_nodes n,
       fs_locations l
  WHERE v.blob_id IS NULL
    AND n.id = v.node_id
    AND l.id = n.location_id
    AND l.adapter_kind = 'managed_posix'
    AND b.storage_key = v.storage_key
    AND (
      (v.storage_key LIKE 'wg-oss/%' AND b.backend_id = v_wg_backend_id)
      OR (v.storage_key NOT LIKE 'wg-oss/%' AND b.backend_id IS NULL)
    );

  -- Conservatively register external references for all historical wg-oss blobs
  INSERT INTO fs_blob_external_refs (blob_id, system, external_id, metadata)
  SELECT
    b.id,
    'ruoyi_legacy',
    substr(b.storage_key, 8),
    jsonb_build_object('backfilledBy', '0019_blob_layer')
  FROM fs_blobs b
  WHERE b.storage_key LIKE 'wg-oss/%'
    AND char_length(substr(b.storage_key, 8)) > 0
  ON CONFLICT (blob_id, system, external_id) DO NOTHING;
END
$$;

-- ---------------------------------------------------------------------------
-- 5. Concurrency-safe triggers for binding & orphan marking on fs_file_versions
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION fs_mark_blob_orphaned_if_unreferenced(p_blob_id UUID)
RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE
  v_state TEXT;
BEGIN
  IF p_blob_id IS NULL THEN
    RETURN;
  END IF;

  -- Step 1: Acquire exclusive row lock on fs_blobs so concurrent deletions serialize cleanly.
  SELECT state INTO v_state
  FROM fs_blobs
  WHERE id = p_blob_id
  FOR UPDATE;

  IF NOT FOUND OR v_state <> 'active' THEN
    RETURN;
  END IF;

  -- Step 2: Separate queries take fresh command snapshots in READ COMMITTED after acquiring lock.
  PERFORM 1 FROM fs_file_versions WHERE blob_id = p_blob_id LIMIT 1;
  IF FOUND THEN
    RETURN;
  END IF;

  PERFORM 1 FROM fs_blob_external_refs WHERE blob_id = p_blob_id LIMIT 1;
  IF FOUND THEN
    RETURN;
  END IF;

  UPDATE fs_blobs
  SET state = 'orphaned',
      orphaned_at = COALESCE(orphaned_at, now()),
      canonical = false,
      updated_at = now()
  WHERE id = p_blob_id
    AND state = 'active';
END
$$;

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
    -- Hot path: lock ONLY already-active blobs with FOR SHARE so concurrent pointer copies,
    -- IM forwards, and instant uploads never serialize AND never perform a FOR SHARE -> FOR UPDATE
    -- lock upgrade (avoiding PostgreSQL 40P01 deadlocks on concurrent orphan resurrection).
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
      SELECT id INTO v_target_backend_id
      FROM fs_storage_backends
      WHERE state = 'active' AND kind IN ('posix', 's3')
      LIMIT 1;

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
    -- Cold path already acquired FOR UPDATE directly above (no lock upgrade deadlock).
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

DROP TRIGGER IF EXISTS fs_file_versions_bind_blob ON fs_file_versions;
CREATE TRIGGER fs_file_versions_bind_blob
BEFORE INSERT OR UPDATE OF blob_id, storage_key ON fs_file_versions
FOR EACH ROW EXECUTE FUNCTION fs_versions_bind_blob_before_write();

CREATE OR REPLACE FUNCTION fs_versions_release_blob_after_change()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM fs_mark_blob_orphaned_if_unreferenced(OLD.blob_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.blob_id IS DISTINCT FROM NEW.blob_id THEN
    PERFORM fs_mark_blob_orphaned_if_unreferenced(OLD.blob_id);
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS fs_file_versions_release_blob ON fs_file_versions;
CREATE TRIGGER fs_file_versions_release_blob
AFTER DELETE OR UPDATE OF blob_id ON fs_file_versions
FOR EACH ROW EXECUTE FUNCTION fs_versions_release_blob_after_change();

CREATE OR REPLACE FUNCTION fs_external_refs_sync_blob_state()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_state TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT state INTO v_state
    FROM fs_blobs
    WHERE id = NEW.blob_id AND state = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
      SELECT state INTO v_state
      FROM fs_blobs
      WHERE id = NEW.blob_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Referenced blob % does not exist', NEW.blob_id
          USING ERRCODE = '23503';
      END IF;

      IF v_state NOT IN ('active', 'orphaned') THEN
        RAISE EXCEPTION 'Cannot bind external ref to blob % in non-live state %', NEW.blob_id, v_state
          USING ERRCODE = '23514';
      END IF;

      IF v_state = 'orphaned' THEN
        UPDATE fs_blobs
        SET state = 'active',
            orphaned_at = NULL,
            next_retry_at = NULL,
            updated_at = now()
        WHERE id = NEW.blob_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM fs_mark_blob_orphaned_if_unreferenced(OLD.blob_id);
    RETURN OLD;
  END IF;

  RETURN NULL;
END
$$;

DROP TRIGGER IF EXISTS fs_blob_external_refs_sync_state ON fs_blob_external_refs;
CREATE TRIGGER fs_blob_external_refs_sync_state
AFTER INSERT OR DELETE ON fs_blob_external_refs
FOR EACH ROW EXECUTE FUNCTION fs_external_refs_sync_blob_state();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_files_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON fs_storage_backends, fs_blobs, fs_blob_external_refs
      TO swhi_files_app;
  END IF;
END
$$;
