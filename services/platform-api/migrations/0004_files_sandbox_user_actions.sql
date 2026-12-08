UPDATE apps
SET manifest = jsonb_set(
      manifest, '{sandbox}',
      COALESCE(manifest->'sandbox', '{}'::jsonb) || '{"allowFileActions":true}'::jsonb
    ),
    revision = revision + 1
WHERE id = 'files.workspace'
  AND COALESCE(manifest->>'trustMode', 'trusted_internal') = 'trusted_internal'
  AND COALESCE(manifest->'sandbox'->'allowFileActions', 'false'::jsonb) <> 'true'::jsonb;
