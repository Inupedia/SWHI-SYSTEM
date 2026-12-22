-- 0008_drafts_and_search_indexes.sql
-- Phase 4 productivity & discovery:
--   1. Per-user, per-conversation server-persisted draft table for cross-device sync
--   2. Partial B-tree indexes accelerating cross-conversation search & asset aggregation

CREATE TABLE IF NOT EXISTS msg_conversation_drafts (
  conversation_id UUID NOT NULL REFERENCES msg_conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  segments JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  reply_to_message_id UUID REFERENCES msg_messages(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_msg_drafts_user_updated
  ON msg_conversation_drafts (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_msg_messages_conv_created_active
  ON msg_messages (conversation_id, created_at DESC)
  WHERE recalled_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_msg_messages_linked_task
  ON msg_messages (conversation_id, created_at DESC)
  WHERE recalled_at IS NULL AND linked_task_id IS NOT NULL;
