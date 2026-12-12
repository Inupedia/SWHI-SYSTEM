ALTER TABLE factory_model_settings
  DROP CONSTRAINT IF EXISTS factory_model_settings_provider_check;

ALTER TABLE factory_model_settings
  ADD CONSTRAINT factory_model_settings_provider_check
  CHECK (provider IN ('deepseek', 'qwen', 'kimi', 'glm', 'custom'));

ALTER TABLE factory_model_settings
  ADD COLUMN IF NOT EXISTS base_url TEXT,
  ADD COLUMN IF NOT EXISTS reasoning_model TEXT,
  ADD COLUMN IF NOT EXISTS visual_provider TEXT
    CHECK (visual_provider IS NULL OR visual_provider IN ('deepseek', 'qwen', 'kimi', 'glm', 'custom')),
  ADD COLUMN IF NOT EXISTS visual_base_url TEXT,
  ADD COLUMN IF NOT EXISTS visual_encrypted_key TEXT;
