-- P0-02: Single-use, short-lived server-to-server Launch Assertion Tickets (ADR-011)
CREATE TABLE IF NOT EXISTS app_launch_tickets (
  ticket_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  app_id TEXT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  audience_origin TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_launch_tickets_expires_at ON app_launch_tickets(expires_at);
CREATE INDEX IF NOT EXISTS idx_app_launch_tickets_session_id ON app_launch_tickets(session_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app_launch_tickets TO swhi_app;
  END IF;
END
$$;
