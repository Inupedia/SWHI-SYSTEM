ALTER TABLE fs_nodes ADD COLUMN purge_started_at TIMESTAMPTZ;
ALTER TABLE fs_shares ADD COLUMN recipient_user_id UUID;

-- A legacy grant can only be bound when its login maps to one known platform account.
UPDATE fs_shares s
SET recipient_user_id = u.user_id
FROM (
  SELECT user_login, min(user_id::text)::uuid AS user_id
  FROM fs_business_sessions
  GROUP BY user_login
  HAVING count(DISTINCT user_id) = 1
) u
WHERE u.user_login = s.shared_with_login;

-- Retain duplicate historical rows for review, with only the newest grant eligible.
WITH grants AS (
  SELECT id, row_number() OVER (PARTITION BY node_id, recipient_user_id ORDER BY created_at DESC, id) AS rank
  FROM fs_shares WHERE recipient_user_id IS NOT NULL
)
UPDATE fs_shares s SET recipient_user_id = NULL FROM grants g WHERE s.id = g.id AND g.rank > 1;

ALTER TABLE fs_shares DROP CONSTRAINT fs_shares_node_id_shared_with_login_key;
ALTER TABLE fs_shares ADD UNIQUE (node_id, recipient_user_id);

CREATE INDEX idx_fs_shares_recipient_user ON fs_shares (recipient_user_id, created_at DESC);
CREATE INDEX idx_fs_nodes_parent ON fs_nodes (parent_id);

CREATE VIEW fs_readable_shares AS
SELECT s.*
FROM fs_shares s
JOIN fs_nodes n ON n.id = s.node_id
JOIN fs_locations l ON l.id = n.location_id AND l.enabled AND NOT l.read_only
WHERE s.recipient_user_id IS NOT NULL AND n.kind = 'file' AND s.permission = 'read'
  AND (
    (l.category = 'personal' AND n.owner_login = s.shared_by_login)
    OR (l.category <> 'personal' AND EXISTS (
      SELECT 1 FROM fs_space_memberships m
      WHERE m.location_id = l.id AND m.user_login = s.shared_by_login
        AND m.active AND m.permission = 'admin'
    ))
  );

CREATE FUNCTION fs_hidden_by_parent(parent UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  WITH RECURSIVE ancestors AS (
    SELECT id, parent_id, status FROM fs_nodes WHERE id = parent
    UNION
    SELECT n.id, n.parent_id, n.status FROM fs_nodes n JOIN ancestors a ON n.id = a.parent_id
  )
  SELECT EXISTS (SELECT 1 FROM ancestors WHERE status = 'trashed')
$$;

CREATE FUNCTION fs_validate_hierarchy() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  space_category text;
BEGIN
  -- Serialize hierarchy changes in a location, including direct metadata imports.
  SELECT category INTO STRICT space_category FROM fs_locations WHERE id = NEW.location_id FOR UPDATE;

  IF TG_OP = 'UPDATE' AND (NEW.location_id <> OLD.location_id OR NEW.kind <> OLD.kind
      OR (space_category = 'personal' AND NEW.owner_login <> OLD.owner_login)) THEN
    RAISE check_violation USING MESSAGE = 'Cannot change file hierarchy scope or kind';
  END IF;

  IF NEW.parent_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM fs_nodes p WHERE p.id = NEW.parent_id AND p.kind = 'folder'
        AND p.location_id = NEW.location_id
        AND (space_category <> 'personal' OR p.owner_login = NEW.owner_login)
    ) THEN
      RAISE check_violation USING MESSAGE = 'Parent must be a folder in the same file scope';
    END IF;
    IF EXISTS (
      WITH RECURSIVE ancestors AS (
        SELECT id, parent_id FROM fs_nodes WHERE id = NEW.parent_id
        UNION
        SELECT n.id, n.parent_id FROM fs_nodes n JOIN ancestors a ON n.id = a.parent_id
      )
      SELECT 1 FROM ancestors WHERE id = NEW.id
    ) THEN
      RAISE check_violation USING MESSAGE = 'File hierarchy cannot contain a cycle';
    END IF;
  END IF;

  IF NEW.status = 'active' AND EXISTS (
    SELECT 1 FROM fs_nodes n
    WHERE n.location_id = NEW.location_id AND n.parent_id IS NOT DISTINCT FROM NEW.parent_id
      AND n.name = NEW.name AND n.status = 'active' AND n.id <> NEW.id
      AND (space_category <> 'personal' OR n.owner_login = NEW.owner_login)
  ) THEN
    RAISE unique_violation USING MESSAGE = 'An active sibling already has that name',
      CONSTRAINT = 'fs_nodes_active_sibling_name';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER fs_nodes_validate_hierarchy
BEFORE INSERT OR UPDATE OF location_id, parent_id, owner_login, kind, name, status ON fs_nodes
FOR EACH ROW EXECUTE FUNCTION fs_validate_hierarchy();

-- Refuse to enable physical purge when old metadata contains an invalid parent edge.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM fs_nodes n
    JOIN fs_nodes p ON p.id = n.parent_id
    JOIN fs_locations l ON l.id = n.location_id
    WHERE p.location_id <> n.location_id OR p.kind <> 'folder'
      OR (l.category = 'personal' AND p.owner_login <> n.owner_login)
  ) THEN
    RAISE check_violation USING MESSAGE = 'Repair invalid file parent edges before applying migration 0002';
  END IF;

  IF EXISTS (
    WITH RECURSIVE reachable AS (
      SELECT id FROM fs_nodes WHERE parent_id IS NULL
      UNION ALL
      SELECT n.id FROM fs_nodes n JOIN reachable r ON n.parent_id = r.id
    )
    SELECT 1 WHERE (SELECT count(*) FROM reachable) <> (SELECT count(*) FROM fs_nodes)
  ) THEN
    RAISE check_violation USING MESSAGE = 'Repair cyclic file hierarchy before applying migration 0002';
  END IF;
END
$$;

-- Recompute display paths in case old path-prefix updates changed unrelated descendants.
WITH RECURSIVE paths(id, virtual_path) AS (
  SELECT id, '/' || name FROM fs_nodes WHERE parent_id IS NULL
  UNION ALL
  SELECT n.id, p.virtual_path || '/' || n.name FROM fs_nodes n JOIN paths p ON n.parent_id = p.id
)
UPDATE fs_nodes n SET virtual_path = p.virtual_path
FROM paths p WHERE n.id = p.id AND n.virtual_path <> p.virtual_path;

ALTER TABLE fs_nodes ADD COLUMN external_identity TEXT;

CREATE TABLE fs_pending_uploads (
  id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE fs_user_recent_resources (
  user_id UUID NOT NULL,
  node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, node_id)
);

INSERT INTO fs_locations (id, name, category, mode, read_only, adapter_kind, description, sort_order)
VALUES
  ('space.personal', '我的文件', 'personal', 'managed', false, 'managed_posix', '个人私有工作空间', 10),
  ('space.department', '部门空间', 'department', 'managed', false, 'managed_posix', '部门协作资料', 20),
  ('space.project', '项目空间', 'project', 'managed', false, 'managed_posix', '工程项目文件', 30),
  ('space.knowledge', '知识库文档', 'knowledge', 'managed', false, 'managed_posix', '知识库原始文档', 40),
  ('space.chat', '聊天文件', 'chat', 'managed', false, 'managed_posix', '受控的聊天附件空间', 50)
ON CONFLICT (id) DO NOTHING;
