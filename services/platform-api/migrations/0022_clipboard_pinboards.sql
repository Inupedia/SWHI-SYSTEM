-- User-scoped clipboard pinboards & permanent pinned items (Paste-style Pinboards).
-- Transient clipboard history remains strictly in browser session memory (`sessionEpoch` isolated).

CREATE TABLE IF NOT EXISTS clipboard_pinboards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 32),
  color TEXT NOT NULL DEFAULT 'blue' CHECK (
    color IN ('blue', 'indigo', 'emerald', 'amber', 'rose', 'slate')
  ),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_clipboard_pinboards_user_order
  ON clipboard_pinboards(user_id, sort_order ASC, created_at ASC, id ASC);

CREATE TABLE IF NOT EXISTS clipboard_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pinboard_id UUID NOT NULL,
  title TEXT NULL CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 80),
  content_text TEXT NOT NULL CHECK (char_length(content_text) BETWEEN 1 AND 32768),
  content_kind TEXT NOT NULL CHECK (
    content_kind IN ('text', 'code', 'link', 'color', 'file-ref')
  ),
  source_app_id TEXT NULL CHECK (source_app_id IS NULL OR char_length(source_app_id) BETWEEN 1 AND 64),
  source_label TEXT NOT NULL DEFAULT '系统桌面' CHECK (char_length(source_label) BETWEEN 1 AND 64),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_clipboard_pins_board_owner
    FOREIGN KEY (pinboard_id, user_id)
    REFERENCES clipboard_pinboards(id, user_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_clipboard_pins_user_board_order
  ON clipboard_pins(user_id, pinboard_id, sort_order DESC, created_at DESC, id DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON clipboard_pinboards, clipboard_pins TO swhi_app;
  END IF;
END
$$;
