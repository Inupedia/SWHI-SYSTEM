-- App Factory V1 control-plane schema (isolated swhi_factory database)
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS factory_sessions (
  id UUID PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  platform_business_session_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_login TEXT NOT NULL,
  user_display_name TEXT NOT NULL,
  user_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  granted_capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS factory_sessions_expiry_idx ON factory_sessions (expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS factory_creations (
  id UUID PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  owner_login TEXT NOT NULL,
  app_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  requirement TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'uninstalled')),
  installed_version_id UUID,
  latest_job_id UUID,
  latest_version_id UUID,
  catalog_revision INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS factory_creations_owner_idx
  ON factory_creations (owner_user_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS factory_origins (
  app_id TEXT PRIMARY KEY,
  official_origin TEXT NOT NULL UNIQUE,
  port INTEGER NOT NULL UNIQUE,
  allocated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS factory_jobs (
  id UUID PRIMARY KEY,
  creation_id UUID NOT NULL REFERENCES factory_creations(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('create', 'refine')),
  attempt INTEGER NOT NULL DEFAULT 1,
  stage TEXT NOT NULL DEFAULT 'design' CHECK (stage IN ('design', 'build', 'ship')),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'cancelling', 'cancelled', 'failed', 'blocked', 'succeeded')),
  requirement TEXT NOT NULL,
  requirement_version INTEGER NOT NULL DEFAULT 1,
  feedback TEXT,
  base_version_id UUID,
  app_id TEXT NOT NULL,
  version TEXT NOT NULL,
  budget JSONB NOT NULL,
  usage JSONB NOT NULL DEFAULT '{"modelCalls":0,"inputTokens":0,"outputTokens":0,"subagents":0,"startedAt":null,"finishedAt":null,"durationMs":null}'::jsonb,
  preview_id UUID,
  candidate_version_id UUID,
  error JSONB,
  cancel_requested_at TIMESTAMPTZ,
  lease_owner TEXT,
  lease_epoch INTEGER NOT NULL DEFAULT 0,
  lease_expires_at TIMESTAMPTZ,
  runner_token_hash TEXT,
  dsh_home TEXT,
  workspace_path TEXT,
  artifact_dir TEXT,
  dsh_session_id TEXT,
  idempotency_key TEXT NOT NULL,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS factory_jobs_queue_idx ON factory_jobs (status, created_at) WHERE status IN ('queued');
CREATE INDEX IF NOT EXISTS factory_jobs_creation_idx ON factory_jobs (creation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS factory_job_events (
  job_id UUID NOT NULL REFERENCES factory_jobs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  type TEXT NOT NULL,
  stage TEXT,
  at TIMESTAMPTZ NOT NULL,
  message TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (job_id, seq)
);
CREATE INDEX IF NOT EXISTS factory_job_events_at_idx ON factory_job_events (job_id, at);

CREATE TABLE IF NOT EXISTS factory_artifacts (
  id UUID PRIMARY KEY,
  job_id UUID NOT NULL REFERENCES factory_jobs(id) ON DELETE CASCADE,
  creation_id UUID NOT NULL,
  version_id UUID,
  kind TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size BIGINT NOT NULL,
  relative_path TEXT NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (job_id, kind, sha256)
);
CREATE INDEX IF NOT EXISTS factory_artifacts_creation_idx ON factory_artifacts (creation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS factory_versions (
  id UUID PRIMARY KEY,
  creation_id UUID NOT NULL REFERENCES factory_creations(id) ON DELETE CASCADE,
  job_id UUID NOT NULL,
  app_id TEXT NOT NULL,
  version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'candidate'
    CHECK (status IN ('candidate', 'approved', 'installed', 'superseded', 'revoked', 'failed')),
  manifest JSONB,
  official_origin TEXT NOT NULL,
  preview_origin TEXT,
  source_sha256 TEXT,
  manifest_sha256 TEXT,
  artifact_sha256 TEXT,
  dist_relative_path TEXT,
  gates JSONB,
  reports JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  installed_at TIMESTAMPTZ,
  UNIQUE (creation_id, version)
);
CREATE INDEX IF NOT EXISTS factory_versions_creation_idx ON factory_versions (creation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS factory_previews (
  id UUID PRIMARY KEY,
  creation_id UUID NOT NULL REFERENCES factory_creations(id) ON DELETE CASCADE,
  version_id UUID NOT NULL,
  job_id UUID NOT NULL,
  owner_user_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  port INTEGER NOT NULL,
  artifact_relative_path TEXT NOT NULL,
  artifact_sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS factory_previews_owner_idx ON factory_previews (owner_user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS factory_previews_port_active_idx
  ON factory_previews (port) WHERE status = 'ready';

CREATE TABLE IF NOT EXISTS factory_operations (
  id UUID PRIMARY KEY,
  creation_id UUID NOT NULL REFERENCES factory_creations(id) ON DELETE CASCADE,
  job_id UUID,
  owner_user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('install', 'update', 'rollback', 'uninstall')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'preparing', 'checking', 'activating', 'completed', 'failed', 'blocked')),
  version_id UUID,
  version TEXT,
  expected_revision INTEGER,
  catalog_revision INTEGER,
  message TEXT NOT NULL DEFAULT '',
  error JSONB,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS factory_operations_creation_idx ON factory_operations (creation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS factory_gateway_tickets (
  id UUID PRIMARY KEY,
  ticket_hash TEXT NOT NULL UNIQUE,
  app_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  user_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('release', 'preview')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS factory_gateway_tickets_expiry_idx ON factory_gateway_tickets (expires_at);

CREATE TABLE IF NOT EXISTS factory_audit_events (
  id UUID PRIMARY KEY,
  actor_user_id TEXT,
  actor_login TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  outcome TEXT NOT NULL,
  request_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS factory_audit_events_actor_idx ON factory_audit_events (actor_user_id, created_at DESC);
