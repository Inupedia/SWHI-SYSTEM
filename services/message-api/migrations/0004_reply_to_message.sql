-- 0004_reply_to_message.sql
-- Adds optional reply_to_message_id for quote-reply messages inside a conversation.

ALTER TABLE msg_messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id UUID REFERENCES msg_messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_msg_messages_reply
  ON msg_messages (reply_to_message_id)
  WHERE reply_to_message_id IS NOT NULL;
