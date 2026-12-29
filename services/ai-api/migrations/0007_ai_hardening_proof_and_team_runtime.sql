-- 0007_ai_hardening_proof_and_team_runtime.sql
-- ADR-040 Production Hardening:
-- 1. Server-side business session / actor proof binding on ai_mcp_runs (never exposed to DSH runner).
-- 2. Immutable roster snapshots, actor proof, execution context, lease columns, and
--    'partially_succeeded' / 'blocked' status constraints on ai_team_runs & ai_team_tasks.

ALTER TABLE ai_mcp_runs
  ADD COLUMN IF NOT EXISTS actor_proof jsonb;

ALTER TABLE ai_team_runs
  DROP CONSTRAINT IF EXISTS ai_team_runs_status_check;

ALTER TABLE ai_team_runs
  ADD CONSTRAINT ai_team_runs_status_check
    CHECK (status IN (
      'running',
      'awaiting_human',
      'awaiting_confirmation',
      'succeeded',
      'partially_succeeded',
      'failed',
      'circuit_broken'
    ));

ALTER TABLE ai_team_runs
  ADD COLUMN IF NOT EXISTS actor_proof jsonb,
  ADD COLUMN IF NOT EXISTS locked_roster jsonb,
  ADD COLUMN IF NOT EXISTS base_messages jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS active_context jsonb,
  ADD COLUMN IF NOT EXISTS lease_owner text,
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_ai_team_runs_running_lease
  ON ai_team_runs (status, lease_expires_at)
  WHERE status = 'running';

ALTER TABLE ai_team_tasks
  DROP CONSTRAINT IF EXISTS ai_team_tasks_status_check;

ALTER TABLE ai_team_tasks
  ADD CONSTRAINT ai_team_tasks_status_check
    CHECK (status IN (
      'pending',
      'running',
      'awaiting_human',
      'awaiting_confirmation',
      'succeeded',
      'failed',
      'blocked',
      'skipped'
    ));

ALTER TABLE ai_team_tasks
  ADD COLUMN IF NOT EXISTS answered_by_user_id text,
  ADD COLUMN IF NOT EXISTS answered_by_login text;
