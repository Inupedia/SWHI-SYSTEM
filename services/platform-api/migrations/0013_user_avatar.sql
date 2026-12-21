-- 0013_user_avatar.sql
-- Persists platform-wide user avatar configuration (monogram / pinecone v1) and monotonic revision.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS avatar_config JSONB NULL,
  ADD COLUMN IF NOT EXISTS avatar_revision INTEGER NOT NULL DEFAULT 0 CHECK (avatar_revision >= 0);
