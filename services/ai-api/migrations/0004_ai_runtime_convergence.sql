-- 0004_ai_runtime_convergence.sql
-- Unifies `ai.workspace` under standard `ai_app_policies`, adds owner-bound expiring `ai_task_contexts`
-- for zero-truncation cross-surface handoff, and adds `ai_task_runs` (`run_id`) for task/tool observability.

INSERT INTO ai_app_policies (
  app_id,
  label,
  description,
  enabled,
  allowed_roles,
  max_model_calls_per_task,
  max_tokens_per_task,
  soft_tokens_per_task,
  daily_token_limit,
  deadline_minutes,
  on_budget_exceeded,
  updated_at
) VALUES (
  'ai.workspace',
  'AI 中心个人工作台',
  '企业员工个人跨应用智能查询、技术报告校审与变更方案起草工作台',
  true,
  '["chat", "reasoning", "vision", "structured"]'::jsonb,
  16,
  500000,
  0,
  0,
  5,
  'fail',
  now()
)
ON CONFLICT (app_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ai_task_contexts (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL,
  owner_login TEXT NOT NULL,
  source_app_id TEXT NOT NULL,
  conversation_id TEXT,
  agent_slug TEXT,
  audience_mode TEXT NOT NULL DEFAULT 'private',
  query TEXT NOT NULL DEFAULT '',
  assistant_summary TEXT,
  active_context JSONB,
  referenced_objects JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  plan_tokens JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_task_contexts_owner_exp
  ON ai_task_contexts (owner_user_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS ai_task_runs (
  run_id UUID PRIMARY KEY,
  task_id UUID,
  caller_app_id TEXT NOT NULL,
  agent_slug TEXT,
  actor_user_id TEXT,
  actor_login TEXT,
  correlation_id TEXT,
  model TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL,
  model_calls INTEGER NOT NULL DEFAULT 0,
  tool_calls INTEGER NOT NULL DEFAULT 0,
  failed_tool_calls INTEGER NOT NULL DEFAULT 0,
  permission_denied_count INTEGER NOT NULL DEFAULT 0,
  evidence_count INTEGER NOT NULL DEFAULT 0,
  mutation_plan_count INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  tool_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_task_runs_created_at
  ON ai_task_runs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_task_runs_agent_slug
  ON ai_task_runs (agent_slug, created_at DESC);
