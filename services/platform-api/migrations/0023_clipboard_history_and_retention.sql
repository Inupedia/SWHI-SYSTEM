-- User-configurable clipboard history retention (0 = session-only, 1..30 days = max 1 month)
-- and persistent cross-restart clipboard history items scoped strictly by user_id.

CREATE TABLE IF NOT EXISTS clipboard_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  retention_days INTEGER NOT NULL DEFAULT 7 CHECK (retention_days BETWEEN 0 AND 30),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS clipboard_history_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL CHECK (char_length(content_hash) = 64),
  content_text TEXT NOT NULL CHECK (char_length(content_text) BETWEEN 1 AND 32768),
  content_kind TEXT NOT NULL CHECK (
    content_kind IN ('text', 'code', 'link', 'color', 'file-ref')
  ),
  source_app_id TEXT NULL CHECK (source_app_id IS NULL OR char_length(source_app_id) BETWEEN 1 AND 64),
  source_label TEXT NOT NULL DEFAULT '系统桌面' CHECK (char_length(source_label) BETWEEN 1 AND 64),
  source_icon TEXT NULL CHECK (source_icon IS NULL OR char_length(source_icon) BETWEEN 1 AND 128),
  copied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL CHECK (
    expires_at > copied_at AND expires_at <= copied_at + INTERVAL '31 days'
  ),
  CONSTRAINT uq_clipboard_history_user_hash UNIQUE (user_id, content_hash)
);

CREATE INDEX IF NOT EXISTS idx_clipboard_history_user_copied
  ON clipboard_history_items(user_id, copied_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_clipboard_history_user_expires
  ON clipboard_history_items(user_id, expires_at ASC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON clipboard_settings, clipboard_history_items TO swhi_app;
  END IF;
END
$$;
