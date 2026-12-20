-- 0001_message_init.sql
-- Independent Message Service schema: conversations, members, messages, structured mentions,
-- read cursors, business sessions, and PostgreSQL Transactional Outbox for SSE & BusinessEvent consumers.

CREATE TABLE IF NOT EXISTS msg_business_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_business_session_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL,
  user_login TEXT NOT NULL,
  user_display_name TEXT NOT NULL,
  user_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS msg_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL DEFAULT 'group' CHECK (kind IN ('direct', 'group', 'project')),
  title TEXT NOT NULL,
  project_id TEXT,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_msg_conversations_project
  ON msg_conversations (project_id)
  WHERE project_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS msg_conversation_members (
  conversation_id UUID NOT NULL REFERENCES msg_conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  last_read_seq BIGINT NOT NULL DEFAULT 0,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_msg_members_user
  ON msg_conversation_members (user_id, conversation_id);

CREATE TABLE IF NOT EXISTS msg_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seq BIGSERIAL NOT NULL,
  conversation_id UUID NOT NULL REFERENCES msg_conversations(id) ON DELETE CASCADE,
  sender_user_id UUID NOT NULL,
  sender_display_name TEXT NOT NULL,
  body TEXT NOT NULL,
  mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_task_id UUID,
  client_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_msg_messages_idempotency
  ON msg_messages (conversation_id, sender_user_id, client_message_id)
  WHERE client_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_msg_messages_conv_seq
  ON msg_messages (conversation_id, seq DESC);

CREATE TABLE IF NOT EXISTS msg_message_mentions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES msg_messages(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES msg_conversations(id) ON DELETE CASCADE,
  resource_provider TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  resource_version_id TEXT,
  resource_label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_msg_mentions_resource
  ON msg_message_mentions (resource_type, resource_id);

CREATE TABLE IF NOT EXISTS msg_event_outbox (
  seq BIGSERIAL PRIMARY KEY,
  event_id UUID NOT NULL DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  conversation_id UUID,
  actor_id TEXT NOT NULL,
  project_id TEXT,
  resource JSONB NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
