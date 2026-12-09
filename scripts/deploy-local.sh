#!/usr/bin/env bash
set -euo pipefail

# One-command incremental Docker deployment to a configured SSH target (P1-04).
# Reads private host/dir settings from `.env.deploy.local` (gitignored; see `.env.deploy.example`).
# Usage:
#   pnpm deploy:local                # Sync changed files, rebuild & update API + Web + S01, run migrations
#   pnpm deploy:local:web            # Ultra-fast System shell frontend-only rebuild & hot swap
#   pnpm deploy:local:s01            # Ultra-fast S01 app-only rebuild & hot swap
#   pnpm deploy:local:files          # Files + Office preview and required System host / Platform updates
#   pnpm deploy:local:api            # Ultra-fast API-only rebuild, migrate & hot swap
#   pnpm deploy:local:sdk            # Deploy with optional independent-origin SDK test app
#   pnpm deploy:local -- --status    # Show container status and health
#   pnpm deploy:local -- --logs      # Tail recent container logs (optional service name)
#   pnpm deploy:local -- --down      # Stop containers (preserves PostgreSQL data volume)

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -f "${ROOT_DIR}/.env.deploy.local" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${ROOT_DIR}/.env.deploy.local"
  set +a
fi

SSH_HOST="${SWHI_DEPLOY_HOST:-}"
REMOTE_DIR="${SWHI_REMOTE_DIR:-}"
SYSTEM_PORT="${SYSTEM_HTTP_PORT:-3080}"
SDK_PORT="${SDK_TEST_HTTP_PORT:-3081}"
S01_PORT="${S01_HTTP_PORT:-3082}"
FILES_PORT="${FILES_HTTP_PORT:-3083}"
COMPOSE_FILE="infra/compose.local-server.yml"
ENV_FILE=".env.local-server"

if [[ -z "$SSH_HOST" || -z "$REMOTE_DIR" ]]; then
  echo "ERROR: Missing SWHI_DEPLOY_HOST or SWHI_REMOTE_DIR." >&2
  echo "Copy .env.deploy.example to .env.deploy.local (gitignored) or set env vars." >&2
  exit 1
fi

MODE="all"
WITH_SDK_DEMO=0
LOG_SERVICE=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --)
      shift
      ;;
    --web)
      MODE="web"
      shift
      ;;
    --s01)
      MODE="s01"
      shift
      ;;
    --files)
      MODE="files"
      shift
      ;;
    --api)
      MODE="api"
      shift
      ;;
    --sdk-demo)
      WITH_SDK_DEMO=1
      shift
      ;;
    --status)
      MODE="status"
      shift
      ;;
    --logs)
      MODE="logs"
      if [[ $# -gt 1 && "${2}" != --* ]]; then
        LOG_SERVICE="$2"
        shift
      fi
      shift
      ;;
    --down)
      MODE="down"
      shift
      ;;
    -h|--help)
      sed -n '4,14p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

REMOTE_IP="$(ssh -G "$SSH_HOST" | awk '/^hostname / { print $2; exit }')"
if [[ -z "$REMOTE_IP" ]]; then
  REMOTE_IP="$SSH_HOST"
fi

if [[ "$MODE" == "status" ]]; then
  ssh "$SSH_HOST" "cd '$REMOTE_DIR' && docker compose --env-file '$ENV_FILE' -f '$COMPOSE_FILE' --profile sdk-demo ps && echo '--- Health ---' && curl -sS http://127.0.0.1:${SYSTEM_PORT}/health/ready && echo ''"
  exit 0
fi

if [[ "$MODE" == "logs" ]]; then
  ssh "$SSH_HOST" "cd '$REMOTE_DIR' && docker compose --env-file '$ENV_FILE' -f '$COMPOSE_FILE' --profile sdk-demo logs --tail=80 -f ${LOG_SERVICE}"
  exit 0
fi

if [[ "$MODE" == "down" ]]; then
  ssh "$SSH_HOST" "cd '$REMOTE_DIR' && docker compose --env-file '$ENV_FILE' -f '$COMPOSE_FILE' --profile sdk-demo down"
  echo "Stopped SWHI System containers on ${SSH_HOST} (PostgreSQL volume preserved)."
  exit 0
fi

echo "==> [1/4] Syncing source changes to ${SSH_HOST}:${REMOTE_DIR} ..."
ssh "$SSH_HOST" "mkdir -p '$REMOTE_DIR'"
rsync -az --delete \
  --exclude='.git' \
  --exclude='.github' \
  --exclude='.turbo' \
  --exclude='node_modules' \
  --exclude='**/node_modules' \
  --exclude='**/dist' \
  --exclude='**/coverage' \
  --exclude='test-results' \
  --exclude='playwright-report' \
  --exclude='docs/sprints/s7-screenshots' \
  --exclude='tests/e2e/__screenshots__' \
  --exclude='docs/upstream/screenshots' \
  --exclude='.env' \
  --exclude='.env.local' \
  --exclude='.env.deploy.local' \
  --exclude='.env.local-server' \
  --exclude='.DS_Store' \
  "$ROOT_DIR/" "${SSH_HOST}:${REMOTE_DIR}/"

echo "==> [2/4] Ensuring remote secrets and dynamic CSP env (${ENV_FILE}) ..."
ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" "$REMOTE_IP" "$SYSTEM_PORT" "$SDK_PORT" "$S01_PORT" "$FILES_PORT" <<'REMOTE_ENV'
set -euo pipefail
REMOTE_DIR="$1"
ENV_FILE="$2"
REMOTE_IP="$3"
SYSTEM_PORT="$4"
SDK_PORT="$5"
S01_PORT="$6"
FILES_PORT="$7"
cd "$REMOTE_DIR"

chmod +x infra/postgres/init-roles.sh scripts/deploy-local.sh 2>/dev/null || true
S01_ORIGIN="http://${REMOTE_IP}:${S01_PORT}"
FILES_ORIGIN="http://${REMOTE_IP}:${FILES_PORT}"

if [[ ! -f "$ENV_FILE" ]]; then
  MIGRATOR_PASS="$(openssl rand -hex 20)"
  APP_PASS="$(openssl rand -hex 20)"
  CSRF_SECRET="$(openssl rand -hex 32)"
  cat > "$ENV_FILE" <<EOF
# Auto-generated runtime environment for SWHI System (DO NOT COMMIT)
POSTGRES_DB=swhi_system
POSTGRES_MIGRATOR_USER=swhi_migrator
POSTGRES_MIGRATOR_PASSWORD=${MIGRATOR_PASS}
POSTGRES_APP_USER=swhi_app
POSTGRES_APP_PASSWORD=${APP_PASS}
SESSION_CSRF_SECRET=${CSRF_SECRET}
SYSTEM_HTTP_PORT=${SYSTEM_PORT}
SDK_TEST_HTTP_PORT=${SDK_PORT}
S01_HTTP_PORT=${S01_PORT}
FILES_HTTP_PORT=${FILES_PORT}
SYSTEM_PUBLIC_ORIGIN=http://${REMOTE_IP}:${SYSTEM_PORT}
TRUSTED_ORIGINS=http://${REMOTE_IP}:${SYSTEM_PORT},http://127.0.0.1:${SYSTEM_PORT},http://localhost:${SYSTEM_PORT}
ALLOWED_APP_ORIGINS=http://${REMOTE_IP}:${SDK_PORT},${S01_ORIGIN},${FILES_ORIGIN}
CSP_FRAME_SRC_ORIGINS="http://${REMOTE_IP}:${SDK_PORT} ${S01_ORIGIN} ${FILES_ORIGIN}"
EOF
  chmod 600 "$ENV_FILE"
  echo "    Created new ${ENV_FILE} with cryptographically random secrets."
else
  # Backfill public origin, S01 & Files origins without disturbing existing credentials.
  if ! grep -q '^SYSTEM_PUBLIC_ORIGIN=' "$ENV_FILE"; then
    echo "SYSTEM_PUBLIC_ORIGIN=http://${REMOTE_IP}:${SYSTEM_PORT}" >> "$ENV_FILE"
  fi
  if ! grep -q '^S01_HTTP_PORT=' "$ENV_FILE"; then
    echo "S01_HTTP_PORT=${S01_PORT}" >> "$ENV_FILE"
  fi
  if ! grep -q '^FILES_HTTP_PORT=' "$ENV_FILE"; then
    echo "FILES_HTTP_PORT=${FILES_PORT}" >> "$ENV_FILE"
  fi
  ALLOWED_LINE="$(grep '^ALLOWED_APP_ORIGINS=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
  if [[ ",${ALLOWED_LINE}," != *",${S01_ORIGIN},"* ]]; then
    ALLOWED_LINE="${ALLOWED_LINE:+${ALLOWED_LINE},}${S01_ORIGIN}"
  fi
  if [[ ",${ALLOWED_LINE}," != *",${FILES_ORIGIN},"* ]]; then
    ALLOWED_LINE="${ALLOWED_LINE:+${ALLOWED_LINE},}${FILES_ORIGIN}"
  fi
  grep -v '^ALLOWED_APP_ORIGINS=' "$ENV_FILE" > "${ENV_FILE}.tmp"
  echo "ALLOWED_APP_ORIGINS=${ALLOWED_LINE}" >> "${ENV_FILE}.tmp"
  mv "${ENV_FILE}.tmp" "$ENV_FILE"
  # Keep CSP_FRAME_SRC_ORIGINS strictly in sync with ALLOWED_APP_ORIGINS (comma -> space)
  CSP_VALUE="$(echo "$ALLOWED_LINE" | tr ',' ' ' | xargs || true)"
  grep -v '^CSP_FRAME_SRC_ORIGINS=' "$ENV_FILE" > "${ENV_FILE}.tmp"
  echo "CSP_FRAME_SRC_ORIGINS=\"${CSP_VALUE}\"" >> "${ENV_FILE}.tmp"
  mv "${ENV_FILE}.tmp" "$ENV_FILE"
  echo "    Reusing existing ${ENV_FILE} (DB secrets preserved; S01 & Files origins + dynamic CSP synced)."
fi

# Ensure S01 Production API isolated DB secrets, Launch Ticket service credentials, and Provider Gateway endpoints
set_env_var() {
  local key="$1"
  local val="$2"
  grep -v "^${key}=" "$ENV_FILE" > "${ENV_FILE}.tmp" || true
  printf '%s=%s\n' "$key" "$val" >> "${ENV_FILE}.tmp"
  mv "${ENV_FILE}.tmp" "$ENV_FILE"
}

if ! grep -q '^POSTGRES_PROD_DB=' "$ENV_FILE"; then
  set_env_var "POSTGRES_PROD_DB" "swhi_production"
fi
if ! grep -q '^POSTGRES_PROD_APP_USER=' "$ENV_FILE"; then
  set_env_var "POSTGRES_PROD_APP_USER" "swhi_prod_app"
fi
if ! grep -q '^POSTGRES_PROD_APP_PASSWORD=' "$ENV_FILE"; then
  set_env_var "POSTGRES_PROD_APP_PASSWORD" "$(openssl rand -hex 20)"
fi
if ! grep -q '^S01_SERVICE_SECRET=' "$ENV_FILE"; then
  set_env_var "S01_SERVICE_SECRET" "$(openssl rand -hex 24)"
fi
if ! grep -q '^S01_PROVIDER_TOKEN=' "$ENV_FILE"; then
  set_env_var "S01_PROVIDER_TOKEN" "$(openssl rand -hex 24)"
fi
set_env_var "S01_PUBLIC_ORIGIN" "${S01_ORIGIN}"

if ! grep -q '^POSTGRES_FILES_DB=' "$ENV_FILE"; then
  set_env_var "POSTGRES_FILES_DB" "swhi_files"
fi
if ! grep -q '^POSTGRES_FILES_APP_USER=' "$ENV_FILE"; then
  set_env_var "POSTGRES_FILES_APP_USER" "swhi_files_app"
fi
if ! grep -q '^POSTGRES_FILES_APP_PASSWORD=' "$ENV_FILE"; then
  set_env_var "POSTGRES_FILES_APP_PASSWORD" "$(openssl rand -hex 20)"
fi
if ! grep -q '^FILES_SERVICE_SECRET=' "$ENV_FILE"; then
  set_env_var "FILES_SERVICE_SECRET" "$(openssl rand -hex 24)"
fi
if ! grep -q '^FILES_PROVIDER_TOKEN=' "$ENV_FILE"; then
  set_env_var "FILES_PROVIDER_TOKEN" "$(openssl rand -hex 24)"
fi
if ! grep -q '^NAS_CREDENTIALS_SECRET=' "$ENV_FILE"; then
  set_env_var "NAS_CREDENTIALS_SECRET" "$(openssl rand -hex 32)"
fi
set_env_var "FILES_PUBLIC_ORIGIN" "${FILES_ORIGIN}"

S01_SECRET_VAL="$(grep '^S01_SERVICE_SECRET=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
S01_TOKEN_VAL="$(grep '^S01_PROVIDER_TOKEN=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
S01_SECRET_HASH="$(printf '%s' "$S01_SECRET_VAL" | sha256sum | awk '{print $1}')"

FILES_SECRET_VAL="$(grep '^FILES_SERVICE_SECRET=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
FILES_TOKEN_VAL="$(grep '^FILES_PROVIDER_TOKEN=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
FILES_SECRET_HASH="$(printf '%s' "$FILES_SECRET_VAL" | sha256sum | awk '{print $1}')"

SERVICE_CREDS_JSON="[{\"id\":\"s01.production\",\"appId\":\"s01.production\",\"audienceOrigin\":\"${S01_ORIGIN}\",\"secretHash\":\"${S01_SECRET_HASH}\"},{\"id\":\"files.workspace\",\"appId\":\"files.workspace\",\"audienceOrigin\":\"${FILES_ORIGIN}\",\"secretHash\":\"${FILES_SECRET_HASH}\"}]"
PROVIDERS_JSON="[{\"kind\":\"widget\",\"appId\":\"s01.production\",\"id\":\"s01.production.summary\",\"endpoint\":\"http://production-api:3002/api/v1/internal/providers/widget-summary\",\"token\":\"${S01_TOKEN_VAL}\"},{\"kind\":\"todo\",\"appId\":\"s01.production\",\"id\":\"s01.production.todos\",\"label\":\"生产项目管理\",\"endpoint\":\"http://production-api:3002/api/v1/internal/providers/todos\",\"token\":\"${S01_TOKEN_VAL}\"},{\"kind\":\"widget\",\"appId\":\"files.workspace\",\"id\":\"files.workspace.summary\",\"endpoint\":\"http://file-api:3003/api/v1/internal/providers/widget-summary\",\"token\":\"${FILES_TOKEN_VAL}\"}]"

set_env_var "INTERNAL_SERVICE_CREDENTIALS" "'${SERVICE_CREDS_JSON}'"
set_env_var "APP_PROVIDER_ENDPOINTS" "'${PROVIDERS_JSON}'"
chmod 600 "$ENV_FILE"
REMOTE_ENV

echo "==> [3/4] Building & updating Docker containers on ${SSH_HOST} (mode=${MODE}, sdk_demo=${WITH_SDK_DEMO}) ..."
ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" "$COMPOSE_FILE" "$MODE" "$WITH_SDK_DEMO" <<'REMOTE_DEPLOY'
set -euo pipefail
REMOTE_DIR="$1"
ENV_FILE="$2"
COMPOSE_FILE="$3"
MODE="$4"
WITH_SDK_DEMO="$5"
cd "$REMOTE_DIR"

export DOCKER_BUILDKIT=1
export COMPOSE_DOCKER_CLI_BUILD=1

set -a
source "$ENV_FILE"
set +a

DC=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE")
if [[ "$WITH_SDK_DEMO" == "1" ]]; then
  DC+=(--profile sdk-demo)
fi
MIGRATION_URL="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_DB}"
PROD_MIGRATION_URL="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_PROD_DB}"
FILES_MIGRATION_URL="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_FILES_DB}"

ensure_production_db() {
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" \
    -v prod_db="$POSTGRES_PROD_DB" \
    -v prod_user="$POSTGRES_PROD_APP_USER" \
    -v prod_pass="$POSTGRES_PROD_APP_PASSWORD" <<'EOSQL'
SELECT format('CREATE DATABASE %I', :'prod_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'prod_db')\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', :'prod_user', :'prod_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'prod_user')\gexec
SELECT format('ALTER ROLE %I WITH PASSWORD %L', :'prod_user', :'prod_pass')\gexec
EOSQL
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_PROD_DB" \
    -v prod_db="$POSTGRES_PROD_DB" \
    -v prod_user="$POSTGRES_PROD_APP_USER" \
    -v migrator_user="$POSTGRES_MIGRATOR_USER" <<'EOSQL'
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'prod_db', :'prod_user')\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'prod_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'migrator_user', :'prod_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'migrator_user', :'prod_user')\gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'prod_user')\gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'prod_user')\gexec
EOSQL
}

migrate_platform_api() {
  "${DC[@]}" stop platform-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_MIGRATION_URL=${MIGRATION_URL}" platform-api node services/platform-api/dist/scripts/migrate.js </dev/null
}

migrate_production_api() {
  ensure_production_db
  "${DC[@]}" stop production-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${PROD_MIGRATION_URL}" production-api node services/production-api/dist/scripts/migrate.js
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${PROD_MIGRATION_URL}" production-api node services/production-api/dist/scripts/seed.js
  ensure_production_db
}

ensure_files_db() {
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" \
    -v files_db="$POSTGRES_FILES_DB" \
    -v files_user="$POSTGRES_FILES_APP_USER" \
    -v files_pass="$POSTGRES_FILES_APP_PASSWORD" <<'EOSQL'
SELECT format('CREATE DATABASE %I', :'files_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'files_db')\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', :'files_user', :'files_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'files_user')\gexec
SELECT format('ALTER ROLE %I WITH PASSWORD %L', :'files_user', :'files_pass')\gexec
EOSQL
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_FILES_DB" \
    -v files_db="$POSTGRES_FILES_DB" \
    -v files_user="$POSTGRES_FILES_APP_USER" \
    -v migrator_user="$POSTGRES_MIGRATOR_USER" <<'EOSQL'
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'files_db', :'files_user')\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'files_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'migrator_user', :'files_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'migrator_user', :'files_user')\gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'files_user')\gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'files_user')\gexec
EOSQL
}

migrate_file_api() {
  ensure_files_db
  "${DC[@]}" stop file-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${FILES_MIGRATION_URL}" file-api node services/file-api/dist/scripts/migrate.js </dev/null
  ensure_files_db
}

if [[ "$MODE" == "web" ]]; then
  "${DC[@]}" build system-web
  "${DC[@]}" up -d --no-deps --force-recreate system-web
elif [[ "$MODE" == "s01" ]]; then
  "${DC[@]}" build production-api s01-production
  migrate_production_api
  "${DC[@]}" up -d --no-deps --force-recreate production-api s01-production
elif [[ "$MODE" == "files" ]]; then
  "${DC[@]}" build platform-api system-web file-api files-web files-preview </dev/null
  migrate_file_api
  migrate_platform_api
  "${DC[@]}" up -d --no-deps --force-recreate platform-api system-web files-preview file-api files-web </dev/null
elif [[ "$MODE" == "api" ]]; then
  "${DC[@]}" up -d postgres
  "${DC[@]}" build platform-api production-api file-api files-preview
  migrate_platform_api
  migrate_production_api
  migrate_file_api
  "${DC[@]}" up -d --no-deps --force-recreate platform-api production-api file-api files-preview
else
  "${DC[@]}" up -d postgres
  "${DC[@]}" build
  for i in $(seq 1 30); do
    if "${DC[@]}" exec -T postgres pg_isready -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
  migrate_platform_api
  migrate_production_api
  migrate_file_api
  "${DC[@]}" up -d --remove-orphans
fi
REMOTE_DEPLOY

echo "==> [4/4] Verifying live health endpoint ..."
ssh "$SSH_HOST" bash -s -- "$SYSTEM_PORT" "$FILES_PORT" "$MODE" <<'REMOTE_HEALTH'
set -euo pipefail
SYSTEM_PORT="$1"
FILES_PORT="$2"
MODE="$3"
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${SYSTEM_PORT}/health/ready" >/dev/null 2>&1; then
    if [[ "$MODE" == "files" || "$MODE" == "all" || "$MODE" == "api" ]]; then
      if ! curl -fsS "http://127.0.0.1:${FILES_PORT}/health/ready" >/dev/null 2>&1; then
        sleep 1
        continue
      fi
      echo "    Files health check PASSED: $(curl -fsS "http://127.0.0.1:${FILES_PORT}/health/ready")"
    fi
    echo "    Health check PASSED: $(curl -sS "http://127.0.0.1:${SYSTEM_PORT}/health/ready")"
    exit 0
  fi
  sleep 1
done
echo "ERROR: SWHI System failed to become healthy within 30s." >&2
exit 1
REMOTE_HEALTH

echo ""
echo "=========================================================="
echo " SWHI System deployed on ${SSH_HOST} (${REMOTE_IP})"
echo " Web System URL : http://${REMOTE_IP}:${SYSTEM_PORT}"
echo " S01 App URL    : http://${REMOTE_IP}:${S01_PORT}"
echo " Files App URL  : http://${REMOTE_IP}:${FILES_PORT}"
if [[ "$WITH_SDK_DEMO" -eq 1 ]]; then
  echo " SDK Test App   : http://${REMOTE_IP}:${SDK_PORT}"
fi
echo " Quick Updates  : pnpm deploy:local       (all)"
echo "                  pnpm deploy:local:web   (system shell)"
echo "                  pnpm deploy:local:s01   (S01 app only)"
echo "                  pnpm deploy:local:api   (API + migrate)"
echo "=========================================================="
