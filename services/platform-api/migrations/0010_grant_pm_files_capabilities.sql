-- 0010_grant_pm_files_capabilities.sql
-- Idempotently grant cross-app Files capabilities (`files:pick`, `files:open`, `files:preview`, `files:reveal`)
-- to the first-party `production.management` application manifest and active app grants.

DO $$
DECLARE
  required_caps CONSTANT TEXT[] := ARRAY['files:pick', 'files:open', 'files:preview', 'files:reveal'];
BEGIN
  -- 1. Upgrade `apps.manifest.capabilities` for `production.management`
  UPDATE apps
  SET manifest = jsonb_set(
        manifest,
        '{capabilities}',
        (
          SELECT jsonb_agg(DISTINCT cap ORDER BY cap)
          FROM (
            SELECT jsonb_array_elements_text(COALESCE(manifest->'capabilities', '[]'::jsonb)) AS cap
            UNION
            SELECT unnest(required_caps) AS cap
          ) merged
        )
      ),
      revision = revision + 1,
      updated_at = now()
  WHERE id = 'production.management'
    AND NOT (
      COALESCE(manifest->'capabilities', '[]'::jsonb) ?& required_caps
    );

  -- 2. Sync existing `app_grants.allowed_capabilities` for `production.management`
  UPDATE app_grants
  SET allowed_capabilities = (
        SELECT array_agg(DISTINCT cap ORDER BY cap)
        FROM (
          SELECT unnest(allowed_capabilities) AS cap
          UNION
          SELECT unnest(required_caps) AS cap
        ) merged
      ),
      updated_at = now()
  WHERE app_id = 'production.management'
    AND NOT (allowed_capabilities @> required_caps);
END
$$;
