-- 0007_realtime_outbox_and_unread_counters.sql
-- Phase 3 realtime scalability:
--   1. Denormalized per-member unread_count & unread_mention_count on msg_conversation_members
--   2. Durable SSE stream_event JSONB & conversation index on msg_event_outbox for Last-Event-ID replay

ALTER TABLE msg_conversation_members
  ADD COLUMN IF NOT EXISTS unread_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unread_mention_count INTEGER NOT NULL DEFAULT 0;

-- Backfill denormalized counters accurately from existing non-recalled messages & mentions
UPDATE msg_conversation_members cm
SET unread_count = COALESCE((
      SELECT count(*)::int
      FROM msg_messages mm
      WHERE mm.conversation_id = cm.conversation_id
        AND mm.recalled_at IS NULL
        AND mm.seq > cm.last_read_seq
    ), 0),
    unread_mention_count = COALESCE((
      SELECT count(DISTINCT mm.id)::int
      FROM msg_message_mentions mmn
      INNER JOIN msg_messages mm ON mm.id = mmn.message_id
      WHERE mmn.conversation_id = cm.conversation_id
        AND mmn.resource_type = 'user'
        AND (mmn.resource_id = cm.user_id::text OR (mmn.resource_id = 'all' AND mm.sender_user_id <> cm.user_id))
        AND mm.recalled_at IS NULL
        AND mm.seq > cm.last_read_seq
    ), 0);

ALTER TABLE msg_event_outbox
  ADD COLUMN IF NOT EXISTS stream_event JSONB;

CREATE INDEX IF NOT EXISTS idx_msg_outbox_conv_seq
  ON msg_event_outbox (conversation_id, seq ASC)
  WHERE stream_event IS NOT NULL;
