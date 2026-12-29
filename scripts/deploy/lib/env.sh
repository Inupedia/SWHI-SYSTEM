#!/usr/bin/env bash
# Environment & secret synchronization for .env.local-server.
# Supports zero-FACTORY_* core/default deployments while preserving any existing
# secrets on the remote host without silent rotation.

source "${DEPLOY_LIB_DIR}/env-transfer.sh"

sync_remote_env() {
  local with_production="${1:-1}"
  local with_files="${2:-1}"
  local with_factory="${3:-0}"
  local with_message="${4:-1}"
  local with_ai="${5:-0}"
  if [[ "$with_factory" == "1" ]]; then with_ai=1; fi

  prepare_local_secret_transfers "$with_factory"
  stream_secret_transfers_to_remote

  log_step "Ensuring remote secrets and dynamic CSP env (${ENV_FILE}) ..."
  run_ssh "$SSH_HOST" bash -s -- \
    "$REMOTE_DIR" "$ENV_FILE" "$REMOTE_IP" "$SYSTEM_PORT" "$SDK_PORT" \
    "$PRODUCTION_PORT" "$FILES_PORT" "$FACTORY_PORT" "$FACTORY_API_PORT" "$FACTORY_RUNNER_PORT" \
    "$FACTORY_OFFICIAL_PORT_BASE" "$FACTORY_OFFICIAL_PORT_COUNT" "$FACTORY_PREVIEW_PORT_BASE" "$FACTORY_PREVIEW_PORT_COUNT" \
    "${FACTORY_KEY_TMP_REMOTE:-__NONE__}" "${ENTERPRISE_ENV_TMP_REMOTE:-__NONE__}" \
    "$with_production" "$with_files" "$with_factory" "$DIAGNOSTICS_PORT" "$with_message" "$MESSAGE_PORT" \
    "$with_ai" "$AI_PORT" <<'REMOTE_ENV'
set -euo pipefail
REMOTE_DIR="$1"; ENV_FILE="$2"; REMOTE_IP="$3"; SYSTEM_PORT="$4"; SDK_PORT="$5"
PRODUCTION_PORT="$6"; FILES_PORT="$7"; FACTORY_PORT="$8"; FACTORY_API_PORT="$9"; FACTORY_RUNNER_PORT="${10}"
FACTORY_OFFICIAL_PORT_BASE="${11}"; FACTORY_OFFICIAL_PORT_COUNT="${12}"
FACTORY_PREVIEW_PORT_BASE="${13}"; FACTORY_PREVIEW_PORT_COUNT="${14}"
FACTORY_KEY_FILE="${15:-}"; ENTERPRISE_ENV_FILE="${16:-}"
WITH_PRODUCTION="${17:-1}"; WITH_FILES="${18:-1}"; WITH_FACTORY="${19:-0}"; DIAGNOSTICS_PORT="${20:-3086}"
WITH_MESSAGE="${21:-1}"; MESSAGE_PORT="${22:-3087}"; WITH_AI="${23:-0}"; AI_PORT="${24:-3088}"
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
FACTORY_ORIGIN="http://${REMOTE_IP}:${FACTORY_PORT}"
DIAGNOSTICS_ORIGIN="http://${REMOTE_IP}:${DIAGNOSTICS_PORT}"
MESSAGE_ORIGIN="http://${REMOTE_IP}:${MESSAGE_PORT}"
AI_ORIGIN="http://${REMOTE_IP}:${AI_PORT}"
FACTORY_ORIGIN_SCHEME="${FACTORY_ORIGIN%%://*}"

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
DIAGNOSTICS_HTTP_PORT=${DIAGNOSTICS_PORT}
DIAGNOSTICS_ENABLED=false
DIAGNOSTICS_PUBLIC_ORIGIN=${DIAGNOSTICS_ORIGIN}
SYSTEM_PUBLIC_ORIGIN=http://${REMOTE_IP}:${SYSTEM_PORT}
TRUSTED_ORIGINS=http://${REMOTE_IP}:${SYSTEM_PORT},http://127.0.0.1:${SYSTEM_PORT},http://localhost:${SYSTEM_PORT}
ALLOWED_APP_ORIGINS=http://${REMOTE_IP}:${SDK_PORT}
EOF
  chmod 600 "$ENV_FILE"
  echo "    Created new ${ENV_FILE} with cryptographically random Core secrets."
else
  for _def_pair in \
    "SYSTEM_PUBLIC_ORIGIN=http://${REMOTE_IP}:${SYSTEM_PORT}" \
    "PRODUCTION_HTTP_PORT=${PRODUCTION_PORT}" \
    "FILES_HTTP_PORT=${FILES_PORT}" \
    "DIAGNOSTICS_HTTP_PORT=${DIAGNOSTICS_PORT}" \
    "DIAGNOSTICS_ENABLED=false" \
    "DIAGNOSTICS_PUBLIC_ORIGIN=${DIAGNOSTICS_ORIGIN}"; do
    grep -q "^${_def_pair%%=*}=" "$ENV_FILE" || echo "$_def_pair" >> "$ENV_FILE"
  done
  echo "    Reusing existing ${ENV_FILE} (existing DB & module secrets preserved)."
fi

set_env_var() {
  local key="$1"
  local val="$2"
  grep -v "^${key}=" "$ENV_FILE" > "${ENV_FILE}.tmp" || true
  printf '%s=%s\n' "$key" "$val" >> "${ENV_FILE}.tmp"
  mv "${ENV_FILE}.tmp" "$ENV_FILE"
}

get_env_var() {
  local key="$1"
  grep "^${key}=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true
}

ensure_env_var() {
  local key="$1"
  local val="$2"
  local current
  current="$(get_env_var "$key")"
  if [[ -z "$current" ]]; then
    set_env_var "$key" "$val"
  fi
}

migrate_legacy_env_var() {
  local key="$1"
  local target="$2"
  shift 2
  local current legacy
  current="$(get_env_var "$key")"
  if [[ -z "$current" ]]; then
    set_env_var "$key" "$target"
    return
  fi
  for legacy in "$@"; do
    if [[ "$current" == "$legacy" ]]; then
      set_env_var "$key" "$target"
      echo "    Migrated legacy ${key}=${legacy} -> ${target} (unlimited default)."
      return
    fi
  done
}

# Production Management module secrets (enabled when requested or already configured)
HAS_PRODUCTION=0
if [[ "$WITH_PRODUCTION" == "1" ]] || [[ -n "$(get_env_var PRODUCTION_SERVICE_SECRET)" ]]; then
  HAS_PRODUCTION=1
  ensure_env_var "POSTGRES_PROD_DB" "swhi_production"
  ensure_env_var "POSTGRES_PROD_APP_USER" "swhi_prod_app"
  ensure_env_var "POSTGRES_PROD_APP_PASSWORD" "$(openssl rand -hex 20)"
  if [[ -z "$(get_env_var PRODUCTION_SERVICE_SECRET)" ]]; then
    LEGACY_PM_SECRET="$(get_env_var S01_SERVICE_SECRET)"
    set_env_var "PRODUCTION_SERVICE_SECRET" "${LEGACY_PM_SECRET:-$(openssl rand -hex 24)}"
  fi
  if [[ -z "$(get_env_var PRODUCTION_PROVIDER_TOKEN)" ]]; then
    LEGACY_PM_TOKEN="$(get_env_var S01_PROVIDER_TOKEN)"
    set_env_var "PRODUCTION_PROVIDER_TOKEN" "${LEGACY_PM_TOKEN:-$(openssl rand -hex 24)}"
  fi
  set_env_var "PRODUCTION_PUBLIC_ORIGIN" "${PRODUCTION_ORIGIN}"
fi

# Files module secrets (enabled when requested or already configured)
HAS_FILES=0
if [[ "$WITH_FILES" == "1" ]] || [[ -n "$(get_env_var FILES_SERVICE_SECRET)" ]]; then
  HAS_FILES=1
  ensure_env_var "POSTGRES_FILES_DB" "swhi_files"
  ensure_env_var "POSTGRES_FILES_APP_USER" "swhi_files_app"
  ensure_env_var "POSTGRES_FILES_APP_PASSWORD" "$(openssl rand -hex 20)"
  ensure_env_var "FILES_SERVICE_SECRET" "$(openssl rand -hex 24)"
  ensure_env_var "FILES_PROVIDER_TOKEN" "$(openssl rand -hex 24)"
  ensure_env_var "FILES_PLATFORM_PROVIDER_TOKEN" "$(openssl rand -hex 24)"
  ensure_env_var "FILES_MESSAGE_PROVIDER_TOKEN" "$(openssl rand -hex 24)"
  ensure_env_var "FILES_PRODUCTION_PROVIDER_TOKEN" "$(openssl rand -hex 24)"
  ensure_env_var "NAS_CREDENTIALS_SECRET" "$(openssl rand -hex 32)"
  set_env_var "FILES_PUBLIC_ORIGIN" "${FILES_ORIGIN}"
fi

# Message module secrets (enabled when requested or already configured)
HAS_MESSAGE=0
if [[ "$WITH_MESSAGE" == "1" ]] || [[ -n "$(get_env_var MESSAGE_SERVICE_SECRET)" ]]; then
  HAS_MESSAGE=1
  ensure_env_var "POSTGRES_MSG_DB" "swhi_message"
  ensure_env_var "POSTGRES_MSG_APP_USER" "swhi_msg_app"
  ensure_env_var "POSTGRES_MSG_APP_PASSWORD" "$(openssl rand -hex 20)"
  ensure_env_var "MESSAGE_HTTP_PORT" "${MESSAGE_PORT}"
  ensure_env_var "MESSAGE_SERVICE_SECRET" "$(openssl rand -hex 24)"
  ensure_env_var "MESSAGE_PROVIDER_TOKEN" "$(openssl rand -hex 24)"
  if [[ "$(get_env_var MESSAGE_PROVIDER_TOKEN)" == "$(get_env_var MESSAGE_SERVICE_SECRET)" ]]; then
    set_env_var "MESSAGE_PROVIDER_TOKEN" "$(openssl rand -hex 24)"
  fi
  set_env_var "MESSAGE_PUBLIC_ORIGIN" "${MESSAGE_ORIGIN}"
fi

# AI Platform module secrets (enabled when requested, with Factory, or already configured)
HAS_AI=0
if [[ "$WITH_AI" == "1" || "$WITH_FACTORY" == "1" ]] || [[ -n "$(get_env_var AI_SERVICE_SECRET)" ]]; then
  HAS_AI=1
  ensure_env_var "POSTGRES_AI_DB" "swhi_ai"
  ensure_env_var "POSTGRES_AI_APP_USER" "swhi_ai_app"
  ensure_env_var "POSTGRES_AI_APP_PASSWORD" "$(openssl rand -hex 20)"
  ensure_env_var "AI_HTTP_PORT" "${AI_PORT}"
  ensure_env_var "AI_SERVICE_SECRET" "$(openssl rand -hex 32)"
  ensure_env_var "AI_SPOTLIGHT_TOKEN" "$(openssl rand -hex 32)"
  ensure_env_var "AI_MESSAGE_TOKEN" "$(openssl rand -hex 32)"
  ensure_env_var "AI_FACTORY_TOKEN" "$(openssl rand -hex 32)"
  ensure_env_var "AI_BROKER_TOKEN" "$(openssl rand -hex 32)"
  ensure_env_var "AI_MODEL_SETTINGS_SECRET" "$(openssl rand -hex 32)"
  ensure_env_var "AGENT_RUNNER_PORT" "3011"
  ensure_env_var "AGENT_RUNNER_TOKEN" "$(openssl rand -hex 32)"
  set_env_var "AI_PUBLIC_ORIGIN" "${AI_ORIGIN}"
fi

# App Factory V1 secrets — ONLY initialized when Factory is requested;
# existing Factory credentials are preserved untouched on non-Factory deploys.
HAS_FACTORY=0
if [[ "$WITH_FACTORY" == "1" ]]; then
  HAS_FACTORY=1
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
  ensure_env_var "FACTORY_GATEWAY_INTERNAL_TOKEN" "$(openssl rand -hex 32)"
  if [[ "$(get_env_var FACTORY_GATEWAY_INTERNAL_TOKEN)" == "$(get_env_var FACTORY_INTERNAL_TOKEN)" ]]; then
    set_env_var "FACTORY_GATEWAY_INTERNAL_TOKEN" "$(openssl rand -hex 32)"
  fi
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
  set_env_var "FACTORY_PUBLIC_ORIGIN" "${FACTORY_ORIGIN}"
  set_env_var "FACTORY_PUBLIC_HOST" "${REMOTE_IP}"
  ensure_env_var "FACTORY_ORIGIN_SCHEME" "${FACTORY_ORIGIN_SCHEME}"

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
elif [[ -n "$(get_env_var FACTORY_SERVICE_SECRET)" && -n "$(get_env_var FACTORY_PUBLISHER_SECRET)" ]]; then
  HAS_FACTORY=1
  ensure_env_var "FACTORY_GATEWAY_INTERNAL_TOKEN" "$(openssl rand -hex 32)"
  if [[ "$(get_env_var FACTORY_GATEWAY_INTERNAL_TOKEN)" == "$(get_env_var FACTORY_INTERNAL_TOKEN)" ]]; then
    set_env_var "FACTORY_GATEWAY_INTERNAL_TOKEN" "$(openssl rand -hex 32)"
  fi
fi

# Normalize legacy FACTORY_API_UPSTREAM (strip leading http(s):// and trailing /)
# regardless of WITH_FACTORY so swhi-web's `proxy_pass http://$upstream;` always receives host:port.
RAW_FACTORY_UPSTREAM="$(get_env_var FACTORY_API_UPSTREAM)"
if [[ -n "$RAW_FACTORY_UPSTREAM" ]]; then
  NORM_FACTORY_UPSTREAM="$RAW_FACTORY_UPSTREAM"
  if [[ ${#NORM_FACTORY_UPSTREAM} -ge 2 && ( ( "${NORM_FACTORY_UPSTREAM:0:1}" == '"' && "${NORM_FACTORY_UPSTREAM: -1}" == '"' ) || ( "${NORM_FACTORY_UPSTREAM:0:1}" == "'" && "${NORM_FACTORY_UPSTREAM: -1}" == "'" ) ) ]]; then
    NORM_FACTORY_UPSTREAM="${NORM_FACTORY_UPSTREAM:1:${#NORM_FACTORY_UPSTREAM}-2}"
  fi
  NORM_FACTORY_UPSTREAM="${NORM_FACTORY_UPSTREAM#http://}"
  NORM_FACTORY_UPSTREAM="${NORM_FACTORY_UPSTREAM#https://}"
  while [[ "$NORM_FACTORY_UPSTREAM" == */ ]]; do
    NORM_FACTORY_UPSTREAM="${NORM_FACTORY_UPSTREAM%/}"
  done
  if [[ -n "$NORM_FACTORY_UPSTREAM" && "$NORM_FACTORY_UPSTREAM" != "$RAW_FACTORY_UPSTREAM" ]]; then
    set_env_var "FACTORY_API_UPSTREAM" "$NORM_FACTORY_UPSTREAM"
    echo "    Migrated legacy FACTORY_API_UPSTREAM=${RAW_FACTORY_UPSTREAM} -> ${NORM_FACTORY_UPSTREAM} (host:port format for swhi-web)."
  fi
fi

# Enterprise auth/BFF config transfer (never echoed)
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

# Synchronize ALLOWED_APP_ORIGINS and CSP_FRAME_SRC_ORIGINS_1..8
ALLOWED_LINE="$(get_env_var ALLOWED_APP_ORIGINS)"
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

if [[ "$HAS_PRODUCTION" == "1" ]]; then add_allowed_origin "${PRODUCTION_ORIGIN}"; fi
if [[ "$HAS_FILES" == "1" ]]; then add_allowed_origin "${FILES_ORIGIN}"; fi
if [[ "$HAS_MESSAGE" == "1" ]]; then add_allowed_origin "${MESSAGE_ORIGIN}"; fi
if [[ "$HAS_AI" == "1" ]]; then add_allowed_origin "${AI_ORIGIN}"; fi
if [[ "$HAS_FACTORY" == "1" ]]; then
  _gw_off_base="$(get_env_var FACTORY_OFFICIAL_PORT_BASE)"
  _gw_off_cnt="$(get_env_var FACTORY_OFFICIAL_PORT_COUNT)"
  _gw_prev_base="$(get_env_var FACTORY_PREVIEW_PORT_BASE)"
  _gw_prev_cnt="$(get_env_var FACTORY_PREVIEW_PORT_COUNT)"
  _gw_scheme="$(get_env_var FACTORY_ORIGIN_SCHEME)"
  _gw_off_base="${_gw_off_base:-$FACTORY_OFFICIAL_PORT_BASE}"
  _gw_off_cnt="${_gw_off_cnt:-$FACTORY_OFFICIAL_PORT_COUNT}"
  _gw_prev_base="${_gw_prev_base:-$FACTORY_PREVIEW_PORT_BASE}"
  _gw_prev_cnt="${_gw_prev_cnt:-$FACTORY_PREVIEW_PORT_COUNT}"
  _gw_scheme="${_gw_scheme:-$FACTORY_ORIGIN_SCHEME}"

  add_allowed_origin "${FACTORY_ORIGIN}"
  for port in $(seq "$_gw_off_base" $((_gw_off_base + _gw_off_cnt - 1))) \
              $(seq "$_gw_prev_base" $((_gw_prev_base + _gw_prev_cnt - 1))); do
    add_allowed_origin "${_gw_scheme}://${REMOTE_IP}:${port}"
  done
fi
_diag_enabled="$(get_env_var DIAGNOSTICS_ENABLED)"
_diag_origin="$(get_env_var DIAGNOSTICS_PUBLIC_ORIGIN)"
if [[ "${_diag_enabled,,}" == "true" || "${_diag_enabled}" == "1" ]]; then
  add_allowed_origin "${_diag_origin:-$DIAGNOSTICS_ORIGIN}"
fi
set_env_var "ALLOWED_APP_ORIGINS" "${ALLOWED_LINE}"

CSP_VALUE="$(echo "$ALLOWED_LINE" | tr ',' ' ' | xargs || true)"
CSP_ORIGIN_ARRAY=()
if [[ -n "$CSP_VALUE" ]]; then
  read -r -a CSP_ORIGIN_ARRAY <<< "$CSP_VALUE"
fi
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

# Build INTERNAL_SERVICE_CREDENTIALS & APP_PROVIDER_ENDPOINTS dynamically for enabled modules
CREDS_ITEMS=()
PROVIDERS_ITEMS=()

if [[ "$HAS_PRODUCTION" == "1" ]]; then
  PRODUCTION_SECRET_VAL="$(get_env_var PRODUCTION_SERVICE_SECRET)"
  PRODUCTION_TOKEN_VAL="$(get_env_var PRODUCTION_PROVIDER_TOKEN)"
  PRODUCTION_SECRET_HASH="$(printf '%s' "$PRODUCTION_SECRET_VAL" | sha256sum | awk '{print $1}')"
  CREDS_ITEMS+=("{\"id\":\"production.management\",\"appId\":\"production.management\",\"audienceOrigin\":\"${PRODUCTION_ORIGIN}\",\"secretHash\":\"${PRODUCTION_SECRET_HASH}\",\"allowEnterpriseUpstreamToken\":true}")
  PROVIDERS_ITEMS+=("{\"kind\":\"widget\",\"appId\":\"production.management\",\"id\":\"production.management.summary\",\"endpoint\":\"http://production-api:3002/api/v1/internal/providers/widget-summary\",\"token\":\"${PRODUCTION_TOKEN_VAL}\"}")
  PROVIDERS_ITEMS+=("{\"kind\":\"widget\",\"appId\":\"production.management\",\"id\":\"production.management.project-progress\",\"endpoint\":\"http://production-api:3002/api/v1/internal/providers/widget-project-progress\",\"token\":\"${PRODUCTION_TOKEN_VAL}\"}")
  PROVIDERS_ITEMS+=("{\"kind\":\"todo\",\"appId\":\"production.management\",\"id\":\"production.management.todos\",\"label\":\"生产项目管理\",\"endpoint\":\"http://production-api:3002/api/v1/internal/providers/todos\",\"token\":\"${PRODUCTION_TOKEN_VAL}\"}")
fi

if [[ "$HAS_FILES" == "1" ]]; then
  FILES_SECRET_VAL="$(get_env_var FILES_SERVICE_SECRET)"
  FILES_TOKEN_VAL="$(get_env_var FILES_PLATFORM_PROVIDER_TOKEN)"
  FILES_TOKEN_VAL="${FILES_TOKEN_VAL:-$(get_env_var FILES_PROVIDER_TOKEN)}"
  FILES_SECRET_HASH="$(printf '%s' "$FILES_SECRET_VAL" | sha256sum | awk '{print $1}')"
  CREDS_ITEMS+=("{\"id\":\"files.workspace\",\"appId\":\"files.workspace\",\"audienceOrigin\":\"${FILES_ORIGIN}\",\"secretHash\":\"${FILES_SECRET_HASH}\",\"allowEnterpriseUpstreamToken\":true}")
  PROVIDERS_ITEMS+=("{\"kind\":\"widget\",\"appId\":\"files.workspace\",\"id\":\"files.workspace.summary\",\"endpoint\":\"http://file-api:3003/api/v1/internal/providers/widget-summary\",\"token\":\"${FILES_TOKEN_VAL}\"}")
  PROVIDERS_ITEMS+=("{\"kind\":\"widget\",\"appId\":\"files.workspace\",\"id\":\"files.workspace.recent\",\"endpoint\":\"http://file-api:3003/api/v1/internal/providers/widget-recent-files\",\"token\":\"${FILES_TOKEN_VAL}\"}")
fi

if [[ "$HAS_FACTORY" == "1" ]]; then
  FACTORY_SECRET_VAL="$(get_env_var FACTORY_SERVICE_SECRET)"
  FACTORY_SECRET_HASH="$(printf '%s' "$FACTORY_SECRET_VAL" | sha256sum | awk '{print $1}')"
  FACTORY_PUBLISHER_SECRET_VAL="$(get_env_var FACTORY_PUBLISHER_SECRET)"
  FACTORY_PUBLISHER_SECRET_HASH="$(printf '%s' "$FACTORY_PUBLISHER_SECRET_VAL" | sha256sum | awk '{print $1}')"
  CREDS_ITEMS+=("{\"id\":\"factory.workspace\",\"appId\":\"factory.workspace\",\"audienceOrigin\":\"${FACTORY_ORIGIN}\",\"secretHash\":\"${FACTORY_SECRET_HASH}\"}")
  CREDS_ITEMS+=("{\"id\":\"factory.publisher\",\"appId\":\"factory.publisher\",\"audienceOrigin\":\"${FACTORY_ORIGIN}\",\"secretHash\":\"${FACTORY_PUBLISHER_SECRET_HASH}\"}")
fi

if [[ "$HAS_MESSAGE" == "1" ]]; then
  MESSAGE_SECRET_VAL="$(get_env_var MESSAGE_SERVICE_SECRET)"
  MESSAGE_TOKEN_VAL="$(get_env_var MESSAGE_PROVIDER_TOKEN)"
  MESSAGE_TOKEN_VAL="${MESSAGE_TOKEN_VAL:-$MESSAGE_SECRET_VAL}"
  MESSAGE_SECRET_HASH="$(printf '%s' "$MESSAGE_SECRET_VAL" | sha256sum | awk '{print $1}')"
  CREDS_ITEMS+=("{\"id\":\"system.message\",\"appId\":\"system.message\",\"audienceOrigin\":\"${MESSAGE_ORIGIN}\",\"secretHash\":\"${MESSAGE_SECRET_HASH}\"}")
  PROVIDERS_ITEMS+=("{\"kind\":\"widget\",\"appId\":\"system.message\",\"id\":\"system.message.unread\",\"endpoint\":\"http://message-api:3005/api/v1/internal/providers/widget-unread\",\"token\":\"${MESSAGE_TOKEN_VAL}\"}")
  PROVIDERS_ITEMS+=("{\"kind\":\"widget\",\"appId\":\"system.message\",\"id\":\"system.message.mentions\",\"endpoint\":\"http://message-api:3005/api/v1/internal/providers/widget-mentions\",\"token\":\"${MESSAGE_TOKEN_VAL}\"}")
  PROVIDERS_ITEMS+=("{\"kind\":\"todo\",\"appId\":\"system.message\",\"id\":\"system.message.mentions\",\"label\":\"即时通讯 @我\",\"endpoint\":\"http://message-api:3005/api/v1/internal/providers/todos\",\"token\":\"${MESSAGE_TOKEN_VAL}\"}")
fi

if [[ "$HAS_AI" == "1" ]]; then
  AI_SECRET_VAL="$(get_env_var AI_SERVICE_SECRET)"
  AI_SECRET_HASH="$(printf '%s' "$AI_SECRET_VAL" | sha256sum | awk '{print $1}')"
  CREDS_ITEMS+=("{\"id\":\"ai.workspace\",\"appId\":\"ai.workspace\",\"audienceOrigin\":\"${AI_ORIGIN}\",\"secretHash\":\"${AI_SECRET_HASH}\"}")
fi

join_json_array() {
  local IFS=','
  printf '[%s]' "$*"
}
SERVICE_CREDS_JSON="$(join_json_array "${CREDS_ITEMS[@]}")"
PROVIDERS_JSON="$(join_json_array "${PROVIDERS_ITEMS[@]}")"

EXISTING_CREDS_RAW="$(get_env_var INTERNAL_SERVICE_CREDENTIALS)"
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
    if not isinstance(existing, list): existing = []
except Exception:
    existing = []
existing_by_id = {item["id"]: item for item in existing if isinstance(item, dict) and isinstance(item.get("id"), str)}
ordered_ids = [item["id"] for item in existing if isinstance(item, dict) and isinstance(item.get("id"), str)]
upgraded_pm = False
result, seen = [], set()
for item in managed:
    sid, prev, entry = item["id"], existing_by_id.get(item["id"]), dict(item)
    if sid in ("production.management", "files.workspace"):
        if not (isinstance(prev, dict) and prev.get("allowEnterpriseUpstreamToken") is True): upgraded_pm = True
        entry["allowEnterpriseUpstreamToken"] = True
    else:
        entry.pop("allowEnterpriseUpstreamToken", None)
    result.append(entry); seen.add(sid)
for sid in ordered_ids:
    if sid not in seen and sid != "s01.production": result.append(existing_by_id[sid])
if upgraded_pm:
    sys.stderr.write("    Upgraded INTERNAL_SERVICE_CREDENTIALS: enabled allowEnterpriseUpstreamToken for production.management & files.workspace (secrets preserved).\n")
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
}
