-- 0007_visible_from_seq_and_file_grants.sql
-- Enforce post-join history & attachment truncation via msg_conversation_members.visible_from_seq.

ALTER TABLE msg_conversation_members
  ADD COLUMN IF NOT EXISTS visible_from_seq BIGINT NOT NULL DEFAULT 0;

-- Backfill historical late-joiners where joined_at occurred strictly after earlier messages
UPDATE msg_conversation_members cm
SET visible_from_seq = COALESCE(
  (
    SELECT MIN(m.seq)
    FROM msg_messages m
    WHERE m.conversation_id = cm.conversation_id
      AND m.created_at >= cm.joined_at - interval '1 second'
  ),
  (
    SELECT c.last_message_seq + 1
    FROM msg_conversations c
    WHERE c.id = cm.conversation_id
      AND EXISTS (
        SELECT 1 FROM msg_messages m2
        WHERE m2.conversation_id = cm.conversation_id
          AND m2.created_at < cm.joined_at - interval '1 second'
      )
  ),
  0
)
WHERE cm.visible_from_seq = 0
  AND EXISTS (
    SELECT 1 FROM msg_messages m0
    WHERE m0.conversation_id = cm.conversation_id
      AND m0.created_at < cm.joined_at - interval '1 second'
  );

CREATE INDEX IF NOT EXISTS idx_msg_members_visible_seq
  ON msg_conversation_members (conversation_id, user_id, visible_from_seq);
