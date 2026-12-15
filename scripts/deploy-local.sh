#!/usr/bin/env bash
set -euo pipefail

# One-command incremental Docker deployment to a configured SSH target (P1-04).
# Reads private host/dir settings from `.env.deploy.local` (gitignored; see `.env.deploy.example`).
# Usage:
#   pnpm deploy:local                       # Sync changed files, rebuild & update full stack, run migrations
#   pnpm deploy:local:production-management # Ultra-fast production-management frontend hotfix (no API/DB)
#   pnpm deploy:local:frontends             # Fast frontends-only hotfix (system + production-management + files + factory)
#   pnpm deploy:local:web                   # Ultra-fast System shell frontend-only rebuild & hot swap
#   pnpm deploy:local:production            # Ultra-fast Production Management (API + web) rebuild & hot swap
#   pnpm deploy:local:files                 # Files + Office preview and required System host / Platform updates
#   pnpm deploy:local -- --filesystem       # File System app (filesystem-api/web) + Catalog register
#   pnpm deploy:local:api                   # Ultra-fast API-only rebuild, migrate & hot swap
#   pnpm deploy:local -- --factory          # App Factory V1 stack (DB, BFF, Runner, Gateway, UI, origins/CSP)
#   pnpm deploy:local:sdk                   # Deploy with optional independent-origin SDK test app
#   pnpm deploy:local -- --status           # Show container status and health
#   pnpm deploy:local -- --logs             # Tail recent container logs (optional service name)
#   pnpm deploy:local -- --down             # Stop containers (preserves PostgreSQL data volume)
#
# Configure the provider in the Factory workspace after deploy. An optional
# DEEPSEEK_API_KEY preserves the existing Runner environment fallback.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -f "${ROOT_DIR}/.env.deploy.local" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${ROOT_DIR}/.env.deploy.local"
  set +a
fi
# Client-side Factory model credential (gitignored). Only DEEPSEEK_API_KEY (and
# optional FACTORY_* overrides) belong here; it is never echoed.
if [[ -f "${ROOT_DIR}/.env.app-factory.local" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${ROOT_DIR}/.env.app-factory.local"
  set +a
fi

SSH_HOST="${SWHI_DEPLOY_HOST:-}"
REMOTE_DIR="${SWHI_REMOTE_DIR:-}"
SYSTEM_PORT="${SYSTEM_HTTP_PORT:-3080}"
SDK_PORT="${SDK_TEST_HTTP_PORT:-3081}"
PRODUCTION_PORT="${PRODUCTION_HTTP_PORT:-3082}"
FILES_PORT="${FILES_HTTP_PORT:-3083}"
FILESYSTEM_PORT="${FILESYSTEM_HTTP_PORT:-3086}"
FACTORY_PORT="${FACTORY_HTTP_PORT:-3085}"
FACTORY_API_PORT="${FACTORY_API_PORT:-3004}"
FACTORY_RUNNER_PORT="${FACTORY_RUNNER_PORT:-3010}"
FACTORY_OFFICIAL_PORT_BASE="${FACTORY_OFFICIAL_PORT_BASE:-3110}"
FACTORY_OFFICIAL_PORT_COUNT="${FACTORY_OFFICIAL_PORT_COUNT:-20}"
FACTORY_PREVIEW_PORT_BASE="${FACTORY_PREVIEW_PORT_BASE:-3210}"
FACTORY_PREVIEW_PORT_COUNT="${FACTORY_PREVIEW_PORT_COUNT:-20}"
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
    --production-management|--pm)
      MODE="production-management"
      shift
      ;;
    --frontends)
      MODE="frontends"
      shift
      ;;
    --production)
      MODE="production"
      shift
      ;;
    --files)
      MODE="files"
      shift
      ;;
    --filesystem)
      MODE="filesystem"
      shift
      ;;
    --factory)
      MODE="factory"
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
      sed -n '/^# Usage:/,/^#$/p' "$0" | sed 's/^# \{0,1\}//'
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

# ---------------------------------------------------------------------------
# Client-side secret transfer files (App Factory model key & Enterprise auth
# config). Never printed, never baked into an image and never passed as an ssh
# argv (which is visible in process listings): each is written to a 0600 temp
# file and streamed over ssh stdin after the rsync step.
# ---------------------------------------------------------------------------
FACTORY_KEY_TMP_LOCAL=""
FACTORY_KEY_TMP_REMOTE=""
ENTERPRISE_ENV_TMP_LOCAL=""
ENTERPRISE_ENV_TMP_REMOTE=""
cleanup_deploy_tmp() {
  if [[ -n "$FACTORY_KEY_TMP_LOCAL" ]]; then
    rm -f "$FACTORY_KEY_TMP_LOCAL"
  fi
  if [[ -n "$ENTERPRISE_ENV_TMP_LOCAL" ]]; then
    rm -f "$ENTERPRISE_ENV_TMP_LOCAL"
  fi
  if [[ -n "$FACTORY_KEY_TMP_REMOTE" ]]; then
    ssh "$SSH_HOST" "rm -f '${FACTORY_KEY_TMP_REMOTE}'" >/dev/null 2>&1 || true
  fi
  if [[ -n "$ENTERPRISE_ENV_TMP_REMOTE" ]]; then
    ssh "$SSH_HOST" "rm -f '${ENTERPRISE_ENV_TMP_REMOTE}'" >/dev/null 2>&1 || true
  fi
}
trap cleanup_deploy_tmp EXIT

if [[ ( "$MODE" == "factory" || "$MODE" == "all" ) && -n "${DEEPSEEK_API_KEY:-}" ]]; then
  FACTORY_KEY_TMP_LOCAL="$(mktemp "${TMPDIR:-/tmp}/swhi-factory-key.XXXXXX")"
  chmod 600 "$FACTORY_KEY_TMP_LOCAL"
  printf 'DEEPSEEK_API_KEY=%s\n' "${DEEPSEEK_API_KEY}" > "$FACTORY_KEY_TMP_LOCAL"
fi

# Extract ONLY allowlisted enterprise auth/BFF variables from gitignored
# `.env.enterprise.local` (without sourcing unrelated local-dev vars such as
# DATABASE_URL or TRUSTED_ORIGINS) plus any explicit invoking-shell overrides.
read_env_file_var() {
  local file="$1"
  local target_key="$2"
  local line key val found=""
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
    key="${line%%=*}"
    key="${key#"${key%%[![:space:]]*}"}"
    key="${key%"${key##*[![:space:]]}"}"
    if [[ "$key" == "$target_key" ]]; then
      val="${line#*=}"
      if [[ ${#val} -ge 2 && ( ( "${val:0:1}" == '"' && "${val: -1}" == '"' ) || ( "${val:0:1}" == "'" && "${val: -1}" == "'" ) ) ]]; then
        val="${val:1:${#val}-2}"
      fi
      found="$val"
    fi
  done < "$file"
  printf '%s' "$found"
}

ENTERPRISE_ALLOWED_KEYS=(
  AUTH_PROVIDER
  ENTERPRISE_BASE_URL
  ENTERPRISE_APP_ID
  ENTERPRISE_TENANT_ID
  ENTERPRISE_PUBLIC_KEY
  ENTERPRISE_CLIENT_ID
  ENTERPRISE_PM_BASE_URL
  ENTERPRISE_SYSTEM_BASE_URL
  ENTERPRISE_RESOURCE_BASE_URL
  ENTERPRISE_TIMEOUT_MS
)
ENTERPRISE_LOCAL_FILE="${ROOT_DIR}/.env.enterprise.local"
for _ent_key in "${ENTERPRISE_ALLOWED_KEYS[@]}"; do
  _ent_val="${!_ent_key:-}"
  if [[ -z "$_ent_val" && -f "$ENTERPRISE_LOCAL_FILE" ]]; then
    _ent_val="$(read_env_file_var "$ENTERPRISE_LOCAL_FILE" "$_ent_key")"
  fi
  if [[ -n "$_ent_val" ]]; then
    if [[ "$_ent_val" == *$'\n'* ]]; then
      echo "ERROR: ${_ent_key} must be single-line (base64 DER/SPKI or escaped) for .env.local-server sync." >&2
      exit 1
    fi
    if [[ -z "$ENTERPRISE_ENV_TMP_LOCAL" ]]; then
      ENTERPRISE_ENV_TMP_LOCAL="$(mktemp "${TMPDIR:-/tmp}/swhi-enterprise-env.XXXXXX")"
      chmod 600 "$ENTERPRISE_ENV_TMP_LOCAL"
    fi
    printf '%s=%s\n' "$_ent_key" "$_ent_val" >> "$ENTERPRISE_ENV_TMP_LOCAL"
  fi
done
unset _ent_key _ent_val

echo "==> [1/4] Syncing source changes to ${SSH_HOST}:${REMOTE_DIR} ..."
ssh "$SSH_HOST" "mkdir -p '$REMOTE_DIR'"
rsync -az --delete \
  --exclude='.git' \
  --exclude='.github' \
  --exclude='.turbo' \
  --exclude='.factory-dev' \
  --exclude='.factory-runtime' \
  --exclude='.tools' \
  --exclude='node_modules' \
  --exclude='**/node_modules' \
  --exclude='**/dist' \
  --exclude='**/coverage' \
  --exclude='test-results' \
  --exclude='playwright-report' \
  --exclude='docs/sprints/s7-screenshots' \
  --exclude='tests/e2e/__screenshots__' \
  --exclude='docs/upstream/screenshots' \
  --exclude='infra/app-factory/template/*' \
  --exclude='infra/app-factory/skills/*' \
  --exclude='infra/app-factory/hidden-tests/*' \
  --exclude='infra/app-factory/distribution/*' \
  --exclude='infra/app-factory/ms-playwright/*' \
  --exclude='.env' \
  --exclude='.env.local' \
  --exclude='.env.*.local' \
  --exclude='.env.local-server' \
  --exclude='.DS_Store' \
  "$ROOT_DIR/" "${SSH_HOST}:${REMOTE_DIR}/"

# Stream secret transfer files after rsync (rsync --delete must not remove
# them) and keep values out of argv/process listings. The remote env step
# removes each file immediately after reading.
if [[ -n "$FACTORY_KEY_TMP_LOCAL" ]]; then
  FACTORY_KEY_TMP_REMOTE="${REMOTE_DIR}/.factory-deploy-env.tmp"
  ssh "$SSH_HOST" "umask 077 && cat > '$FACTORY_KEY_TMP_REMOTE'" < "$FACTORY_KEY_TMP_LOCAL"
fi
if [[ -n "$ENTERPRISE_ENV_TMP_LOCAL" ]]; then
  ENTERPRISE_ENV_TMP_REMOTE="${REMOTE_DIR}/.enterprise-deploy-env.tmp"
  ssh "$SSH_HOST" "umask 077 && cat > '$ENTERPRISE_ENV_TMP_REMOTE'" < "$ENTERPRISE_ENV_TMP_LOCAL"
fi

echo "==> [2/4] Ensuring remote secrets and dynamic CSP env (${ENV_FILE}) ..."
ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" "$REMOTE_IP" "$SYSTEM_PORT" "$SDK_PORT" "$PRODUCTION_PORT" "$FILES_PORT" "$FACTORY_PORT" "$FACTORY_API_PORT" "$FACTORY_RUNNER_PORT" "$FACTORY_OFFICIAL_PORT_BASE" "$FACTORY_OFFICIAL_PORT_COUNT" "$FACTORY_PREVIEW_PORT_BASE" "$FACTORY_PREVIEW_PORT_COUNT" "${FACTORY_KEY_TMP_REMOTE:-__NONE__}" "${ENTERPRISE_ENV_TMP_REMOTE:-__NONE__}" <<'REMOTE_ENV'
set -euo pipefail
REMOTE_DIR="$1"
ENV_FILE="$2"
REMOTE_IP="$3"
SYSTEM_PORT="$4"
SDK_PORT="$5"
PRODUCTION_PORT="$6"
FILES_PORT="$7"
FACTORY_PORT="$8"
FACTORY_API_PORT="$9"
FACTORY_RUNNER_PORT="${10}"
FACTORY_OFFICIAL_PORT_BASE="${11}"
FACTORY_OFFICIAL_PORT_COUNT="${12}"
FACTORY_PREVIEW_PORT_BASE="${13}"
FACTORY_PREVIEW_PORT_COUNT="${14}"
FACTORY_KEY_FILE="${15:-}"
ENTERPRISE_ENV_FILE="${16:-}"
[[ "$FACTORY_KEY_FILE" == "__NONE__" ]] && FACTORY_KEY_FILE=""
[[ "$ENTERPRISE_ENV_FILE" == "__NONE__" ]] && ENTERPRISE_ENV_FILE=""
cd "$REMOTE_DIR"

cleanup_remote_tmp() {
  if [[ -n "${FACTORY_KEY_FILE:-}" && -f "$FACTORY_KEY_FILE" ]]; then
    rm -f "$FACTORY_KEY_FILE"
  fi
  if [[ -n "${ENTERPRISE_ENV_FILE:-}" && -f "$ENTERPRISE_ENV_FILE" ]]; then
    rm -f "$ENTERPRISE_ENV_FILE"
  fi
}
trap cleanup_remote_tmp EXIT

chmod +x infra/postgres/init-roles.sh scripts/deploy-local.sh 2>/dev/null || true
PRODUCTION_ORIGIN="http://${REMOTE_IP}:${PRODUCTION_PORT}"
FILES_ORIGIN="http://${REMOTE_IP}:${FILES_PORT}"
# filesystem.workspace web port (default 3086); prefer persisted env when present.
FILESYSTEM_PORT_EFFECTIVE="3086"
if [[ -f "$ENV_FILE" ]] && grep -q '^FILESYSTEM_HTTP_PORT=' "$ENV_FILE"; then
  FILESYSTEM_PORT_EFFECTIVE="$(grep '^FILESYSTEM_HTTP_PORT=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
fi
FILESYSTEM_ORIGIN="http://${REMOTE_IP}:${FILESYSTEM_PORT_EFFECTIVE}"
FACTORY_ORIGIN="http://${REMOTE_IP}:${FACTORY_PORT}"
FACTORY_ORIGIN_SCHEME="${FACTORY_ORIGIN%%://*}"
GATEWAY_ORIGINS=""
for port in $(seq "$FACTORY_OFFICIAL_PORT_BASE" $((FACTORY_OFFICIAL_PORT_BASE + FACTORY_OFFICIAL_PORT_COUNT - 1))) \
            $(seq "$FACTORY_PREVIEW_PORT_BASE" $((FACTORY_PREVIEW_PORT_BASE + FACTORY_PREVIEW_PORT_COUNT - 1))); do
  GATEWAY_ORIGINS="${GATEWAY_ORIGINS:+${GATEWAY_ORIGINS},}${FACTORY_ORIGIN_SCHEME}://${REMOTE_IP}:${port}"
done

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
PRODUCTION_HTTP_PORT=${PRODUCTION_PORT}
FILES_HTTP_PORT=${FILES_PORT}
SYSTEM_PUBLIC_ORIGIN=http://${REMOTE_IP}:${SYSTEM_PORT}
TRUSTED_ORIGINS=http://${REMOTE_IP}:${SYSTEM_PORT},http://127.0.0.1:${SYSTEM_PORT},http://localhost:${SYSTEM_PORT}
ALLOWED_APP_ORIGINS=http://${REMOTE_IP}:${SDK_PORT},${PRODUCTION_ORIGIN},${FILES_ORIGIN}
EOF
  chmod 600 "$ENV_FILE"
  echo "    Created new ${ENV_FILE} with cryptographically random secrets."
else
  # Backfill public origin, Production Management & Files origins without disturbing existing credentials.
  if ! grep -q '^SYSTEM_PUBLIC_ORIGIN=' "$ENV_FILE"; then
    echo "SYSTEM_PUBLIC_ORIGIN=http://${REMOTE_IP}:${SYSTEM_PORT}" >> "$ENV_FILE"
  fi
  if ! grep -q '^PRODUCTION_HTTP_PORT=' "$ENV_FILE"; then
    echo "PRODUCTION_HTTP_PORT=${PRODUCTION_PORT}" >> "$ENV_FILE"
  fi
  if ! grep -q '^FILES_HTTP_PORT=' "$ENV_FILE"; then
    echo "FILES_HTTP_PORT=${FILES_PORT}" >> "$ENV_FILE"
  fi
  echo "    Reusing existing ${ENV_FILE} (DB secrets preserved; Factory origins + dynamic CSP synced below)."
fi

# Ensure Production Management API isolated DB secrets, Launch Ticket service credentials, and Provider Gateway endpoints
set_env_var() {
  local key="$1"
  local val="$2"
  grep -v "^${key}=" "$ENV_FILE" > "${ENV_FILE}.tmp" || true
  printf '%s=%s\n' "$key" "$val" >> "${ENV_FILE}.tmp"
  mv "${ENV_FILE}.tmp" "$ENV_FILE"
}

# Only write a value when the key is absent or empty; never rotate an existing secret.
ensure_env_var() {
  local key="$1"
  local val="$2"
  local current
  current="$(grep "^${key}=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
  if [[ -z "$current" ]]; then
    set_env_var "$key" "$val"
  fi
}

# Upgrade legacy hardcoded budget defaults to 0 (unlimited) while keeping any custom operator quota.
migrate_legacy_env_var() {
  local key="$1"
  local target="$2"
  shift 2
  local current
  current="$(grep "^${key}=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
  if [[ -z "$current" ]]; then
    set_env_var "$key" "$target"
    return
  fi
  local legacy
  for legacy in "$@"; do
    if [[ "$current" == "$legacy" ]]; then
      set_env_var "$key" "$target"
      echo "    Migrated legacy ${key}=${legacy} -> ${target} (unlimited default)."
      return
    fi
  done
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
if ! grep -q '^PRODUCTION_SERVICE_SECRET=' "$ENV_FILE"; then
  LEGACY_PM_SECRET="$(grep '^S01_SERVICE_SECRET=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
  set_env_var "PRODUCTION_SERVICE_SECRET" "${LEGACY_PM_SECRET:-$(openssl rand -hex 24)}"
fi
if ! grep -q '^PRODUCTION_PROVIDER_TOKEN=' "$ENV_FILE"; then
  LEGACY_PM_TOKEN="$(grep '^S01_PROVIDER_TOKEN=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
  set_env_var "PRODUCTION_PROVIDER_TOKEN" "${LEGACY_PM_TOKEN:-$(openssl rand -hex 24)}"
fi
set_env_var "PRODUCTION_PUBLIC_ORIGIN" "${PRODUCTION_ORIGIN}"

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

# File System App (filesystem.workspace) — thin facade :3005 / web :3086
ensure_env_var "FILESYSTEM_HTTP_PORT" "${FILESYSTEM_PORT_EFFECTIVE}"
ensure_env_var "FILESYSTEM_SERVICE_SECRET" "$(openssl rand -hex 24)"
set_env_var "FILESYSTEM_PUBLIC_ORIGIN" "${FILESYSTEM_ORIGIN}"

# ---------------------------------------------------------------------------
# App Factory V1: isolated DB role, service/publisher/runner/internal secrets,
# stable Origin allocation and model routing. Existing values are preserved;
# rotate deliberately, never silently.
# ---------------------------------------------------------------------------
ensure_env_var "POSTGRES_FACTORY_DB" "swhi_factory"
ensure_env_var "POSTGRES_FACTORY_APP_USER" "swhi_factory_app"
ensure_env_var "POSTGRES_FACTORY_APP_PASSWORD" "$(openssl rand -hex 20)"
ensure_env_var "FACTORY_HTTP_PORT" "${FACTORY_PORT}"
ensure_env_var "FACTORY_API_PORT" "${FACTORY_API_PORT}"
ensure_env_var "FACTORY_RUNNER_PORT" "${FACTORY_RUNNER_PORT}"
ensure_env_var "FACTORY_OFFICIAL_PORT_BASE" "${FACTORY_OFFICIAL_PORT_BASE}"
ensure_env_var "FACTORY_OFFICIAL_PORT_COUNT" "${FACTORY_OFFICIAL_PORT_COUNT}"
ensure_env_var "FACTORY_PREVIEW_PORT_BASE" "${FACTORY_PREVIEW_PORT_BASE}"
ensure_env_var "FACTORY_PREVIEW_PORT_COUNT" "${FACTORY_PREVIEW_PORT_COUNT}"
ensure_env_var "FACTORY_SERVICE_SECRET" "$(openssl rand -hex 32)"
ensure_env_var "FACTORY_PUBLISHER_SECRET" "$(openssl rand -hex 32)"
ensure_env_var "FACTORY_RUNNER_TOKEN" "$(openssl rand -hex 32)"
ensure_env_var "FACTORY_INTERNAL_TOKEN" "$(openssl rand -hex 32)"
ensure_env_var "FACTORY_MODEL_SETTINGS_SECRET" "$(openssl rand -hex 32)"
ensure_env_var "FACTORY_GATEWAY_TICKET_SECRET" "$(openssl rand -hex 32)"
ensure_env_var "FACTORY_ENABLED" "true"
ensure_env_var "FACTORY_MODEL_PROVIDER" "deepseek-official"
ensure_env_var "FACTORY_MODEL" "deepseek-chat"
ensure_env_var "FACTORY_VISUAL_MODEL" "deepseek-chat"
ensure_env_var "FACTORY_PHASE_TIMEOUT_MS" "1800000"
ensure_env_var "FACTORY_MAX_CONCURRENT_JOBS" "2"
ensure_env_var "FACTORY_MAX_ACTIVE_SUBAGENTS" "3"
migrate_legacy_env_var "FACTORY_MAX_MODEL_CALLS" "0" "40" "220"
migrate_legacy_env_var "FACTORY_MAX_TOKENS" "0" "2000000" "10000000"
migrate_legacy_env_var "FACTORY_DEADLINE_MINUTES" "0" "60" "90"
ensure_env_var "FACTORY_REQUEST_TIMEOUT_MS" "360000"
# Public origin follows the deploy target; scheme is operator-overridable.
set_env_var "FACTORY_PUBLIC_ORIGIN" "${FACTORY_ORIGIN}"
set_env_var "FACTORY_PUBLIC_HOST" "${REMOTE_IP}"
ensure_env_var "FACTORY_ORIGIN_SCHEME" "${FACTORY_ORIGIN_SCHEME}"

# Never echo the model key; report presence only. Remove the transfer file even
# when it was malformed.
if [[ -n "${FACTORY_KEY_FILE:-}" && -f "$FACTORY_KEY_FILE" ]]; then
  KEY_LINE="$(grep -m1 '^DEEPSEEK_API_KEY=' "$FACTORY_KEY_FILE" || true)"
  KEY_VAL="${KEY_LINE#DEEPSEEK_API_KEY=}"
  if [[ -n "$KEY_VAL" ]]; then
    set_env_var "DEEPSEEK_API_KEY" "$KEY_VAL"
    echo "    DEEPSEEK_API_KEY written to ${ENV_FILE} (value not printed)."
  else
    echo "    WARNING: transferred Factory key file had no DEEPSEEK_API_KEY; keeping any existing value." >&2
  fi
  rm -f "$FACTORY_KEY_FILE"
fi

# Never echo enterprise auth/BFF values (especially ENTERPRISE_PUBLIC_KEY).
# Only upsert keys provided in the transfer file; when no local enterprise
# config was supplied, preserve any existing enterprise settings in ENV_FILE.
if [[ -n "${ENTERPRISE_ENV_FILE:-}" && -f "$ENTERPRISE_ENV_FILE" ]]; then
  ENTERPRISE_SYNCED_KEYS=""
  while IFS= read -r _ent_line || [[ -n "$_ent_line" ]]; do
    _ent_line="${_ent_line%$'\r'}"
    [[ -z "$_ent_line" || "$_ent_line" == \#* || "$_ent_line" != *=* ]] && continue
    _ent_key="${_ent_line%%=*}"
    _ent_val="${_ent_line#*=}"
    case "$_ent_key" in
      AUTH_PROVIDER|ENTERPRISE_BASE_URL|ENTERPRISE_APP_ID|ENTERPRISE_TENANT_ID|ENTERPRISE_PUBLIC_KEY|ENTERPRISE_CLIENT_ID|ENTERPRISE_PM_BASE_URL|ENTERPRISE_SYSTEM_BASE_URL|ENTERPRISE_RESOURCE_BASE_URL|ENTERPRISE_TIMEOUT_MS)
        if [[ -n "$_ent_val" ]]; then
          if [[ "$_ent_val" =~ ^[A-Za-z0-9_.:/+=-]+$ ]]; then
            set_env_var "$_ent_key" "$_ent_val"
          else
            _ent_escaped="${_ent_val//\'/\'\\\'\'}"
            set_env_var "$_ent_key" "'${_ent_escaped}'"
          fi
          ENTERPRISE_SYNCED_KEYS="${ENTERPRISE_SYNCED_KEYS:+${ENTERPRISE_SYNCED_KEYS}, }${_ent_key}"
        fi
        ;;
    esac
  done < "$ENTERPRISE_ENV_FILE"
  rm -f "$ENTERPRISE_ENV_FILE"
  if [[ -n "$ENTERPRISE_SYNCED_KEYS" ]]; then
    echo "    Enterprise config synced to ${ENV_FILE} (keys: ${ENTERPRISE_SYNCED_KEYS}; values not printed)."
  fi
fi

# ALLOWED_APP_ORIGINS / CSP_FRAME_SRC_ORIGINS must list every exact Origin the
# browser may frame or open: Factory UI + all 200 pre-allocated gateway Origins.
ALLOWED_LINE="$(grep '^ALLOWED_APP_ORIGINS=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
# Drop stale pre-allocated gateway Origins (the range may shrink between
# deploys). Keep Production Management/Files/SDK and any unrelated first-party origins.
FILTERED=""
IFS=',' read -r -a _EXISTING_ORIGINS <<< "$ALLOWED_LINE"
for _origin in "${_EXISTING_ORIGINS[@]}"; do
  [[ -z "$_origin" ]] && continue
  if [[ "$_origin" =~ ^https?://${REMOTE_IP//./\\.}:3[1-3][0-9][0-9]$ ]]; then
    continue
  fi
  FILTERED="${FILTERED:+${FILTERED},}${_origin}"
done
ALLOWED_LINE="$FILTERED"
add_allowed_origin() {
  local origin="$1"
  if [[ -n "$origin" && ",${ALLOWED_LINE}," != *",${origin},"* ]]; then
    ALLOWED_LINE="${ALLOWED_LINE:+${ALLOWED_LINE},}${origin}"
  fi
}
add_allowed_origin "${PRODUCTION_ORIGIN}"
add_allowed_origin "${FILES_ORIGIN}"
add_allowed_origin "${FILESYSTEM_ORIGIN}"
add_allowed_origin "${FACTORY_ORIGIN}"
for gateway_origin in ${GATEWAY_ORIGINS//,/ }; do
  add_allowed_origin "${gateway_origin}"
done
set_env_var "ALLOWED_APP_ORIGINS" "${ALLOWED_LINE}"
# Keep CSP frame sources strictly in sync with ALLOWED_APP_ORIGINS. Nginx parses
# one configuration token at a time, so render eight short exact-origin chunks
# and concatenate them as variables in the response header.
CSP_VALUE="$(echo "$ALLOWED_LINE" | tr ',' ' ' | xargs || true)"
read -r -a CSP_ORIGIN_ARRAY <<< "$CSP_VALUE"
if ((${#CSP_ORIGIN_ARRAY[@]} > 256)); then
  echo "    ERROR: ${#CSP_ORIGIN_ARRAY[@]} frame origins exceed the 256-origin CSP capacity." >&2
  exit 1
fi
for chunk_index in {1..8}; do
  chunk_start=$(((chunk_index - 1) * 32))
  chunk_value="${CSP_ORIGIN_ARRAY[*]:$chunk_start:32}"
  set_env_var "CSP_FRAME_SRC_ORIGINS_${chunk_index}" "\"${chunk_value}\""
done
set_env_var "CSP_FRAME_SRC_ORIGINS" ""

PRODUCTION_SECRET_VAL="$(grep '^PRODUCTION_SERVICE_SECRET=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
PRODUCTION_TOKEN_VAL="$(grep '^PRODUCTION_PROVIDER_TOKEN=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
PRODUCTION_SECRET_HASH="$(printf '%s' "$PRODUCTION_SECRET_VAL" | sha256sum | awk '{print $1}')"

FILES_SECRET_VAL="$(grep '^FILES_SERVICE_SECRET=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
FILES_TOKEN_VAL="$(grep '^FILES_PROVIDER_TOKEN=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
FILES_SECRET_HASH="$(printf '%s' "$FILES_SECRET_VAL" | sha256sum | awk '{print $1}')"

FILESYSTEM_SECRET_VAL="$(grep '^FILESYSTEM_SERVICE_SECRET=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
FILESYSTEM_SECRET_HASH="$(printf '%s' "$FILESYSTEM_SECRET_VAL" | sha256sum | awk '{print $1}')"

FACTORY_SECRET_VAL="$(grep '^FACTORY_SERVICE_SECRET=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
FACTORY_SECRET_HASH="$(printf '%s' "$FACTORY_SECRET_VAL" | sha256sum | awk '{print $1}')"
FACTORY_PUBLISHER_SECRET_VAL="$(grep '^FACTORY_PUBLISHER_SECRET=' "$ENV_FILE" | head -n1 | cut -d= -f2-)"
FACTORY_PUBLISHER_SECRET_HASH="$(printf '%s' "$FACTORY_PUBLISHER_SECRET_VAL" | sha256sum | awk '{print $1}')"

SERVICE_CREDS_JSON="[{\"id\":\"production.management\",\"appId\":\"production.management\",\"audienceOrigin\":\"${PRODUCTION_ORIGIN}\",\"secretHash\":\"${PRODUCTION_SECRET_HASH}\",\"allowEnterpriseUpstreamToken\":true},{\"id\":\"files.workspace\",\"appId\":\"files.workspace\",\"audienceOrigin\":\"${FILES_ORIGIN}\",\"secretHash\":\"${FILES_SECRET_HASH}\"},{\"id\":\"filesystem.workspace\",\"appId\":\"filesystem.workspace\",\"audienceOrigin\":\"${FILESYSTEM_ORIGIN}\",\"secretHash\":\"${FILESYSTEM_SECRET_HASH}\"},{\"id\":\"factory.workspace\",\"appId\":\"factory.workspace\",\"audienceOrigin\":\"${FACTORY_ORIGIN}\",\"secretHash\":\"${FACTORY_SECRET_HASH}\"},{\"id\":\"factory.publisher\",\"appId\":\"factory.publisher\",\"audienceOrigin\":\"${FACTORY_ORIGIN}\",\"secretHash\":\"${FACTORY_PUBLISHER_SECRET_HASH}\"}]"
PROVIDERS_JSON="[{\"kind\":\"widget\",\"appId\":\"production.management\",\"id\":\"production.management.summary\",\"endpoint\":\"http://production-api:3002/api/v1/internal/providers/widget-summary\",\"token\":\"${PRODUCTION_TOKEN_VAL}\"},{\"kind\":\"todo\",\"appId\":\"production.management\",\"id\":\"production.management.todos\",\"label\":\"生产项目管理\",\"endpoint\":\"http://production-api:3002/api/v1/internal/providers/todos\",\"token\":\"${PRODUCTION_TOKEN_VAL}\"},{\"kind\":\"widget\",\"appId\":\"files.workspace\",\"id\":\"files.workspace.summary\",\"endpoint\":\"http://file-api:3003/api/v1/internal/providers/widget-summary\",\"token\":\"${FILES_TOKEN_VAL}\"}]"

# Idempotently merge/upgrade any existing INTERNAL_SERVICE_CREDENTIALS so
# persisted secrets and custom entries remain intact while production.management
# always receives allowEnterpriseUpstreamToken=true (other services stay off).
EXISTING_CREDS_RAW="$(grep '^INTERNAL_SERVICE_CREDENTIALS=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
if [[ ${#EXISTING_CREDS_RAW} -ge 2 && ( ( "${EXISTING_CREDS_RAW:0:1}" == "'" && "${EXISTING_CREDS_RAW: -1}" == "'" ) || ( "${EXISTING_CREDS_RAW:0:1}" == '"' && "${EXISTING_CREDS_RAW: -1}" == '"' ) ) ]]; then
  EXISTING_CREDS_RAW="${EXISTING_CREDS_RAW:1:${#EXISTING_CREDS_RAW}-2}"
fi
if [[ -n "$EXISTING_CREDS_RAW" ]] && command -v python3 >/dev/null 2>&1; then
  MERGED_CREDS_JSON="$(printf '%s\n%s\n' "$EXISTING_CREDS_RAW" "$SERVICE_CREDS_JSON" | python3 -c '
import json, sys
lines = sys.stdin.read().splitlines()
existing_raw = (lines[0] if len(lines) > 0 else "").strip()
managed_raw = (lines[1] if len(lines) > 1 else "[]").strip()
managed = json.loads(managed_raw)
try:
    existing = json.loads(existing_raw) if existing_raw else []
    if not isinstance(existing, list):
        existing = []
except Exception:
    existing = []
existing_by_id = {}
ordered_ids = []
for item in existing:
    if isinstance(item, dict) and isinstance(item.get("id"), str):
        existing_by_id[item["id"]] = item
        ordered_ids.append(item["id"])
upgraded_pm = False
result = []
seen = set()
for item in managed:
    sid = item["id"]
    prev = existing_by_id.get(sid)
    entry = dict(item)
    if sid == "production.management":
        if not (isinstance(prev, dict) and prev.get("allowEnterpriseUpstreamToken") is True):
            upgraded_pm = True
        entry["allowEnterpriseUpstreamToken"] = True
    else:
        entry.pop("allowEnterpriseUpstreamToken", None)
    result.append(entry)
    seen.add(sid)
for sid in ordered_ids:
    if sid not in seen and sid != "s01.production":
        result.append(existing_by_id[sid])
if upgraded_pm:
    sys.stderr.write("    Upgraded INTERNAL_SERVICE_CREDENTIALS: enabled allowEnterpriseUpstreamToken for production.management (secrets preserved).\n")
sys.stdout.write(json.dumps(result, separators=(",", ":")))
')"
  if [[ -n "$MERGED_CREDS_JSON" ]]; then
    SERVICE_CREDS_JSON="$MERGED_CREDS_JSON"
  fi
fi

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
FACTORY_MIGRATION_URL="postgresql://${POSTGRES_MIGRATOR_USER}:${POSTGRES_MIGRATOR_PASSWORD}@postgres:5432/${POSTGRES_FACTORY_DB}"

wait_for_postgres() {
  for i in $(seq 1 30); do
    if "${DC[@]}" exec -T postgres pg_isready -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "ERROR: PostgreSQL did not become ready within 30s." >&2
  return 1
}

# The read-only bind mounts under infra/app-factory/{template,skills,hidden-tests,
# distribution} are runtime slots, not a second source of truth. Copy the Sprint
# deliverables into them on every factory deploy; the main rsync deliberately
# excludes these slots so host-side dependency caches survive.
sync_factory_asset() {
  local src="$1" dst="$2" label="$3"
  if [[ -d "$src" ]]; then
    mkdir -p "$dst"
    # node_modules/dist are runtime caches / build output, never source. Keep
    # them across deploys so the template dependency cache survives.
    if command -v rsync >/dev/null 2>&1; then
      if rsync -a --delete --exclude 'node_modules' --exclude 'dist' "$src/" "$dst/"; then
        echo "    Factory ${label} runtime assets synced from ${src}"
      else
        echo "    WARNING: failed to sync Factory ${label} assets from ${src} to ${dst}." >&2
      fi
    elif cp -a "$src/." "$dst/"; then
      echo "    Factory ${label} runtime assets synced from ${src}"
    else
      echo "    WARNING: failed to copy Factory ${label} assets from ${src} to ${dst}." >&2
    fi
    chmod -R a+rX "$dst" || true
  else
    echo "    WARNING: Factory ${label} source missing at ${src}; mount ${dst} is empty." >&2
  fi
}

# `file:vendor/@swhi/*` deps may be installed as symlinks. The Runner excludes
# vendor/ from the job workspace, so materialise them as real directories.
materialize_template_file_deps() {
  local dst="$1"
  local link target
  [[ -d "$dst/node_modules/@swhi" ]] || return 0
  for link in "$dst"/node_modules/@swhi/*; do
    [[ -L "$link" ]] || continue
    target="$(readlink -f "$link" 2>/dev/null || true)"
    if [[ -n "$target" && -d "$target" ]]; then
      rm -f "$link"
      cp -a "$target" "$link"
    fi
  done
}

# The Runner hard-links/copies the template's dependency cache into each job
# workspace, so it MUST exist on the host mount. The local macOS cache is not
# portable; build a Linux cache once with the same Node major as the Runner.
ensure_template_dependency_cache() {
  local dst="$REMOTE_DIR/infra/app-factory/template"
  local log="/tmp/swhi-factory-template-npm-ci.log"
  if [[ ! -f "$dst/package-lock.json" ]]; then
    echo "    WARNING: template package-lock.json missing; Runner jobs cannot prepare workspaces." >&2
    return 0
  fi
  if [[ -d "$dst/node_modules" ]]; then
    materialize_template_file_deps "$dst"
    chmod -R a+rX "$dst" || true
    echo "    Factory template dependency cache present."
    return 0
  fi
  echo "    Preparing Factory template dependency cache (one-time npm ci; needs package-registry egress)..."
  # --install-links packages the `file:vendor/@swhi/*` deps as real directories
  # instead of symlinks, so the Runner can hardlink node_modules into a job
  # workspace without copying vendor/ (prepareWorkspace excludes vendor).
  if docker run --rm -v "$dst:/template" -w /template node:24-bookworm-slim \
       npm ci --install-links --no-audit --no-fund >"$log" 2>&1; then
    materialize_template_file_deps "$dst"
    chmod -R a+rX "$dst" || true
    echo "    Factory template dependency cache ready."
  else
    echo "    WARNING: template npm ci failed; see ${log}. Runner workspace preparation will fail." >&2
    tail -n 20 "$log" >&2 || true
  fi
}

sync_factory_runtime_assets() {
  if [[ -d services/app-factory/engineering/templates/app-template ]]; then
    sync_factory_asset services/app-factory/engineering/templates/app-template infra/app-factory/template "template"
  else
    sync_factory_asset services/app-factory/engineering/template infra/app-factory/template "template"
  fi
  sync_factory_asset services/app-factory/engineering/skills infra/app-factory/skills "skills"
  sync_factory_asset tests/app-factory/hidden-tests infra/app-factory/hidden-tests "hidden-tests"
  sync_factory_asset services/app-factory/engineering/distribution infra/app-factory/distribution "distribution"
}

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

ensure_factory_db() {
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_DB" \
    -v factory_db="$POSTGRES_FACTORY_DB" \
    -v factory_user="$POSTGRES_FACTORY_APP_USER" \
    -v factory_pass="$POSTGRES_FACTORY_APP_PASSWORD" <<'EOSQL'
SELECT format('CREATE DATABASE %I', :'factory_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'factory_db')\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', :'factory_user', :'factory_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'factory_user')\gexec
SELECT format('ALTER ROLE %I WITH PASSWORD %L', :'factory_user', :'factory_pass')\gexec
EOSQL
  "${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_MIGRATOR_USER" -d "$POSTGRES_FACTORY_DB" \
    -v factory_db="$POSTGRES_FACTORY_DB" \
    -v factory_user="$POSTGRES_FACTORY_APP_USER" \
    -v migrator_user="$POSTGRES_MIGRATOR_USER" <<'EOSQL'
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'factory_db', :'factory_user')\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'factory_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'migrator_user', :'factory_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'migrator_user', :'factory_user')\gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'factory_user')\gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'factory_user')\gexec
EOSQL
}

migrate_factory_api() {
  ensure_factory_db
  "${DC[@]}" stop factory-api || true
  "${DC[@]}" run -T --rm --no-deps -e "DATABASE_URL=${FACTORY_MIGRATION_URL}" factory-api node services/app-factory/dist/scripts/migrate.js </dev/null
  ensure_factory_db
}

register_factory_app() {
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${MIGRATION_URL}" \
    -e "FACTORY_PUBLIC_ORIGIN=${FACTORY_PUBLIC_ORIGIN:?required}" \
    -e "FACTORY_APP_GRANT_LOGINS=${FACTORY_APP_GRANT_LOGINS:-}" \
    platform-api node services/platform-api/dist/scripts/register-app-factory.js </dev/null
}

register_filesystem_app() {
  "${DC[@]}" run -T --rm --no-deps \
    -e "DATABASE_URL=${MIGRATION_URL}" \
    -e "FILESYSTEM_PUBLIC_ORIGIN=${FILESYSTEM_PUBLIC_ORIGIN:?required}" \
    -e "FILESYSTEM_APP_GRANT_LOGINS=${FILESYSTEM_APP_GRANT_LOGINS:-}" \
    -e "FILESYSTEM_CALLER_APP_IDS=${FILESYSTEM_CALLER_APP_IDS:-example.sdk-test}" \
    platform-api node services/platform-api/dist/scripts/register-filesystem.js </dev/null
}

if [[ "$MODE" == "web" ]]; then
  "${DC[@]}" build system-web
  "${DC[@]}" up -d --no-deps --force-recreate system-web
elif [[ "$MODE" == "production-management" ]]; then
  docker rm -f swhi-system-s01-production-1 >/dev/null 2>&1 || true
  "${DC[@]}" build production-management
  "${DC[@]}" up -d --no-deps --force-recreate production-management
elif [[ "$MODE" == "frontends" ]]; then
  docker rm -f swhi-system-s01-production-1 >/dev/null 2>&1 || true
  "${DC[@]}" build system-web production-management files-web factory-web
  "${DC[@]}" up -d --no-deps --force-recreate system-web production-management files-web factory-web
elif [[ "$MODE" == "production" ]]; then
  docker rm -f swhi-system-s01-production-1 >/dev/null 2>&1 || true
  "${DC[@]}" build production-api production-management
  migrate_production_api
  "${DC[@]}" up -d --no-deps --force-recreate production-api production-management
elif [[ "$MODE" == "files" ]]; then
  "${DC[@]}" build platform-api system-web file-api files-web files-preview filesystem-api filesystem-web </dev/null
  migrate_file_api
  migrate_platform_api
  register_filesystem_app || true
  "${DC[@]}" up -d --no-deps --force-recreate platform-api system-web files-preview file-api files-web filesystem-api filesystem-web </dev/null
elif [[ "$MODE" == "filesystem" ]]; then
  "${DC[@]}" build platform-api system-web filesystem-api filesystem-web </dev/null
  migrate_platform_api
  register_filesystem_app
  "${DC[@]}" up -d --no-deps --force-recreate platform-api system-web filesystem-api filesystem-web </dev/null
elif [[ "$MODE" == "api" ]]; then
  "${DC[@]}" up -d postgres
  wait_for_postgres
  "${DC[@]}" build platform-api production-api file-api files-preview
  migrate_platform_api
  migrate_production_api
  migrate_file_api
  "${DC[@]}" up -d --no-deps --force-recreate platform-api production-api file-api files-preview
  # Refresh Nginx frontends so bind-mounted nginx templates and recreated API
  # container DNS entries are always fresh (without touching Factory Runner/Gateway).
  docker rm -f swhi-system-s01-production-1 >/dev/null 2>&1 || true
  "${DC[@]}" up -d --no-deps --force-recreate system-web production-management files-web >/dev/null 2>&1 || true
elif [[ "$MODE" == "factory" ]]; then
  # Platform API + System shell are rebuilt because the exact-Origin allowlist,
  # trusted service credentials and CSP frame-src changed with the Factory stack.
  sync_factory_runtime_assets
  ensure_template_dependency_cache
  "${DC[@]}" up -d postgres
  wait_for_postgres
  ensure_factory_db
  FACTORY_SERVICES=(platform-api system-web factory-api factory-runner factory-gateway factory-web)
  if [[ "$WITH_SDK_DEMO" == "1" ]]; then
    FACTORY_SERVICES+=(sdk-test-app)
  fi
  "${DC[@]}" build "${FACTORY_SERVICES[@]}"
  migrate_platform_api
  migrate_factory_api
  register_factory_app
  "${DC[@]}" up -d --remove-orphans "${FACTORY_SERVICES[@]}"
  # Nginx resolves the BFF upstream at startup; recreate it after the API is up
  # so a changed container address can never leave a stale 502.
  "${DC[@]}" restart factory-web >/dev/null 2>&1 || true
else
  sync_factory_runtime_assets
  ensure_template_dependency_cache
  "${DC[@]}" up -d postgres
  "${DC[@]}" build
  wait_for_postgres
  migrate_platform_api
  migrate_production_api
  migrate_file_api
  migrate_factory_api
  register_factory_app
  register_filesystem_app || true
  "${DC[@]}" up -d --remove-orphans
  # Recreate Nginx frontends after API containers come up so bind-mounted
  # nginx templates and upstream container DNS entries are always fresh.
  "${DC[@]}" up -d --no-deps --force-recreate system-web production-management files-web factory-web >/dev/null 2>&1 || true
fi
REMOTE_DEPLOY

echo "==> [4/4] Verifying live health endpoints ..."
ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" "$COMPOSE_FILE" "$SYSTEM_PORT" "$FILES_PORT" "$FACTORY_PORT" "$FACTORY_API_PORT" "$FACTORY_RUNNER_PORT" "$FACTORY_OFFICIAL_PORT_BASE" "$MODE" <<'REMOTE_HEALTH'
set -euo pipefail
REMOTE_DIR="$1"
ENV_FILE="$2"
COMPOSE_FILE="$3"
SYSTEM_PORT="$4"
FILES_PORT="$5"
FACTORY_PORT="$6"
FACTORY_API_PORT="$7"
FACTORY_RUNNER_PORT="$8"
FACTORY_GATEWAY_PORT="$9"
MODE="${10}"
cd "$REMOTE_DIR"
DC=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE")

system_ok=0
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${SYSTEM_PORT}/health/ready" >/dev/null 2>&1; then
    if [[ "$MODE" == "files" || "$MODE" == "all" || "$MODE" == "api" ]]; then
      if ! curl -fsS "http://127.0.0.1:${FILES_PORT}/health/ready" >/dev/null 2>&1; then
        sleep 1
        continue
      fi
      echo "    Files health check PASSED: $(curl -fsS "http://127.0.0.1:${FILES_PORT}/health/ready")"
    fi
    if [[ "$MODE" == "filesystem" || "$MODE" == "files" || "$MODE" == "all" ]]; then
      FILESYSTEM_PORT_CHECK="$(grep '^FILESYSTEM_HTTP_PORT=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
      FILESYSTEM_PORT_CHECK="${FILESYSTEM_PORT_CHECK:-3086}"
      if ! curl -fsS "http://127.0.0.1:${FILESYSTEM_PORT_CHECK}/health" >/dev/null 2>&1; then
        sleep 1
        continue
      fi
      echo "    File System health check PASSED: $(curl -fsS "http://127.0.0.1:${FILESYSTEM_PORT_CHECK}/health")"
    fi
    echo "    Health check PASSED: $(curl -sS "http://127.0.0.1:${SYSTEM_PORT}/health/ready")"
    system_ok=1
    break
  fi
  sleep 1
done
if [[ "$system_ok" -ne 1 ]]; then
  echo "ERROR: SWHI System failed to become healthy within 30s." >&2
  exit 1
fi

if [[ "$MODE" == "factory" || "$MODE" == "all" ]]; then
  factory_ok=0
  for i in $(seq 1 60); do
    if ! curl -fsS "http://127.0.0.1:${FACTORY_PORT}/health/ready" >/dev/null 2>&1; then
      sleep 2
      continue
    fi
    # Artifact ports bind lazily from the registry; the always-bound control
    # listener is the reliable readiness signal before the first install.
    if ! "${DC[@]}" exec -T factory-gateway node -e "const t=(u)=>fetch(u).then(r=>r.ok).catch(()=>false);Promise.all([t('http://127.0.0.1:${FACTORY_GATEWAY_PORT}/health/live'),t('http://127.0.0.1:3399/health/live')]).then(([a,b])=>process.exit(a||b?0:1))" >/dev/null 2>&1; then
      sleep 2
      continue
    fi
    if ! "${DC[@]}" exec -T factory-api node -e "fetch('http://127.0.0.1:${FACTORY_API_PORT}/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
      sleep 2
      continue
    fi
    if ! "${DC[@]}" exec -T factory-runner node -e "fetch('http://127.0.0.1:${FACTORY_RUNNER_PORT}/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
      sleep 2
      continue
    fi
    factory_ok=1
    echo "    Factory BFF health PASSED: $( "${DC[@]}" exec -T factory-api node -e "fetch('http://127.0.0.1:${FACTORY_API_PORT}/health/ready').then(r=>r.text()).then(t=>{process.stdout.write(t);process.exit(0)}).catch(()=>process.exit(1))" 2>/dev/null || true )"
    echo "    Factory Runner health PASSED: $( "${DC[@]}" exec -T factory-runner node -e "fetch('http://127.0.0.1:${FACTORY_RUNNER_PORT}/health/ready').then(r=>r.text()).then(t=>{process.stdout.write(t);process.exit(0)}).catch(()=>process.exit(1))" 2>/dev/null || true )"
    echo "    Factory Gateway health PASSED (control listener; artifact ports bind on demand)"
    echo "    Factory UI health PASSED"
    break
  done
  if [[ "$factory_ok" -ne 1 ]]; then
    echo "ERROR: App Factory stack failed to become healthy within 120s." >&2
    "${DC[@]}" ps >&2 || true
    exit 1
  fi
fi
REMOTE_HEALTH

echo ""
echo "=========================================================="
echo " SWHI System deployed on ${SSH_HOST} (${REMOTE_IP})"
echo " Web System URL            : http://${REMOTE_IP}:${SYSTEM_PORT}"
echo " Production Management URL : http://${REMOTE_IP}:${PRODUCTION_PORT}"
echo " Files App URL             : http://${REMOTE_IP}:${FILES_PORT}"
echo " Factory UI URL            : http://${REMOTE_IP}:${FACTORY_PORT}"
echo " Factory official gateway Origins : http://${REMOTE_IP}:${FACTORY_OFFICIAL_PORT_BASE}-$((FACTORY_OFFICIAL_PORT_BASE + FACTORY_OFFICIAL_PORT_COUNT - 1))"
echo " Factory preview  gateway Origins : http://${REMOTE_IP}:${FACTORY_PREVIEW_PORT_BASE}-$((FACTORY_PREVIEW_PORT_BASE + FACTORY_PREVIEW_PORT_COUNT - 1))"
echo " Factory BFF    : internal :${FACTORY_API_PORT} (not published)"
echo " Factory Runner : internal :${FACTORY_RUNNER_PORT} (not published)"
if [[ "$WITH_SDK_DEMO" -eq 1 ]]; then
  echo " SDK Test App   : http://${REMOTE_IP}:${SDK_PORT}"
fi
echo " Quick Updates  : pnpm deploy:local                       (full stack)"
echo "                  pnpm deploy:local:production-management (production-management frontend hotfix)"
echo "                  pnpm deploy:local:frontends             (all frontends hotfix, zero API downtime)"
echo "                  pnpm deploy:local:web                   (system shell hotfix)"
echo "                  pnpm deploy:local:files                 (Files)"
echo "                  pnpm deploy:local:api                   (API + migrate)"
echo "                  pnpm deploy:local -- --factory          (Factory stack)"
echo "=========================================================="
