-- 0006_drop_legacy_model_and_budget_tables.sql
-- Model credentials and per-app quota governance are owned exclusively by services/ai-api (swhi_ai, ADR-035).
-- Drops residual encrypted provider keys (`factory_model_settings`) and unused `factory_budget_settings`.

DROP TABLE IF EXISTS factory_budget_settings;
DROP TABLE IF EXISTS factory_model_settings;
