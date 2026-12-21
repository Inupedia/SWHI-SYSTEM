-- 0005_collab_cards_and_reactions.sql
-- Adds structured workflow business cards (with idempotent upsert card_key),
-- message recall timestamp, and persisted emoji reactions.

ALTER TABLE msg_messages
  ADD COLUMN IF NOT EXISTS card JSONB,
  ADD COLUMN IF NOT EXISTS card_key TEXT,
  ADD COLUMN IF NOT EXISTS recalled_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_msg_messages_card_key
  ON msg_messages (conversation_id, card_key)
  WHERE card_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS msg_message_reactions (
  message_id UUID NOT NULL REFERENCES msg_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_msg_reactions_message
  ON msg_message_reactions (message_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_msg_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON msg_message_reactions TO swhi_msg_app;
  END IF;
END
$$;
