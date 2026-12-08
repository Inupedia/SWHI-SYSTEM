CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX idx_fs_nodes_search_name ON fs_nodes USING gin (name gin_trgm_ops) WHERE status = 'active';
CREATE INDEX idx_fs_nodes_search_path ON fs_nodes USING gin (virtual_path gin_trgm_ops) WHERE status = 'active';
CREATE INDEX idx_fs_nodes_search_mime ON fs_nodes (mime_type) WHERE status = 'active';
CREATE INDEX idx_fs_nodes_search_modified ON fs_nodes (updated_at DESC) WHERE status = 'active';
CREATE INDEX idx_fs_nodes_search_size ON fs_nodes (size_bytes) WHERE status = 'active' AND kind = 'file';
