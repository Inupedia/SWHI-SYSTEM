-- 0009_grant_sync_outbox.sql
-- Durable transactional outbox for message-api -> file-api member principal sync
-- and attachment grant revocation so transient network errors never leave stale file access.

CREATE TABLE IF NOT EXISTS msg_file_grant_outbox (
  id bigserial PRIMARY KEY,
  task_kind text NOT NULL CHECK (task_kind IN ('principal_sync', 'revoke_message_grants')),
  dedupe_key text NOT NULL,
  payload jsonb NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text NULL,
  dispatched_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_msg_file_grant_outbox_pending_dedupe
  ON msg_file_grant_outbox (task_kind, dedupe_key)
  WHERE dispatched_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_msg_file_grant_outbox_due
  ON msg_file_grant_outbox (next_attempt_at ASC, id ASC)
  WHERE dispatched_at IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_msg_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE msg_file_grant_outbox TO swhi_msg_app;
    GRANT USAGE, SELECT ON SEQUENCE msg_file_grant_outbox_id_seq TO swhi_msg_app;
  END IF;
END $$;
