-- 0002_direct_chat_and_members.sql
-- Adds platform session revalidation timestamp, direct-chat unique pair deduplication,
-- materialized conversation last-message summary, and structured message segments.

ALTER TABLE msg_business_sessions
  ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE msg_conversations
  ADD COLUMN IF NOT EXISTS direct_pair_key TEXT,
  ADD COLUMN IF NOT EXISTS last_message_preview TEXT,
  ADD COLUMN IF NOT EXISTS last_message_seq BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_message_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_msg_conversations_direct_pair
  ON msg_conversations (direct_pair_key)
  WHERE direct_pair_key IS NOT NULL;

ALTER TABLE msg_messages
  ADD COLUMN IF NOT EXISTS segments JSONB;
