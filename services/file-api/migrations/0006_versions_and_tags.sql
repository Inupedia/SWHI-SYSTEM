CREATE TABLE fs_file_versions (
  node_id uuid NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  storage_key text NOT NULL,
  size_bytes bigint NOT NULL,
  sha256 text,
  etag text,
  mime_type text NOT NULL,
  author_login text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (node_id, version)
);

INSERT INTO fs_file_versions
  (node_id, version, storage_key, size_bytes, sha256, etag, mime_type, author_login, created_at)
SELECT n.id, n.version, n.storage_key, n.size_bytes, n.sha256, n.etag, n.mime_type, n.owner_login, n.created_at
FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id
WHERE n.kind = 'file' AND l.adapter_kind = 'managed_posix' AND n.storage_key IS NOT NULL;

CREATE INDEX idx_fs_file_versions_storage_key ON fs_file_versions (storage_key);

CREATE FUNCTION fs_record_initial_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind = 'file' AND NEW.storage_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM fs_locations WHERE id = NEW.location_id AND adapter_kind = 'managed_posix'
  ) THEN
    INSERT INTO fs_file_versions
      (node_id, version, storage_key, size_bytes, sha256, etag, mime_type, author_login, created_at)
    VALUES (NEW.id, NEW.version, NEW.storage_key, NEW.size_bytes, NEW.sha256, NEW.etag, NEW.mime_type, NEW.owner_login, NEW.created_at);
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER fs_nodes_record_first_version AFTER INSERT ON fs_nodes
FOR EACH ROW EXECUTE FUNCTION fs_record_initial_version();

CREATE TABLE fs_node_tags (
  node_id uuid NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  normalized_name text GENERATED ALWAYS AS (lower(name)) STORED,
  color text NOT NULL CHECK (color IN ('gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple')),
  PRIMARY KEY (node_id, normalized_name)
);

CREATE INDEX idx_fs_node_tags_name ON fs_node_tags (normalized_name);
