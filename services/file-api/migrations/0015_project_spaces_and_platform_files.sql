-- 0015_project_spaces_and_platform_files.sql
-- Project-scoped dedicated file spaces mapping Production Management projects to VFS directory subtrees.

CREATE TABLE IF NOT EXISTS fs_project_spaces (
  project_id TEXT PRIMARY KEY CHECK (char_length(project_id) BETWEEN 1 AND 128),
  project_code TEXT,
  project_name TEXT NOT NULL CHECK (char_length(project_name) BETWEEN 1 AND 240),
  location_id TEXT NOT NULL REFERENCES fs_locations(id) ON DELETE RESTRICT,
  root_node_id UUID NOT NULL REFERENCES fs_nodes(id) ON DELETE RESTRICT,
  category_nodes JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fs_project_spaces_root_node
  ON fs_project_spaces (root_node_id);

CREATE INDEX IF NOT EXISTS idx_fs_project_spaces_location_status
  ON fs_project_spaces (location_id, status);
