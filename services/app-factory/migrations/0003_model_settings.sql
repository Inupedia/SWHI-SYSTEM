CREATE TABLE factory_model_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  provider text NOT NULL CHECK (provider IN ('deepseek', 'qwen', 'kimi', 'glm')),
  model text NOT NULL,
  visual_model text NOT NULL,
  encrypted_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
