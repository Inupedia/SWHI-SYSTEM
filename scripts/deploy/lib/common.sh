#!/usr/bin/env bash
# Shared constants, config loading, app registry, and rsync helpers for deploy-local.sh.

log_step() {
  echo "==> $*"
}

log_info() {
  echo "    $*"
}

log_warn() {
  echo "    WARNING: $*" >&2
}

log_err() {
  echo "ERROR: $*" >&2
}

load_local_deploy_config() {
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
  FACTORY_PORT="${FACTORY_HTTP_PORT:-3085}"
  FACTORY_API_PORT="${FACTORY_API_PORT:-3004}"
  FACTORY_RUNNER_PORT="${FACTORY_RUNNER_PORT:-3010}"
  FACTORY_OFFICIAL_PORT_BASE="${FACTORY_OFFICIAL_PORT_BASE:-3110}"
  FACTORY_OFFICIAL_PORT_COUNT="${FACTORY_OFFICIAL_PORT_COUNT:-20}"
  FACTORY_PREVIEW_PORT_BASE="${FACTORY_PREVIEW_PORT_BASE:-3210}"
  FACTORY_PREVIEW_PORT_COUNT="${FACTORY_PREVIEW_PORT_COUNT:-20}"
  SWHI_IMAGE_KEEP="${SWHI_IMAGE_KEEP:-3}"
  SWHI_BUILDER_CACHE_KEEP_UNTIL="${SWHI_BUILDER_CACHE_KEEP_UNTIL:-24h}"
  SWHI_SKIP_IMAGE_PRUNE="${SWHI_SKIP_IMAGE_PRUNE:-0}"
  ENV_FILE=".env.local-server"

  if [[ -z "$SSH_HOST" || -z "$REMOTE_DIR" ]]; then
    log_err "Missing SWHI_DEPLOY_HOST or SWHI_REMOTE_DIR."
    echo "Copy .env.deploy.example to .env.deploy.local (gitignored) or set env vars." >&2
    exit 1
  fi

  REMOTE_IP="$(ssh -G "$SSH_HOST" | awk '/^hostname / { print $2; exit }')"
  if [[ -z "$REMOTE_IP" ]]; then
    REMOTE_IP="$SSH_HOST"
  fi
}

# Resolve an immutable Docker image tag for SWHI self-built services.
# Format mirrors web-release.sh & host convention: YYYYMMDD-HHMMSS-<git-short7>[-dirty].
# Honors an explicit SWHI_IMAGE_TAG override when provided.
resolve_swhi_image_tag() {
  if [[ -n "${SWHI_IMAGE_TAG:-}" ]]; then
    if [[ ! "$SWHI_IMAGE_TAG" =~ ^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$ ]]; then
      log_err "Invalid SWHI_IMAGE_TAG '${SWHI_IMAGE_TAG}' (must match Docker tag syntax)."
      exit 1
    fi
    return 0
  fi

  local ts sha dirty_suffix=""
  ts="$(date -u +%Y%m%d-%H%M%S)"
  sha="$(git -C "$ROOT_DIR" rev-parse --short=7 HEAD 2>/dev/null || echo 'nogit')"
  if git -C "$ROOT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    if [[ -n "$(git -C "$ROOT_DIR" status --porcelain --untracked-files=no 2>/dev/null || true)" ]]; then
      dirty_suffix="-dirty"
    fi
  fi
  SWHI_IMAGE_TAG="${ts}-${sha}${dirty_suffix}"
}

# Normalize user-facing app aliases to canonical runtime/web/<app> directory names.
normalize_web_app() {
  local raw="$1"
  case "$raw" in
    system|web)
      printf 'system'
      ;;
    production-management|pm|production)
      printf 'production-management'
      ;;
    files|files-web)
      printf 'files'
      ;;
    app-factory|factory|factory-web)
      printf 'app-factory'
      ;;
    *)
      return 1
      ;;
  esac
}

web_app_pkg() {
  case "$1" in
    system) printf '@swhi/system' ;;
    production-management) printf '@swhi/production-management' ;;
    files) printf '@swhi/files' ;;
    app-factory) printf '@swhi/app-factory' ;;
    *) return 1 ;;
  esac
}

web_app_dist_rel() {
  case "$1" in
    system) printf 'apps/system/dist' ;;
    production-management) printf 'apps/production-management/dist' ;;
    files) printf 'apps/files/dist' ;;
    app-factory) printf 'apps/app-factory/dist' ;;
    *) return 1 ;;
  esac
}

web_app_port() {
  case "$1" in
    system) printf '%s' "$SYSTEM_PORT" ;;
    production-management) printf '%s' "$PRODUCTION_PORT" ;;
    files) printf '%s' "$FILES_PORT" ;;
    app-factory) printf '%s' "$FACTORY_PORT" ;;
    *) return 1 ;;
  esac
}

SOURCE_SYNCED=0

sync_source_to_remote() {
  if [[ "$SOURCE_SYNCED" -eq 1 ]]; then
    return 0
  fi
  log_step "Syncing source changes to ${SSH_HOST}:${REMOTE_DIR} ..."
  ssh "$SSH_HOST" "mkdir -p '$REMOTE_DIR'"
  rsync -az --delete \
    --exclude='.git' \
    --exclude='.github' \
    --exclude='.turbo' \
    --exclude='.factory-dev' \
    --exclude='.factory-runtime' \
    --exclude='.tools' \
    --exclude='/runtime' \
    --exclude='/runtime/' \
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
  SOURCE_SYNCED=1
}

# Temp secret transfer files (cleaned automatically on EXIT).
FACTORY_KEY_TMP_LOCAL=""
FACTORY_KEY_TMP_REMOTE=""
ENTERPRISE_ENV_TMP_LOCAL=""
ENTERPRISE_ENV_TMP_REMOTE=""

cleanup_deploy_tmp() {
  if [[ -n "${FACTORY_KEY_TMP_LOCAL:-}" ]]; then
    rm -f "$FACTORY_KEY_TMP_LOCAL"
  fi
  if [[ -n "${ENTERPRISE_ENV_TMP_LOCAL:-}" ]]; then
    rm -f "$ENTERPRISE_ENV_TMP_LOCAL"
  fi
  if [[ -n "${FACTORY_KEY_TMP_REMOTE:-}" && -n "${SSH_HOST:-}" ]]; then
    ssh "$SSH_HOST" "rm -f '${FACTORY_KEY_TMP_REMOTE}'" >/dev/null 2>&1 || true
  fi
  if [[ -n "${ENTERPRISE_ENV_TMP_REMOTE:-}" && -n "${SSH_HOST:-}" ]]; then
    ssh "$SSH_HOST" "rm -f '${ENTERPRISE_ENV_TMP_REMOTE}'" >/dev/null 2>&1 || true
  fi
}
