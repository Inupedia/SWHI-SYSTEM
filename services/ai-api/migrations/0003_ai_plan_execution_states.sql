-- SWHI AI Platform V2.1 schema upgrade (`swhi_ai`)
-- Persist unified mutation plan execution states (`pending_confirmation`, `executing`, `succeeded`, `partially_succeeded`, `failed`, `unverified`)
-- on `ai_playground_messages` so UI cards, LLM history digests, and audit records share a single source of truth.

ALTER TABLE ai_playground_messages
  ADD COLUMN IF NOT EXISTS plan_states jsonb NOT NULL DEFAULT '{}'::jsonb;
