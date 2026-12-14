-- An enterprise account has no local password. The login used by downstream ACLs is
-- a stable, namespaced identifier, never the mutable enterprise account name.
ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD COLUMN auth_realm TEXT NOT NULL DEFAULT 'local',
  ADD COLUMN external_subject TEXT,
  ADD COLUMN external_login TEXT,
  ADD CONSTRAINT users_auth_identity CHECK (
    (auth_realm = 'local' AND password_hash IS NOT NULL
      AND external_subject IS NULL AND external_login IS NULL)
    OR
    (auth_realm LIKE 'enterprise:%' AND password_hash IS NULL
      AND external_subject IS NOT NULL AND external_login IS NOT NULL)
  ),
  ADD UNIQUE (auth_realm, external_subject);
