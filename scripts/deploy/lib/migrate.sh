#!/usr/bin/env bash
# Emits remote bash functions for PostgreSQL readiness, per-module DB/role
# provisioning, parallel schema migrations, and App Factory/official app registration.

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
    -v migrator_user="$POSTGRES_MIGRATOR_USER" <<'EOSQL' >/dev/null
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'target_db', :'target_user')\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'target_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'migrator_user', :'target_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'migrator_user', :'target_user')\gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'target_user')\gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'target_user')\gexec
EOSQL
}

ensure_module_db_role_only() {
  local mod_db="$1" mod_user="$2" mod_pass="$3"
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" \
    -v target_db="$mod_db" \
    -v target_user="$mod_user" \
    -v target_pass="$mod_pass" <<'EOSQL' >/dev/null
SELECT format('CREATE DATABASE %I', :'target_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'target_db')\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', :'target_user', :'target_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'target_user')\gexec
SELECT format('ALTER ROLE %I WITH PASSWORD %L', :'target_user', :'target_pass')\gexec
EOSQL
}

ensure_module_db() {
  local mod_db="$1" mod_user="$2" mod_pass="$3"
  ensure_module_db_role_only "$mod_db" "$mod_user" "$mod_pass"
  ensure_db_app_grants "$mod_db" "$mod_user"
}

migrate_platform_api() {
  local app_user="${POSTGRES_APP_USER:-swhi_app}"
  "${DC[@]}" stop platform-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_MIGRATION_URL=${MIGRATION_URL}" platform-api node services/platform-api/dist/scripts/migrate.js </dev/null
  ensure_db_app_grants "$POSTGRES_DB" "$app_user"
  record_migration_fp "platform-api"
}

migrate_production_api() {
  local skip_db_init="${1:-0}"
  local prod_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_PROD_DB}"
  if [[ "$skip_db_init" != "1" ]]; then
    ensure_module_db_role_only "$POSTGRES_PROD_DB" "$POSTGRES_PROD_APP_USER" "$POSTGRES_PROD_APP_PASSWORD"
  fi
  "${DC[@]}" stop production-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${prod_url}" production-api node services/production-api/dist/scripts/migrate.js </dev/null
  if [[ "${SWHI_SEED_PRODUCTION_DEMO:-}" == "1" ]] || { [[ "${AUTH_PROVIDER:-local}" != "enterprise" ]] && [[ -z "${ENTERPRISE_BASE_URL:-}" ]]; }; then
    "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${prod_url}" production-api node services/production-api/dist/scripts/seed.js </dev/null
  else
    echo "    Enterprise mode detected (AUTH_PROVIDER=${AUTH_PROVIDER:-}, ENTERPRISE_BASE_URL set) — skipping production DEMO seed."
  fi
  ensure_db_app_grants "$POSTGRES_PROD_DB" "$POSTGRES_PROD_APP_USER"
  record_migration_fp "production-api"
}

migrate_file_api() {
  local skip_db_init="${1:-0}"
  local files_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_FILES_DB}"
  if [[ "$skip_db_init" != "1" ]]; then
    ensure_module_db_role_only "$POSTGRES_FILES_DB" "$POSTGRES_FILES_APP_USER" "$POSTGRES_FILES_APP_PASSWORD"
  fi
  "${DC[@]}" stop file-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${files_url}" file-api node services/file-api/dist/scripts/migrate.js </dev/null
  ensure_db_app_grants "$POSTGRES_FILES_DB" "$POSTGRES_FILES_APP_USER"
  record_migration_fp "file-api"
}

migrate_factory_api() {
  local skip_db_init="${1:-0}"
  local factory_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_FACTORY_DB}"
  if [[ "$skip_db_init" != "1" ]]; then
    ensure_module_db_role_only "$POSTGRES_FACTORY_DB" "$POSTGRES_FACTORY_APP_USER" "$POSTGRES_FACTORY_APP_PASSWORD"
  fi
  "${DC[@]}" stop factory-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${factory_url}" factory-api node services/app-factory/dist/scripts/migrate.js </dev/null
  ensure_db_app_grants "$POSTGRES_FACTORY_DB" "$POSTGRES_FACTORY_APP_USER"
  record_migration_fp "factory-api"
}

migrate_message_api() {
  local skip_db_init="${1:-0}"
  local msg_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_MSG_DB}"
  if [[ "$skip_db_init" != "1" ]]; then
    ensure_module_db_role_only "$POSTGRES_MSG_DB" "$POSTGRES_MSG_APP_USER" "$POSTGRES_MSG_APP_PASSWORD"
  fi
  "${DC[@]}" stop message-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${msg_url}" message-api node services/message-api/dist/scripts/migrate.js </dev/null
  ensure_db_app_grants "$POSTGRES_MSG_DB" "$POSTGRES_MSG_APP_USER"
  record_migration_fp "message-api"
}

migrate_ai_api() {
  local skip_db_init="${1:-0}"
  local ai_url="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_AI_DB}"
  if [[ "$skip_db_init" != "1" ]]; then
    ensure_module_db_role_only "$POSTGRES_AI_DB" "$POSTGRES_AI_APP_USER" "$POSTGRES_AI_APP_PASSWORD"
  fi
  "${DC[@]}" stop ai-api || true
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${ai_url}" \
    ai-api node services/ai-api/dist/scripts/migrate.js </dev/null
  ensure_db_app_grants "$POSTGRES_AI_DB" "$POSTGRES_AI_APP_USER"
  record_migration_fp "ai-api"
}

# Run isolated module migrations in parallel after serial DB/role creation (avoids template1 lock).
run_parallel_module_migrations() {
  local modules=("$@")
  [[ "${#modules[@]}" -eq 0 ]] && return 0

  if [[ "${#modules[@]}" -eq 1 ]]; then
    case "${modules[0]}" in
      production-api) migrate_production_api 0 ;;
      file-api) migrate_file_api 0 ;;
      message-api) migrate_message_api 0 ;;
      ai-api) migrate_ai_api 0 ;;
      factory-api) migrate_factory_api 0 ;;
    esac
    return 0
  fi

  local mod
  for mod in "${modules[@]}"; do
    case "$mod" in
      production-api) ensure_module_db_role_only "$POSTGRES_PROD_DB" "$POSTGRES_PROD_APP_USER" "$POSTGRES_PROD_APP_PASSWORD" ;;
      file-api) ensure_module_db_role_only "$POSTGRES_FILES_DB" "$POSTGRES_FILES_APP_USER" "$POSTGRES_FILES_APP_PASSWORD" ;;
      message-api) ensure_module_db_role_only "$POSTGRES_MSG_DB" "$POSTGRES_MSG_APP_USER" "$POSTGRES_MSG_APP_PASSWORD" ;;
      ai-api) ensure_module_db_role_only "$POSTGRES_AI_DB" "$POSTGRES_AI_APP_USER" "$POSTGRES_AI_APP_PASSWORD" ;;
      factory-api) ensure_module_db_role_only "$POSTGRES_FACTORY_DB" "$POSTGRES_FACTORY_APP_USER" "$POSTGRES_FACTORY_APP_PASSWORD" ;;
    esac
  done

  echo "    Running ${#modules[@]} isolated module migration(s) in parallel: ${modules[*]}"
  local pids=() logs=() log_file
  for mod in "${modules[@]}"; do
    log_file="$(mktemp /tmp/swhi-migrate.XXXXXX)"
    logs+=("$log_file")
    (
      case "$mod" in
        production-api) migrate_production_api 1 ;;
        file-api) migrate_file_api 1 ;;
        message-api) migrate_message_api 1 ;;
        ai-api) migrate_ai_api 1 ;;
        factory-api) migrate_factory_api 1 ;;
      esac
    ) >"$log_file" 2>&1 &
    pids+=("$!")
  done

  local i failed=0
  for ((i = 0; i < ${#pids[@]}; i += 1)); do
    if ! wait "${pids[$i]}"; then
      echo "ERROR: Parallel migration FAILED for ${modules[$i]}:" >&2
      cat "${logs[$i]}" >&2 || true
      failed=1
    else
      sed "s/^/    [${modules[$i]}] /" "${logs[$i]}"
    fi
    rm -f "${logs[$i]}"
  done
  if [[ "$failed" -ne 0 ]]; then
    return 1
  fi
}

register_message_app() {
  pin_existing_tag_if_unplanned platform-api
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${MIGRATION_URL}" \
    -e "MESSAGE_PUBLIC_ORIGIN=${MESSAGE_PUBLIC_ORIGIN:?required}" \
    platform-api node services/platform-api/dist/scripts/register-official-app.js --app system.message --apply --origin "${MESSAGE_PUBLIC_ORIGIN}" </dev/null
  record_app_registration_fp "system.message" "${MESSAGE_PUBLIC_ORIGIN}" ""
}

register_ai_app() {
  pin_existing_tag_if_unplanned platform-api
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
  record_app_registration_fp "ai.workspace" "${AI_PUBLIC_ORIGIN}" ""
}

register_factory_app() {
  pin_existing_tag_if_unplanned platform-api
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${MIGRATION_URL}" \
    -e "FACTORY_PUBLIC_ORIGIN=${FACTORY_PUBLIC_ORIGIN:?required}" \
    -e "FACTORY_APP_GRANT_LOGINS=${FACTORY_APP_GRANT_LOGINS:-}" \
    platform-api node services/platform-api/dist/scripts/register-app-factory.js </dev/null
  record_app_registration_fp "factory.workspace" "${FACTORY_PUBLIC_ORIGIN}" "${FACTORY_APP_GRANT_LOGINS:-}"
}

register_diagnostics_app_if_enabled() {
  local enabled="${DIAGNOSTICS_ENABLED:-false}"
  if [[ "${enabled,,}" == "true" || "${enabled}" == "1" ]]; then
    pin_existing_tag_if_unplanned platform-api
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
