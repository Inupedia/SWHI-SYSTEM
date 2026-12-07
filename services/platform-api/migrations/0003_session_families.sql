CREATE TABLE session_families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revoked_at TIMESTAMPTZ,
  UNIQUE (id, user_id)
);

CREATE INDEX idx_session_families_user_id ON session_families(user_id);

ALTER TABLE sessions ADD COLUMN family_id UUID;
INSERT INTO session_families (id, user_id, revoked_at)
SELECT id, user_id, revoked_at FROM sessions;
UPDATE sessions SET family_id = id;
ALTER TABLE sessions ALTER COLUMN family_id SET NOT NULL;
ALTER TABLE sessions ADD FOREIGN KEY (family_id, user_id)
  REFERENCES session_families(id, user_id) ON DELETE CASCADE;
CREATE UNIQUE INDEX idx_sessions_current_family ON sessions(family_id) WHERE revoked_at IS NULL;

CREATE TABLE business_session_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL,
  user_id UUID NOT NULL,
  app_id TEXT NOT NULL,
  audience_origin TEXT NOT NULL,
  FOREIGN KEY (family_id, user_id) REFERENCES session_families(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, app_id) REFERENCES app_grants(user_id, app_id) ON DELETE CASCADE
);

CREATE INDEX idx_business_session_bindings_family_id ON business_session_bindings(family_id);
CREATE INDEX idx_business_session_bindings_grant ON business_session_bindings(user_id, app_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON session_families, business_session_bindings TO swhi_app;
  END IF;
END
$$;
