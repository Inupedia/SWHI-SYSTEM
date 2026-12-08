CREATE TABLE fs_resumable_uploads (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  location_id text NOT NULL REFERENCES fs_locations(id),
  parent_id uuid,
  replace_id uuid,
  name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  uploaded_bytes bigint NOT NULL DEFAULT 0 CHECK (uploaded_bytes >= 0 AND uploaded_bytes <= size_bytes),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  publish_token uuid,
  publish_until timestamptz,
  completed_node_id uuid
);

CREATE INDEX idx_fs_resumable_uploads_expiry ON fs_resumable_uploads (expires_at);
