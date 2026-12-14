-- Encrypted (AES-256-GCM) upstream enterprise access token bound to a single SWHI session
-- for live menu/permission refresh without ever exposing upstream tokens to browsers.
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS upstream_token_enc TEXT NULL,
  ADD COLUMN IF NOT EXISTS upstream_synced_at TIMESTAMPTZ NULL;
