-- 0014_grant_collab_navigation.sql
-- Idempotently grant cross-app navigation (`navigation:open-app`) to first-party
-- collaboration apps (`production.management`, `files.workspace`, `system.message`)
-- and `files:reveal` to `system.message`.

DO $$
DECLARE
  target_apps CONSTANT TEXT[] := ARRAY['production.management', 'files.workspace', 'system.message'];
  nav_caps CONSTANT TEXT[] := ARRAY['navigation:open-app'];
  msg_extra_caps CONSTANT TEXT[] := ARRAY['files:reveal'];
BEGIN
  UPDATE apps
  SET manifest = jsonb_set(
        manifest,
        '{capabilities}',
        (
          SELECT jsonb_agg(DISTINCT cap ORDER BY cap)
          FROM (
            SELECT jsonb_array_elements_text(COALESCE(manifest->'capabilities', '[]'::jsonb)) AS cap
            UNION
            SELECT unnest(nav_caps) AS cap
          ) merged
        )
      ),
      revision = revision + 1,
      updated_at = now()
  WHERE id = ANY(target_apps)
    AND NOT (COALESCE(manifest->'capabilities', '[]'::jsonb) ?& nav_caps);

  UPDATE app_grants
  SET allowed_capabilities = (
        SELECT array_agg(DISTINCT cap ORDER BY cap)
        FROM (
          SELECT unnest(allowed_capabilities) AS cap
          UNION
          SELECT unnest(nav_caps) AS cap
        ) merged
      ),
      updated_at = now()
  WHERE app_id = ANY(target_apps)
    AND NOT (allowed_capabilities @> nav_caps);

  UPDATE apps
  SET manifest = jsonb_set(
        manifest,
        '{capabilities}',
        (
          SELECT jsonb_agg(DISTINCT cap ORDER BY cap)
          FROM (
            SELECT jsonb_array_elements_text(COALESCE(manifest->'capabilities', '[]'::jsonb)) AS cap
            UNION
            SELECT unnest(msg_extra_caps) AS cap
          ) merged
        )
      ),
      revision = revision + 1,
      updated_at = now()
  WHERE id = 'system.message'
    AND NOT (COALESCE(manifest->'capabilities', '[]'::jsonb) ?& msg_extra_caps);

  UPDATE app_grants
  SET allowed_capabilities = (
        SELECT array_agg(DISTINCT cap ORDER BY cap)
        FROM (
          SELECT unnest(allowed_capabilities) AS cap
          UNION
          SELECT unnest(msg_extra_caps) AS cap
        ) merged
      ),
      updated_at = now()
  WHERE app_id = 'system.message'
    AND NOT (allowed_capabilities @> msg_extra_caps);
END
$$;
