-- 0026_ai_plan_leases_and_receipts.sql
-- 1. Execution leases (`lease_expires_at`), durable commit receipts (`execution_receipt`), and `run_id`
--    on `ai_tool_mutation_plans` for fail-closed, multi-instance two-phase AI mutations.
-- 2. Sync `charOffset` segmented continuation parameter onto `files.workspace.read_document`.

ALTER TABLE ai_tool_mutation_plans
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS execution_receipt jsonb,
  ADD COLUMN IF NOT EXISTS run_id text;

CREATE INDEX IF NOT EXISTS idx_ai_mutation_plans_executing_lease
  ON ai_tool_mutation_plans (status, lease_expires_at)
  WHERE status = 'executing';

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
                  "charOffset": { "type": "integer", "description": "分段续读起始字符偏移量（当上轮证据返回 nextCharOffset 时传入以继续读取后续章节正文）", "minimum": 0, "maximum": 2000000, "default": 0 }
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
