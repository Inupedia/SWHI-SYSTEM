CREATE TABLE fs_folder_shortcuts (
  user_id uuid NOT NULL,
  node_id uuid NOT NULL REFERENCES fs_nodes(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, node_id)
);
CREATE INDEX idx_fs_folder_shortcuts_node ON fs_folder_shortcuts (node_id);
