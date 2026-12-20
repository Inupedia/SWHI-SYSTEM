-- 0011_collaboration_layer.sql
-- Logical Collaboration Layer inside platform-api (ADR-028):
-- Unified resource relations, cross-app collaboration tasks (with sourceMessage/resource links),
-- and PostgreSQL Transactional Outbox for BusinessEvent consumers.

CREATE TABLE IF NOT EXISTS collab_resource_relations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_provider TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_version_id TEXT,
  source_label TEXT,
  relation_type TEXT NOT NULL
    CHECK (relation_type IN ('mentions', 'derived_from', 'attaches', 'tracks', 'references', 'blocks')),
  target_provider TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  target_version_id TEXT,
  target_label TEXT,
  project_id TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_collab_relations_source
  ON collab_resource_relations (source_type, source_id);

CREATE INDEX IF NOT EXISTS idx_collab_relations_target
  ON collab_resource_relations (target_type, target_id);

CREATE INDEX IF NOT EXISTS idx_collab_relations_project
  ON collab_resource_relations (project_id)
  WHERE project_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS collab_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'done', 'cancelled')),
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  project_id TEXT,
  assignee_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  creator_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  due_at TIMESTAMPTZ,
  source_ref JSONB,
  linked_resources JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_collab_tasks_project
  ON collab_tasks (project_id, status, updated_at DESC)
  WHERE project_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_collab_tasks_assignee
  ON collab_tasks (assignee_user_id, status, updated_at DESC)
  WHERE assignee_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS collab_event_outbox (
  seq BIGSERIAL PRIMARY KEY,
  event_id UUID NOT NULL DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  source TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  project_id TEXT,
  resource JSONB NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_collab_event_outbox_type
  ON collab_event_outbox (event_type, seq ASC);
