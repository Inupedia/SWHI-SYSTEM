-- 0025_ai_tool_mutation_plans.sql
-- 1. Server-side persistence & unified execution state machine for cross-app AI mutation plans
--    (eliminates 16KB client token limits on 200-file batches and tracks pending/executing/succeeded/partially_succeeded/failed/unverified).
-- 2. Sync `files.workspace` AI tool input schemas (`versionId` & `sheetName` on `read_document`, `versionId` on `preview_or_open`).

CREATE TABLE IF NOT EXISTS ai_tool_mutation_plans (
  id uuid PRIMARY KEY,
  actor_user_id uuid NOT NULL,
  app_id text NOT NULL,
  tool_id text NOT NULL,
  title text NOT NULL,
  commit_payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending_confirmation'
    CHECK (status IN ('pending_confirmation', 'executing', 'succeeded', 'partially_succeeded', 'failed', 'unverified')),
  last_summary text,
  attempt_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_mutation_plans_actor_created
  ON ai_tool_mutation_plans (actor_user_id, created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ai_tool_mutation_plans TO swhi_app;
  END IF;
END $$;

UPDATE apps
SET manifest = jsonb_set(
      manifest,
      '{aiTools}',
      (
        SELECT jsonb_agg(
          CASE
            WHEN elem->>'id' = 'files.workspace.read_document' THEN
              jsonb_set(
                elem,
                '{inputSchema,properties}',
                (elem->'inputSchema'->'properties') || '{
                  "versionId": { "type": "string", "description": "可选指定文件历史版本 UUID（例如消息附件锁定的版本）", "maxLength": 64 },
                  "sheetName": { "type": "string", "description": "读取 Excel/ODS 表格时可选指定工作表名称（留空默认读取首表并列出全部工作表）", "maxLength": 80 }
                }'::jsonb
              )
            WHEN elem->>'id' = 'files.workspace.preview_or_open' THEN
              jsonb_set(
                elem,
                '{inputSchema,properties}',
                (elem->'inputSchema'->'properties') || '{
                  "versionId": { "type": "string", "description": "可选指定要预览的历史版本 UUID", "maxLength": 64 }
                }'::jsonb
              )
            ELSE elem
          END
        )
        FROM jsonb_array_elements(COALESCE(manifest->'aiTools', '[]'::jsonb)) AS elem
      )
    ),
    revision = revision + 1,
    updated_at = now()
WHERE id = 'files.workspace'
  AND jsonb_typeof(manifest->'aiTools') = 'array';
