#!/usr/bin/env bash
# Emits remote bash functions for PostgreSQL readiness, per-module DB/role
# provisioning, schema migrations, and App Factory platform registration.

emit_remote_migrate_helpers() {
  cat <<'MIGRATE_HELPERS'
MIGRATION_URL="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_DB}"

wait_for_postgres() {
  local i
  for i in $(seq 1 30); do
    if "${DC[@]}" exec -T postgres pg_isready -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" </dev/null >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "ERROR: PostgreSQL did not become ready within 30s." >&2
  return 1
}

ensure_db_app_grants() {
  local target_db="$1" target_user="$2"
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$target_db" \
    -v target_db="$target_db" \
    -v target_user="$target_user" \
    -v migrator_user="$POSTGRES_MIGRATOR_USER" <<'EOSQL'
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'target_db', :'target_user')\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'target_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'migrator_user', :'target_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'migrator_user', :'target_user')\gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'target_user')\gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'target_user')\gexec
EOSQL
}

ensure_module_db() {
  local mod_db="$1" mod_user="$2" mod_pass="$3"
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" \
    -v target_db="$mod_db" \
    -v target_user="$mod_user" \
    -v target_pass="$mod_pass" <<'EOSQL'
SELECT format('CREATE DATABASE %I', :'target_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'target_db')\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', :'target_user', :'target_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'target_user')\gexec
SELECT format('ALTER ROLE %I WITH PASSWORD %L', :'target_user', :'target_pass')\gexec
EOSQL
  ensure_db_app_grants "$mod_db" "$mod_user"
}

migrate_platform_api() {
  local app_user="${POSTGRES_APP_USER:-swhi_app}"
  "${DC[@]}" stop platform-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_MIGRATION_URL=${MIGRATION_URL}" platform-api node services/platform-api/dist/scripts/migrate.js </dev/null
  ensure_db_app_grants "$POSTGRES_DB" "$app_user"
}

migrate_production_api() {
  local prod_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_PROD_DB}"
  ensure_module_db "$POSTGRES_PROD_DB" "$POSTGRES_PROD_APP_USER" "$POSTGRES_PROD_APP_PASSWORD"
  "${DC[@]}" stop production-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${prod_url}" production-api node services/production-api/dist/scripts/migrate.js </dev/null
  if [[ "${SWHI_SEED_PRODUCTION_DEMO:-}" == "1" ]] || { [[ "${AUTH_PROVIDER:-local}" != "enterprise" ]] && [[ -z "${ENTERPRISE_BASE_URL:-}" ]]; }; then
    "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${prod_url}" production-api node services/production-api/dist/scripts/seed.js </dev/null
  else
    echo "    Enterprise mode detected (AUTH_PROVIDER=${AUTH_PROVIDER:-}, ENTERPRISE_BASE_URL set) — skipping production DEMO seed."
  fi
  ensure_module_db "$POSTGRES_PROD_DB" "$POSTGRES_PROD_APP_USER" "$POSTGRES_PROD_APP_PASSWORD"
}

migrate_file_api() {
  local files_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_FILES_DB}"
  ensure_module_db "$POSTGRES_FILES_DB" "$POSTGRES_FILES_APP_USER" "$POSTGRES_FILES_APP_PASSWORD"
  "${DC[@]}" stop file-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${files_url}" file-api node services/file-api/dist/scripts/migrate.js </dev/null
  ensure_module_db "$POSTGRES_FILES_DB" "$POSTGRES_FILES_APP_USER" "$POSTGRES_FILES_APP_PASSWORD"
}

migrate_factory_api() {
  local factory_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_FACTORY_DB}"
  ensure_module_db "$POSTGRES_FACTORY_DB" "$POSTGRES_FACTORY_APP_USER" "$POSTGRES_FACTORY_APP_PASSWORD"
  "${DC[@]}" stop factory-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${factory_url}" factory-api node services/app-factory/dist/scripts/migrate.js </dev/null
  ensure_module_db "$POSTGRES_FACTORY_DB" "$POSTGRES_FACTORY_APP_USER" "$POSTGRES_FACTORY_APP_PASSWORD"
}

migrate_message_api() {
  local msg_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_MSG_DB}"
  ensure_module_db "$POSTGRES_MSG_DB" "$POSTGRES_MSG_APP_USER" "$POSTGRES_MSG_APP_PASSWORD"
  "${DC[@]}" stop message-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${msg_url}" message-api node services/message-api/dist/scripts/migrate.js </dev/null
  ensure_module_db "$POSTGRES_MSG_DB" "$POSTGRES_MSG_APP_USER" "$POSTGRES_MSG_APP_PASSWORD"
}

register_message_app() {
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${MIGRATION_URL}" \
    -e "MESSAGE_PUBLIC_ORIGIN=${MESSAGE_PUBLIC_ORIGIN:?required}" \
    platform-api node services/platform-api/dist/scripts/register-official-app.js --app system.message --apply --origin "${MESSAGE_PUBLIC_ORIGIN}" </dev/null
}

migrate_ai_api() {
  local ai_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_AI_DB}"
  local legacy_factory_url=""
  if [[ -n "${POSTGRES_FACTORY_DB:-}" && -n "${FACTORY_MODEL_SETTINGS_SECRET:-}" ]]; then
    legacy_factory_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_FACTORY_DB}"
  fi
  ensure_module_db "$POSTGRES_AI_DB" "$POSTGRES_AI_APP_USER" "$POSTGRES_AI_APP_PASSWORD"
  "${DC[@]}" stop ai-api || true
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${ai_url}" \
    -e "AI_MODEL_SETTINGS_SECRET=${AI_MODEL_SETTINGS_SECRET:-}" \
    -e "LEGACY_FACTORY_DATABASE_URL=${legacy_factory_url}" \
    -e "LEGACY_FACTORY_MODEL_SETTINGS_SECRET=${FACTORY_MODEL_SETTINGS_SECRET:-}" \
    ai-api node services/ai-api/dist/scripts/migrate.js </dev/null
  ensure_module_db "$POSTGRES_AI_DB" "$POSTGRES_AI_APP_USER" "$POSTGRES_AI_APP_PASSWORD"
}

register_ai_app() {
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${MIGRATION_URL}" \
    -e "AI_PUBLIC_ORIGIN=${AI_PUBLIC_ORIGIN:?required}" \
    platform-api node services/platform-api/dist/scripts/register-official-app.js --app ai.workspace --apply --origin "${AI_PUBLIC_ORIGIN}" </dev/null
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" <<'EOSQL' >/dev/null
INSERT INTO app_grants (user_id, app_id, allowed_capabilities)
SELECT DISTINCT u.id, 'ai.workspace', ARRAY['window:title','theme:read','session:summary','navigation:receive','navigation:open-app']::text[]
FROM users u
WHERE u.status = 'active'
  AND (
    EXISTS (SELECT 1 FROM app_grants g WHERE g.user_id = u.id AND g.app_id = 'factory.workspace')
    OR EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role_name = 'platform_admin')
  )
ON CONFLICT (user_id, app_id) DO NOTHING;
EOSQL
}

register_factory_app() {
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${MIGRATION_URL}" \
    -e "FACTORY_PUBLIC_ORIGIN=${FACTORY_PUBLIC_ORIGIN:?required}" \
    -e "FACTORY_APP_GRANT_LOGINS=${FACTORY_APP_GRANT_LOGINS:-}" \
    platform-api node services/platform-api/dist/scripts/register-app-factory.js </dev/null
}

register_diagnostics_app_if_enabled() {
  local enabled="${DIAGNOSTICS_ENABLED:-false}"
  if [[ "${enabled,,}" == "true" || "${enabled}" == "1" ]]; then
    "${DC[@]}" run -T --rm --no-deps \
      -e "DATABASE_URL=${MIGRATION_URL}" \
      -e "DIAGNOSTICS_PUBLIC_ORIGIN=${DIAGNOSTICS_PUBLIC_ORIGIN:?required}" \
      -e "DIAGNOSTICS_APP_GRANT_LOGINS=${DIAGNOSTICS_APP_GRANT_LOGINS:-}" \
      platform-api node services/platform-api/dist/scripts/register-dev-diagnostics.js </dev/null
  else
    "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" \
      -c "UPDATE apps SET enabled = false, updated_at = now() WHERE id = 'dev.diagnostics' AND enabled = true;" </dev/null >/dev/null
  fi
}
MIGRATE_HELPERS
}
