-- Design-stage prototype preview support and persistent admin budget policy

ALTER TABLE factory_previews
  ADD COLUMN IF NOT EXISTS preview_stage TEXT NOT NULL DEFAULT 'release'
  CHECK (preview_stage IN ('prototype', 'release'));

CREATE TABLE IF NOT EXISTS factory_budget_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  max_model_calls INTEGER NOT NULL DEFAULT 0 CHECK (max_model_calls >= 0 AND max_model_calls <= 10000),
  max_tokens BIGINT NOT NULL DEFAULT 0 CHECK (max_tokens >= 0 AND max_tokens <= 500000000),
  soft_tokens BIGINT NOT NULL DEFAULT 0 CHECK (soft_tokens >= 0 AND soft_tokens <= 500000000),
  deadline_minutes INTEGER NOT NULL DEFAULT 0 CHECK (deadline_minutes >= 0 AND deadline_minutes <= 1440),
  on_budget_exceeded TEXT NOT NULL DEFAULT 'pause_for_approval'
    CHECK (on_budget_exceeded IN ('pause_for_approval', 'fail')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
