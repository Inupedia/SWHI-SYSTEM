-- 0017_grant_sequence_privileges.sql
-- Grants USAGE/SELECT on all existing and future sequences in public schema to swhi_app.
-- Fixes 42501 permission denied on collab_event_outbox_seq_seq introduced by 0011_collaboration_layer.sql.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO swhi_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO swhi_app;
  END IF;
END
$$;
