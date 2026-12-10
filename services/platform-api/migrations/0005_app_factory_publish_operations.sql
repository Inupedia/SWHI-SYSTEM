-- AF-S5: idempotent trusted-publisher operations for App Factory generated apps.
CREATE TABLE IF NOT EXISTS app_factory_publish_operations (
  operation_id TEXT PRIMARY KEY CHECK (char_length(operation_id) BETWEEN 8 AND 128),
  action TEXT NOT NULL CHECK (action IN ('publish', 'unpublish')),
  app_id TEXT NOT NULL CHECK (char_length(app_id) BETWEEN 2 AND 64),
  user_id TEXT NOT NULL CHECK (char_length(user_id) BETWEEN 1 AND 64),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_factory_publish_operations_app_id
  ON app_factory_publish_operations(app_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT, INSERT ON app_factory_publish_operations TO swhi_app;
  END IF;
END
$$;
