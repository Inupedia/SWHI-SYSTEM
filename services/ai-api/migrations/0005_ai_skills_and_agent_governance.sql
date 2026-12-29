-- 0005_ai_skills_and_agent_governance.sql
-- ADR-040 Phase 1: Two-tier (org/personal) Agent & native SKILL.md governance,
-- out-of-repo immutable version snapshots, and purpose-bound short-lived MCP/model credentials.

ALTER TABLE ai_agents
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'org'
    CHECK (scope IN ('org', 'personal')),
  ADD COLUMN IF NOT EXISTS owner_user_id text,
  ADD COLUMN IF NOT EXISTS owner_login text,
  ADD COLUMN IF NOT EXISTS publish_status text NOT NULL DEFAULT 'published'
    CHECK (publish_status IN ('draft', 'pending_review', 'published')),
  ADD COLUMN IF NOT EXISTS skill_slugs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS allowed_child_agent_slugs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS max_delegation_depth integer NOT NULL DEFAULT 0
    CHECK (max_delegation_depth >= 0 AND max_delegation_depth <= 4),
  ADD COLUMN IF NOT EXISTS current_version integer NOT NULL DEFAULT 1
    CHECK (current_version >= 1),
  ADD COLUMN IF NOT EXISTS content_sha256 text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS storage_rel_path text;

CREATE INDEX IF NOT EXISTS idx_ai_agents_scope_owner
  ON ai_agents (scope, owner_user_id, publish_status);

CREATE TABLE IF NOT EXISTS ai_agent_versions (
  id uuid PRIMARY KEY,
  agent_id uuid NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  slug text NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  snapshot jsonb NOT NULL,
  content_sha256 text NOT NULL,
  summary text NOT NULL DEFAULT '',
  storage_rel_path text,
  created_by_user_id text,
  created_by_login text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (slug, version)
);

CREATE INDEX IF NOT EXISTS idx_ai_agent_versions_slug_ver
  ON ai_agent_versions (slug, version DESC);

CREATE TABLE IF NOT EXISTS ai_skills (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  scope text NOT NULL DEFAULT 'org'
    CHECK (scope IN ('org', 'personal')),
  owner_user_id text,
  owner_login text,
  publish_status text NOT NULL DEFAULT 'published'
    CHECK (publish_status IN ('draft', 'pending_review', 'published')),
  declared_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  instructions_markdown text NOT NULL,
  reference_files jsonb NOT NULL DEFAULT '[]'::jsonb,
  current_version integer NOT NULL DEFAULT 1 CHECK (current_version >= 1),
  content_sha256 text NOT NULL DEFAULT '',
  storage_rel_path text,
  enabled boolean NOT NULL DEFAULT true,
  built_in boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_skills_scope_owner
  ON ai_skills (scope, owner_user_id, publish_status);

CREATE TABLE IF NOT EXISTS ai_skill_versions (
  id uuid PRIMARY KEY,
  skill_id uuid NOT NULL REFERENCES ai_skills(id) ON DELETE CASCADE,
  slug text NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  snapshot jsonb NOT NULL,
  content_sha256 text NOT NULL,
  summary text NOT NULL DEFAULT '',
  storage_rel_path text,
  created_by_user_id text,
  created_by_login text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (slug, version)
);

CREATE INDEX IF NOT EXISTS idx_ai_skill_versions_slug_ver
  ON ai_skill_versions (slug, version DESC);

CREATE TABLE IF NOT EXISTS ai_mcp_runs (
  run_id uuid PRIMARY KEY,
  root_run_id uuid NOT NULL,
  parent_run_id uuid,
  delegation_depth integer NOT NULL DEFAULT 0 CHECK (delegation_depth >= 0),
  actor_user_id text NOT NULL,
  actor_login text,
  caller_app_id text NOT NULL,
  agent_slug text NOT NULL,
  agent_version integer NOT NULL DEFAULT 1,
  skill_versions jsonb NOT NULL DEFAULT '{}'::jsonb,
  runtime_version text NOT NULL DEFAULT '0.4.0-rc.1',
  policy_version text NOT NULL DEFAULT 'v1',
  audience_scope jsonb NOT NULL DEFAULT '{"mode":"private"}'::jsonb,
  allowed_tool_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  hard_caps jsonb NOT NULL,
  usage_counters jsonb NOT NULL DEFAULT '{"toolCalls":0,"mutationPlans":0,"modelCalls":0,"inputTokens":0,"outputTokens":0,"totalTokens":0}'::jsonb,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused_for_approval', 'completed', 'failed')),
  deadline_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_mcp_runs_root
  ON ai_mcp_runs (root_run_id);

CREATE TABLE IF NOT EXISTS ai_short_credentials (
  token_hash text PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES ai_mcp_runs(run_id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('model_proxy', 'mcp_tools')),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_short_credentials_run
  ON ai_short_credentials (run_id, purpose);
