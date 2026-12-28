-- 0023_remove_ai_static_spotlight_commands.sql
-- Remove static `spotlightCommands` ("应用快捷入口") from registered app manifests so Spotlight only presents apps, open-app dynamic commands, system commands, and AI execution.

UPDATE apps
SET manifest = manifest - 'spotlightCommands',
    revision = revision + 1,
    updated_at = now()
WHERE manifest ? 'spotlightCommands';
