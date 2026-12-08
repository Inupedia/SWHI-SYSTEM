DROP TRIGGER fs_nodes_validate_hierarchy ON fs_nodes;

CREATE OR REPLACE FUNCTION fs_validate_hierarchy() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  node fs_nodes%ROWTYPE;
  space_category text;
  destination_adapter text;
BEGIN
  IF TG_OP = 'UPDATE' AND
      ROW(NEW.location_id, NEW.parent_id, NEW.owner_login, NEW.kind, NEW.name, NEW.status)
      IS NOT DISTINCT FROM
      ROW(OLD.location_id, OLD.parent_id, OLD.owner_login, OLD.kind, OLD.name, OLD.status) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO node FROM fs_nodes WHERE id = NEW.id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT category, adapter_kind INTO STRICT space_category, destination_adapter
  FROM fs_locations WHERE id = node.location_id FOR UPDATE;

  IF TG_OP = 'UPDATE' THEN
    IF node.kind <> OLD.kind OR (
      space_category = 'personal' AND node.location_id = OLD.location_id
        AND node.owner_login <> OLD.owner_login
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
        AND (child.location_id <> node.location_id OR (space_category = 'personal' AND child.owner_login <> node.owner_login))
    ) THEN
      RAISE check_violation USING MESSAGE = 'A folder and its children must move together';
    END IF;
  END IF;

  IF node.parent_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM fs_nodes p WHERE p.id = node.parent_id AND p.kind = 'folder'
        AND p.location_id = node.location_id
        AND (space_category <> 'personal' OR p.owner_login = node.owner_login)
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
    WHERE sibling.location_id = node.location_id AND sibling.parent_id IS NOT DISTINCT FROM node.parent_id
      AND sibling.name = node.name AND sibling.status = 'active' AND sibling.id <> node.id
      AND (space_category <> 'personal' OR sibling.owner_login = node.owner_login)
  ) THEN
    RAISE unique_violation USING MESSAGE = 'An active sibling already has that name',
      CONSTRAINT = 'fs_nodes_active_sibling_name';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER fs_nodes_validate_hierarchy
AFTER INSERT OR UPDATE ON fs_nodes
DEFERRABLE INITIALLY IMMEDIATE
FOR EACH ROW EXECUTE FUNCTION fs_validate_hierarchy();
