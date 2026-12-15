-- 0009_rename_production_management_app.sql
-- Idempotently rename appId `s01.production` -> `production.management` across platform tables.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM apps WHERE id = 's01.production') THEN
    INSERT INTO apps (id, manifest, enabled, revision, created_at, updated_at)
    SELECT
      'production.management',
      replace(manifest::text, 's01.production', 'production.management')::jsonb,
      enabled,
      revision,
      created_at,
      now()
    FROM apps
    WHERE id = 's01.production'
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO app_grants (user_id, app_id, allowed_capabilities, granted_by, created_at, updated_at, granted_permissions)
    SELECT
      user_id,
      'production.management',
      allowed_capabilities,
      granted_by,
      created_at,
      now(),
      granted_permissions
    FROM app_grants
    WHERE app_id = 's01.production'
    ON CONFLICT (user_id, app_id) DO NOTHING;

    UPDATE business_session_bindings
    SET app_id = 'production.management'
    WHERE app_id = 's01.production';

    UPDATE app_launch_tickets
    SET app_id = 'production.management'
    WHERE app_id = 's01.production';

    UPDATE notifications
    SET source_app_id = 'production.management',
        action = CASE
          WHEN action IS NULL THEN NULL
          ELSE replace(action::text, 's01.production', 'production.management')::jsonb
        END
    WHERE source_app_id = 's01.production'
       OR (action IS NOT NULL AND action::text LIKE '%s01.production%');

    DELETE FROM app_grants WHERE app_id = 's01.production';
    DELETE FROM apps WHERE id = 's01.production';
  END IF;

  UPDATE user_preferences
  SET preferences = replace(preferences::text, 's01.production', 'production.management')::jsonb,
      updated_at = now()
  WHERE preferences::text LIKE '%s01.production%';
END
$$;
