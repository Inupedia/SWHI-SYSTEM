-- 0006_ai_team_collaboration_and_lease_tokens.sql
-- ADR-040 Phases 2-4:
-- 1. Warm DSH session ID persistence on workbench threads & cross-surface task contexts,
--    plus workspace active_context / spotlight available_actions binding on ai_mcp_runs.
-- 2. Group chat multi-agent collaboration ("Orca-lite") persistent DAG tables (ai_team_runs, ai_team_tasks).
-- 3. Short-lived renewable access token expiry separation on long-lived App Factory leases (ai_leases).

ALTER TABLE ai_playground_threads
  ADD COLUMN IF NOT EXISTS dsh_session_id text;

ALTER TABLE ai_task_contexts
  ADD COLUMN IF NOT EXISTS dsh_session_id text;

ALTER TABLE ai_mcp_runs
  ADD COLUMN IF NOT EXISTS active_context jsonb,
  ADD COLUMN IF NOT EXISTS available_actions jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE ai_leases
  ADD COLUMN IF NOT EXISTS access_token_expires_at timestamptz;

UPDATE ai_leases
SET access_token_expires_at = expires_at
WHERE access_token_expires_at IS NULL;

CREATE TABLE IF NOT EXISTS ai_team_runs (
  id uuid PRIMARY KEY,
  conversation_id text NOT NULL,
  caller_app_id text NOT NULL,
  actor_user_id text NOT NULL,
  actor_login text,
  coordinator_agent_slug text NOT NULL,
  participant_agent_slugs jsonb NOT NULL DEFAULT '[]'::jsonb,
  goal text NOT NULL,
  status text NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'awaiting_human', 'awaiting_confirmation', 'succeeded', 'failed', 'circuit_broken')),
  audience_scope jsonb NOT NULL DEFAULT '{"mode":"shared"}'::jsonb,
  root_mcp_run_id uuid REFERENCES ai_mcp_runs(run_id) ON DELETE SET NULL,
  card_message_id text,
  synthesis_markdown text,
  pending_question jsonb,
  pending_plan_token text,
  error_message text,
  usage jsonb NOT NULL DEFAULT '{"modelCalls":0,"inputTokens":0,"outputTokens":0,"totalTokens":0}'::jsonb,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  deadline_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_team_runs_conv_updated
  ON ai_team_runs (conversation_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_team_tasks (
  id uuid PRIMARY KEY,
  team_run_id uuid NOT NULL REFERENCES ai_team_runs(id) ON DELETE CASCADE,
  task_key text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  title text NOT NULL,
  instruction text NOT NULL DEFAULT '',
  assigned_agent_slug text NOT NULL,
  assigned_agent_name text NOT NULL,
  depends_on_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'awaiting_human', 'awaiting_confirmation', 'succeeded', 'failed', 'skipped')),
  summary text,
  result_markdown text,
  child_mcp_run_id uuid REFERENCES ai_mcp_runs(run_id) ON DELETE SET NULL,
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  outputs jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  plan_token text,
  question_prompt text,
  human_answer text,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  lease_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_run_id, task_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_team_tasks_run_order
  ON ai_team_tasks (team_run_id, sort_order ASC);
