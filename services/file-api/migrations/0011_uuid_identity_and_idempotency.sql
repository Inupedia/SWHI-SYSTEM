-- 0011_uuid_identity_and_idempotency.sql
-- Backfill immutable platform user UUIDs across core ownership/ACL tables,
-- upgrade fs_readable_shares & fs_validate_hierarchy to prefer UUID identity
-- with safe read-only fallback for legacy NULL rows, and add fs_idempotency_keys.

ALTER TABLE fs_nodes ADD COLUMN IF NOT EXISTS owner_user_id UUID;
ALTER TABLE fs_space_memberships ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE fs_favorites ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE fs_shares ADD COLUMN IF NOT EXISTS shared_by_user_id UUID;

-- Backfill only logins that map unambiguously to a single known valid UUID.
-- Ambiguous or unmapped historical rows stay NULL for read-only login fallback.
WITH known_identities AS (
  SELECT user_login, platform_user_id::uuid AS user_id
  FROM fs_platform_users
  WHERE platform_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  UNION
  SELECT user_login, user_id
  FROM fs_business_sessions
),
unique_login_map AS (
  SELECT user_login, min(user_id::text)::uuid AS user_id
  FROM known_identities
  GROUP BY user_login
  HAVING count(DISTINCT user_id) = 1
)
UPDATE fs_nodes n
SET owner_user_id = u.user_id
FROM unique_login_map u
WHERE n.owner_user_id IS NULL
  AND n.owner_login = u.user_login;

WITH known_identities AS (
  SELECT user_login, platform_user_id::uuid AS user_id
  FROM fs_platform_users
  WHERE platform_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  UNION
  SELECT user_login, user_id
  FROM fs_business_sessions
),
unique_login_map AS (
  SELECT user_login, min(user_id::text)::uuid AS user_id
  FROM known_identities
  GROUP BY user_login
  HAVING count(DISTINCT user_id) = 1
),
ranked_memberships AS (
  SELECT
    m.location_id,
    m.user_login,
    u.user_id,
    row_number() OVER (
      PARTITION BY m.location_id, u.user_id
      ORDER BY m.active DESC, m.created_at DESC, m.user_login DESC
    ) AS rn
  FROM fs_space_memberships m
  JOIN unique_login_map u ON u.user_login = m.user_login
  WHERE m.user_id IS NULL
)
UPDATE fs_space_memberships m
SET user_id = r.user_id
FROM ranked_memberships r
WHERE m.location_id = r.location_id
  AND m.user_login = r.user_login
  AND r.rn = 1
  AND NOT EXISTS (
    SELECT 1 FROM fs_space_memberships existing
    WHERE existing.location_id = r.location_id
      AND existing.user_id = r.user_id
  );

WITH known_identities AS (
  SELECT user_login, platform_user_id::uuid AS user_id
  FROM fs_platform_users
  WHERE platform_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  UNION
  SELECT user_login, user_id
  FROM fs_business_sessions
),
unique_login_map AS (
  SELECT user_login, min(user_id::text)::uuid AS user_id
  FROM known_identities
  GROUP BY user_login
  HAVING count(DISTINCT user_id) = 1
),
ranked_favorites AS (
  SELECT
    f.user_login,
    f.node_id,
    u.user_id,
    row_number() OVER (
      PARTITION BY u.user_id, f.node_id
      ORDER BY f.created_at DESC, f.user_login DESC
    ) AS rn
  FROM fs_favorites f
  JOIN unique_login_map u ON u.user_login = f.user_login
  WHERE f.user_id IS NULL
)
UPDATE fs_favorites f
SET user_id = r.user_id
FROM ranked_favorites r
WHERE f.user_login = r.user_login
  AND f.node_id = r.node_id
  AND r.rn = 1
  AND NOT EXISTS (
    SELECT 1 FROM fs_favorites existing
    WHERE existing.user_id = r.user_id
      AND existing.node_id = r.node_id
  );

WITH known_identities AS (
  SELECT user_login, platform_user_id::uuid AS user_id
  FROM fs_platform_users
  WHERE platform_user_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  UNION
  SELECT user_login, user_id
  FROM fs_business_sessions
),
unique_login_map AS (
  SELECT user_login, min(user_id::text)::uuid AS user_id
  FROM known_identities
  GROUP BY user_login
  HAVING count(DISTINCT user_id) = 1
)
UPDATE fs_shares s
SET shared_by_user_id = u.user_id
FROM unique_login_map u
WHERE s.shared_by_user_id IS NULL
  AND s.shared_by_login = u.user_login;

CREATE INDEX IF NOT EXISTS idx_fs_nodes_owner_user_status
  ON fs_nodes (owner_user_id, status, updated_at DESC)
  WHERE owner_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_space_memberships_location_user_id
  ON fs_space_memberships (location_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_space_memberships_user_id_active
  ON fs_space_memberships (user_id, active)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_fs_favorites_user_id_node_id
  ON fs_favorites (user_id, node_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fs_shares_shared_by_user
  ON fs_shares (shared_by_user_id)
  WHERE shared_by_user_id IS NOT NULL;

-- Upgrade fs_readable_shares to prefer immutable UUID identity,
-- falling back to login only when a legacy row has NULL *_user_id.
DROP VIEW IF EXISTS fs_readable_shares;
CREATE VIEW fs_readable_shares AS
SELECT s.*
FROM fs_shares s
JOIN fs_nodes n ON n.id = s.node_id
JOIN fs_locations l ON l.id = n.location_id AND l.enabled AND NOT l.read_only
WHERE s.recipient_user_id IS NOT NULL
  AND n.kind = 'file'
  AND s.permission = 'read'
  AND (
    (l.category = 'personal' AND (
      (n.owner_user_id IS NOT NULL AND s.shared_by_user_id IS NOT NULL AND n.owner_user_id = s.shared_by_user_id)
      OR ((n.owner_user_id IS NULL OR s.shared_by_user_id IS NULL) AND n.owner_login = s.shared_by_login)
    ))
    OR (l.category <> 'personal' AND EXISTS (
      SELECT 1 FROM fs_space_memberships m
      WHERE m.location_id = l.id
        AND m.active
        AND m.permission = 'admin'
        AND (
          (m.user_id IS NOT NULL AND s.shared_by_user_id IS NOT NULL AND m.user_id = s.shared_by_user_id)
          OR ((m.user_id IS NULL OR s.shared_by_user_id IS NULL) AND m.user_login = s.shared_by_login)
        )
    ))
  );

-- Upgrade hierarchy validator so personal space isolation & active sibling uniqueness
-- prefer immutable owner_user_id, with fallback to owner_login for legacy NULL rows.
CREATE OR REPLACE FUNCTION fs_validate_hierarchy() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  node fs_nodes%ROWTYPE;
  space_category text;
  destination_adapter text;
BEGIN
  IF TG_OP = 'UPDATE' AND
      ROW(NEW.location_id, NEW.parent_id, NEW.owner_login, NEW.owner_user_id, NEW.kind, NEW.name, NEW.status)
      IS NOT DISTINCT FROM
      ROW(OLD.location_id, OLD.parent_id, OLD.owner_login, OLD.owner_user_id, OLD.kind, OLD.name, OLD.status) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO node FROM fs_nodes WHERE id = NEW.id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT category, adapter_kind INTO STRICT space_category, destination_adapter
  FROM fs_locations WHERE id = node.location_id FOR UPDATE;

  IF TG_OP = 'UPDATE' THEN
    IF node.kind <> OLD.kind OR (
      space_category = 'personal' AND node.location_id = OLD.location_id AND (
        (OLD.owner_user_id IS NOT NULL AND node.owner_user_id IS DISTINCT FROM OLD.owner_user_id)
        OR (OLD.owner_user_id IS NULL AND node.owner_login <> OLD.owner_login)
      )
    ) THEN
      RAISE check_violation USING MESSAGE = 'Cannot change file type or personal scope in place';
    END IF;
    IF node.location_id <> OLD.location_id AND (
      destination_adapter <> 'managed_posix' OR NOT EXISTS (
        SELECT 1 FROM fs_locations WHERE id = OLD.location_id AND adapter_kind = 'managed_posix'
      )
    ) THEN
      RAISE check_violation USING MESSAGE = 'Only managed subtrees can be moved between spaces';
    END IF;
    IF EXISTS (
      SELECT 1 FROM fs_nodes child WHERE child.parent_id = node.id
        AND (
          child.location_id <> node.location_id
          OR (
            space_category = 'personal' AND NOT (
              (child.owner_user_id IS NOT NULL AND node.owner_user_id IS NOT NULL AND child.owner_user_id = node.owner_user_id)
              OR ((child.owner_user_id IS NULL OR node.owner_user_id IS NULL) AND child.owner_login = node.owner_login)
            )
          )
        )
    ) THEN
      RAISE check_violation USING MESSAGE = 'A folder and its children must move together';
    END IF;
  END IF;

  IF node.parent_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM fs_nodes p WHERE p.id = node.parent_id AND p.kind = 'folder'
        AND p.location_id = node.location_id
        AND (
          space_category <> 'personal'
          OR (p.owner_user_id IS NOT NULL AND node.owner_user_id IS NOT NULL AND p.owner_user_id = node.owner_user_id)
          OR ((p.owner_user_id IS NULL OR node.owner_user_id IS NULL) AND p.owner_login = node.owner_login)
        )
    ) THEN
      RAISE check_violation USING MESSAGE = 'Parent must be a folder in the same file scope';
    END IF;
    IF EXISTS (
      WITH RECURSIVE ancestors AS (
        SELECT id, parent_id FROM fs_nodes WHERE id = node.parent_id
        UNION
        SELECT n.id, n.parent_id FROM fs_nodes n JOIN ancestors a ON n.id = a.parent_id
      )
      SELECT 1 FROM ancestors WHERE id = node.id
    ) THEN
      RAISE check_violation USING MESSAGE = 'File hierarchy cannot contain a cycle';
    END IF;
  END IF;

  IF node.status = 'active' AND EXISTS (
    SELECT 1 FROM fs_nodes sibling
    WHERE sibling.location_id = node.location_id
      AND sibling.parent_id IS NOT DISTINCT FROM node.parent_id
      AND sibling.name = node.name
      AND sibling.status = 'active'
      AND sibling.id <> node.id
      AND (
        space_category <> 'personal'
        OR (sibling.owner_user_id IS NOT NULL AND node.owner_user_id IS NOT NULL AND sibling.owner_user_id = node.owner_user_id)
        OR ((sibling.owner_user_id IS NULL OR node.owner_user_id IS NULL) AND sibling.owner_login = node.owner_login)
      )
  ) THEN
    RAISE unique_violation USING MESSAGE = 'An active sibling already has that name',
      CONSTRAINT = 'fs_nodes_active_sibling_name';
  END IF;
  RETURN NULL;
END
$$;

-- Write-operation idempotency tracking table (default 24h TTL)
CREATE TABLE IF NOT EXISTS fs_idempotency_keys (
  actor_user_id UUID NOT NULL,
  operation_key TEXT NOT NULL,
  method TEXT NOT NULL,
  route TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'completed', 'failed')),
  status_code INT,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (actor_user_id, operation_key)
);

CREATE INDEX IF NOT EXISTS idx_fs_idempotency_keys_expires_at
  ON fs_idempotency_keys (expires_at);
