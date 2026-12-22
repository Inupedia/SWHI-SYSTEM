-- 0006_conversation_settings_and_agent_slots.sql
-- Phase 1 conversation preferences (pin, notify_level, archive, group announcement),
-- message editing & forwarding metadata, and ADR-030 reserved agent extension slots.

ALTER TABLE msg_conversations
  ADD COLUMN IF NOT EXISTS announcement TEXT,
  ADD COLUMN IF NOT EXISTS announcement_updated_at TIMESTAMPTZ;

ALTER TABLE msg_conversation_members
  ADD COLUMN IF NOT EXISTS member_kind TEXT NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS notify_level TEXT NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE msg_conversation_members
  DROP CONSTRAINT IF EXISTS msg_conversation_members_member_kind_check;
ALTER TABLE msg_conversation_members
  ADD CONSTRAINT msg_conversation_members_member_kind_check
  CHECK (member_kind IN ('user', 'agent'));

ALTER TABLE msg_conversation_members
  DROP CONSTRAINT IF EXISTS msg_conversation_members_notify_level_check;
ALTER TABLE msg_conversation_members
  ADD CONSTRAINT msg_conversation_members_notify_level_check
  CHECK (notify_level IN ('all', 'mentions', 'none'));

CREATE INDEX IF NOT EXISTS idx_msg_members_user_pinned
  ON msg_conversation_members (user_id, pinned_at DESC NULLS LAST);

ALTER TABLE msg_messages
  ADD COLUMN IF NOT EXISTS sender_kind TEXT NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'complete',
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS forwarded_from JSONB,
  ADD COLUMN IF NOT EXISTS metadata JSONB;

ALTER TABLE msg_messages
  DROP CONSTRAINT IF EXISTS msg_messages_sender_kind_check;
ALTER TABLE msg_messages
  ADD CONSTRAINT msg_messages_sender_kind_check
  CHECK (sender_kind IN ('user', 'agent', 'system'));

ALTER TABLE msg_messages
  DROP CONSTRAINT IF EXISTS msg_messages_status_check;
ALTER TABLE msg_messages
  ADD CONSTRAINT msg_messages_status_check
  CHECK (status IN ('complete', 'streaming', 'failed'));
