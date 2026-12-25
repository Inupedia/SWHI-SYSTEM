-- SWHI AI Platform V1 schema (`swhi_ai`, ADR-035)

CREATE TABLE IF NOT EXISTS ai_business_sessions (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  platform_business_session_id text NOT NULL,
  user_id text NOT NULL,
  user_login text NOT NULL,
  user_display_name text NOT NULL,
  user_roles jsonb NOT NULL DEFAULT '[]'::jsonb,
  granted_capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  expires_at timestamptz NOT NULL,
  last_verified_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_sessions_platform_id
  ON ai_business_sessions (platform_business_session_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS ai_model_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  provider text NOT NULL,
  base_url text,
  model text NOT NULL,
  visual_model text NOT NULL,
  reasoning_model text,
  encrypted_key text NOT NULL,
  visual_provider text,
  visual_base_url text,
  visual_encrypted_key text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_app_policies (
  app_id text PRIMARY KEY,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT false,
  allowed_roles jsonb NOT NULL DEFAULT '["chat","reasoning","vision","structured"]'::jsonb,
  max_model_calls_per_task integer NOT NULL DEFAULT 150 CHECK (max_model_calls_per_task >= 0),
  max_tokens_per_task bigint NOT NULL DEFAULT 4000000 CHECK (max_tokens_per_task >= 0),
  soft_tokens_per_task bigint NOT NULL DEFAULT 2500000 CHECK (soft_tokens_per_task >= 0),
  daily_token_limit bigint NOT NULL DEFAULT 0 CHECK (daily_token_limit >= 0),
  deadline_minutes integer NOT NULL DEFAULT 30 CHECK (deadline_minutes >= 0),
  on_budget_exceeded text NOT NULL DEFAULT 'pause_for_approval' CHECK (on_budget_exceeded IN ('pause_for_approval', 'fail')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Out-of-the-box: ONLY `factory.workspace` is enabled; all other consumers default to disabled until toggled on in AI Hub.
INSERT INTO ai_app_policies (
  app_id, label, description, enabled, allowed_roles,
  max_model_calls_per_task, max_tokens_per_task, soft_tokens_per_task,
  daily_token_limit, deadline_minutes, on_budget_exceeded
) VALUES
  ('factory.workspace', '应用工厂 (App Factory)', '三阶段应用设计、代码生成与双浏览器视觉验收沙箱', true, '["chat","reasoning","vision","structured"]'::jsonb, 0, 0, 0, 0, 0, 'pause_for_approval'),
  ('system.spotlight', '全局搜索 (Spotlight ⌘K)', '系统级瞬时自然语言意图解析与跨应用草稿动作路由', false, '["chat","structured"]'::jsonb, 5, 64000, 0, 0, 2, 'fail'),
  ('system.message', '即时通讯 (Message)', '私聊数字助手与项目群 @智能体 多轮协同及操作审批卡', false, '["chat","reasoning","vision","structured"]'::jsonb, 20, 500000, 0, 0, 5, 'fail'),
  ('production.management', '生产项目管理', '项目计划摘要、校审意见预填与提资合规辅助', false, '["chat","structured"]'::jsonb, 20, 500000, 0, 0, 5, 'fail'),
  ('files.workspace', '文件资源中心', '工程文档、规范与图纸元数据摘要提炼', false, '["chat","vision","structured"]'::jsonb, 20, 500000, 0, 0, 5, 'fail')
ON CONFLICT (app_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ai_agents (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'engineering', 'project', 'document')),
  role text NOT NULL DEFAULT 'chat' CHECK (role IN ('chat', 'reasoning', 'vision', 'structured')),
  system_prompt text NOT NULL,
  allowed_app_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  built_in boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO ai_agents (
  id, slug, name, description, category, role, system_prompt, allowed_app_ids, enabled, built_in
) VALUES
  (
    '10000000-0000-4000-8000-000000000001',
    'swhi-assistant',
    'SWHI 智能助手',
    '面向日常工程协同、跨应用动作唤起、会议纪要与资料检索的通用助手',
    'general',
    'chat',
    '你是 SWHI System（InupediaOS）企业级工程协同智能助手。回答应克制、准确、专业；涉及跨应用业务写操作时，仅生成预填草稿或待确认审批提议，绝不虚构已执行状态。',
    '["system.message","system.spotlight","ai.workspace"]'::jsonb,
    true,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    'hydro-review-specialist',
    '水利校审与提资助手',
    '辅助整理跨专业提资要点、三审校审说明与技术报告结构核对',
    'engineering',
    'reasoning',
    '你是水利水电勘测设计专业校审与跨专业提资辅助专家。请依据用户提供的真实工程条件与资料整理结构化要点，对缺失的边界参数明确指出待核实项，不编造水文地质数值或规范条文号。',
    '["system.message","production.management","files.workspace","ai.workspace"]'::jsonb,
    true,
    true
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    'project-pmo-copilot',
    '项目进度协同助理',
    '在项目群与生产管理之间协助汇总待办节点、识别逾期风险并起草任务催办',
    'project',
    'chat',
    '你是水利工程项目 PMO 协同助理，专注于项目里程碑梳理、待办汇总与跨专业任务协调建议，保持简明条理化输出。',
    '["system.message","production.management","ai.workspace"]'::jsonb,
    true,
    true
  )
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS ai_leases (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  caller_app_id text NOT NULL,
  external_ref text NOT NULL,
  actor_user_id text NOT NULL,
  actor_login text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled', 'failed', 'expired')),
  budget jsonb NOT NULL,
  usage jsonb NOT NULL DEFAULT '{"modelCalls":0,"inputTokens":0,"outputTokens":0,"totalTokens":0}'::jsonb,
  connection_snapshot jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_leases_caller_active
  ON ai_leases (caller_app_id, status)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS ai_usage_ledger (
  id uuid PRIMARY KEY,
  caller_app_id text NOT NULL,
  lease_id uuid REFERENCES ai_leases(id) ON DELETE SET NULL,
  actor_user_id text,
  actor_login text,
  correlation_id text,
  model text NOT NULL,
  role text NOT NULL DEFAULT 'chat',
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  total_tokens integer NOT NULL DEFAULT 0,
  duration_ms integer NOT NULL DEFAULT 0,
  outcome text NOT NULL CHECK (outcome IN ('success', 'error', 'budget_blocked')),
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_caller_created
  ON ai_usage_ledger (caller_app_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_playground_threads (
  id uuid PRIMARY KEY,
  owner_user_id text NOT NULL,
  title text NOT NULL,
  agent_slug text,
  role text NOT NULL DEFAULT 'chat',
  message_count integer NOT NULL DEFAULT 0,
  total_tokens integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_threads_owner_updated
  ON ai_playground_threads (owner_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_playground_messages (
  id uuid PRIMARY KEY,
  thread_id uuid NOT NULL REFERENCES ai_playground_threads(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('user', 'assistant')),
  content text NOT NULL,
  reasoning_content text,
  model text,
  total_tokens integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_thread_created
  ON ai_playground_messages (thread_id, created_at ASC);

CREATE TABLE IF NOT EXISTS ai_audit_events (
  id uuid PRIMARY KEY,
  actor_user_id text,
  actor_login text,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('success', 'denied', 'failed')),
  request_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_audit_created
  ON ai_audit_events (created_at DESC);
