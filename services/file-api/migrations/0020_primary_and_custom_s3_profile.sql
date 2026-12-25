-- 0020_primary_and_custom_s3_profile.sql
-- Separates built-in platform Primary S3 (10.20.124.11:9000 · 21.83 TB) from Custom Direct S3 (department servers).
-- fs_storage_settings.s3_* exclusively stores the independent Custom Direct S3 slot without overwriting Primary S3.

ALTER TABLE fs_storage_settings
  ADD COLUMN IF NOT EXISTS active_s3_profile TEXT NOT NULL DEFAULT 'primary'
  CHECK (active_s3_profile IN ('primary', 'custom'));
