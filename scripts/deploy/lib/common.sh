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
  SYSTEM_PORT="$(web_app_port "system" 2>/dev/null || printf '%s' "${SYSTEM_HTTP_PORT:-3080}")"
  SDK_PORT="${SDK_TEST_HTTP_PORT:-3081}"
  PRODUCTION_PORT="$(web_app_port "production-management" 2>/dev/null || printf '%s' "${PRODUCTION_HTTP_PORT:-3082}")"
  FILES_PORT="$(web_app_port "files" 2>/dev/null || printf '%s' "${FILES_HTTP_PORT:-3083}")"
  FACTORY_PORT="$(web_app_port "app-factory" 2>/dev/null || printf '%s' "${FACTORY_HTTP_PORT:-3085}")"
  DIAGNOSTICS_PORT="$(web_app_port "dev-diagnostics" 2>/dev/null || printf '%s' "${DIAGNOSTICS_HTTP_PORT:-3086}")"
  MESSAGE_PORT="$(web_app_port "message" 2>/dev/null || printf '%s' "${MESSAGE_HTTP_PORT:-3087}")"
  AI_PORT="$(web_app_port "ai" 2>/dev/null || printf '%s' "${AI_HTTP_PORT:-3088}")"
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

# Resolve optional unified app catalog path (infra/apps.catalog.json).
# When absent on branches before the catalog lands, helpers smoothly fall back
# to the 4 built-in official web apps.
web_app_catalog_file() {
  printf '%s' "${SWHI_APPS_CATALOG_PATH:-${ROOT_DIR}/infra/apps.catalog.json}"
}

# Query infra/apps.catalog.json safely via node (with python3 fallback).
# Schema: { apps: [{ key, aliases, pkg, dir, remotePortEnv, defaultRemotePort, module, healthPath }] }
_query_apps_catalog() {
  local action="$1"
  local query="${2:-}"
  local catalog_file
  catalog_file="$(web_app_catalog_file)"
  [[ -f "$catalog_file" ]] || return 2

  if command -v node >/dev/null 2>&1; then
    node -e '
const fs = require("node:fs");
const [catalogPath, action, query] = process.argv.slice(1);
let data;
try {
  data = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
} catch {
  process.exit(2);
}
const apps = Array.isArray(data?.apps) ? data.apps : null;
if (!apps) process.exit(2);

const findByKey = (k) => apps.find((a) => a && typeof a.key === "string" && a.key === k);
const findByAlias = (raw) => apps.find((a) => {
  if (!a || typeof a.key !== "string") return false;
  if (a.key === raw) return true;
  return Array.isArray(a.aliases) && a.aliases.includes(raw);
});

switch (action) {
  case "keys": {
    for (const a of apps) {
      if (a && typeof a.key === "string" && a.key) {
        process.stdout.write(`${a.key}\n`);
      }
    }
    process.exit(0);
  }
  case "normalize": {
    const match = findByAlias(query);
    if (!match) process.exit(1);
    process.stdout.write(match.key);
    process.exit(0);
  }
  case "pkg": {
    const match = findByKey(query);
    if (!match || typeof match.pkg !== "string" || !match.pkg) process.exit(1);
    process.stdout.write(match.pkg);
    process.exit(0);
  }
  case "dist_rel": {
    const match = findByKey(query);
    if (!match || typeof match.dir !== "string" || !match.dir) process.exit(1);
    const cleaned = match.dir.replace(/\/+$/, "");
    process.stdout.write(cleaned.endsWith("/dist") ? cleaned : `${cleaned}/dist`);
    process.exit(0);
  }
  case "port_spec": {
    const match = findByKey(query);
    if (!match) process.exit(1);
    const envName = typeof match.remotePortEnv === "string" ? match.remotePortEnv : "";
    const defPort = match.defaultRemotePort !== undefined && match.defaultRemotePort !== null
      ? String(match.defaultRemotePort)
      : "";
    if (!envName && !defPort) process.exit(1);
    process.stdout.write(`${envName}\t${defPort}`);
    process.exit(0);
  }
  case "module": {
    const match = findByKey(query);
    if (!match || typeof match.module !== "string" || !match.module) process.exit(1);
    process.stdout.write(match.module);
    process.exit(0);
  }
  case "health_path": {
    const match = findByKey(query);
    if (!match || typeof match.healthPath !== "string" || !match.healthPath) process.exit(1);
    process.stdout.write(match.healthPath);
    process.exit(0);
  }
  default:
    process.exit(2);
}
' "$catalog_file" "$action" "$query"
    return $?
  fi

  if command -v python3 >/dev/null 2>&1; then
    python3 - "$catalog_file" "$action" "$query" <<'PY'
import json, sys

catalog_path, action, query = sys.argv[1], sys.argv[2], sys.argv[3]
try:
    with open(catalog_path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
except Exception:
    sys.exit(2)

apps = data.get("apps") if isinstance(data, dict) else None
if not isinstance(apps, list):
    sys.exit(2)

def find_by_key(k):
    for a in apps:
        if isinstance(a, dict) and a.get("key") == k:
            return a
    return None

def find_by_alias(raw):
    for a in apps:
        if not isinstance(a, dict) or not isinstance(a.get("key"), str):
            continue
        if a["key"] == raw:
            return a
        aliases = a.get("aliases")
        if isinstance(aliases, list) and raw in aliases:
            return a
    return None

if action == "keys":
    for a in apps:
        if isinstance(a, dict) and isinstance(a.get("key"), str) and a["key"]:
            sys.stdout.write(a["key"] + "\n")
    sys.exit(0)
elif action == "normalize":
    m = find_by_alias(query)
    if not m:
        sys.exit(1)
    sys.stdout.write(m["key"])
    sys.exit(0)
elif action == "pkg":
    m = find_by_key(query)
    if not m or not isinstance(m.get("pkg"), str) or not m["pkg"]:
        sys.exit(1)
    sys.stdout.write(m["pkg"])
    sys.exit(0)
elif action == "dist_rel":
    m = find_by_key(query)
    if not m or not isinstance(m.get("dir"), str) or not m["dir"]:
        sys.exit(1)
    cleaned = m["dir"].rstrip("/")
    sys.stdout.write(cleaned if cleaned.endswith("/dist") else cleaned + "/dist")
    sys.exit(0)
elif action == "port_spec":
    m = find_by_key(query)
    if not m:
        sys.exit(1)
    env_name = m.get("remotePortEnv") if isinstance(m.get("remotePortEnv"), str) else ""
    def_port = "" if m.get("defaultRemotePort") is None else str(m.get("defaultRemotePort"))
    if not env_name and not def_port:
        sys.exit(1)
    sys.stdout.write(f"{env_name}\t{def_port}")
    sys.exit(0)
elif action == "module":
    m = find_by_key(query)
    if not m or not isinstance(m.get("module"), str) or not m["module"]:
        sys.exit(1)
    sys.stdout.write(m["module"])
    sys.exit(0)
elif action == "health_path":
    m = find_by_key(query)
    if not m or not isinstance(m.get("healthPath"), str) or not m["healthPath"]:
        sys.exit(1)
    sys.stdout.write(m["healthPath"])
    sys.exit(0)
sys.exit(2)
PY
    return $?
  fi

  return 2
}

# List canonical web app keys (prefers infra/apps.catalog.json, falls back to official apps).
web_app_keys() {
  local out rc=0
  out="$(_query_apps_catalog "keys")" || rc=$?
  if [[ "$rc" -eq 0 && -n "$out" ]]; then
    printf '%s\n' "$out"
    return 0
  fi
  printf '%s\n' "system" "production-management" "files" "app-factory" "dev-diagnostics" "message" "ai"
}

# Normalize user-facing app aliases to canonical runtime/web/<app> directory names.
normalize_web_app() {
  local raw="$1"
  local out rc=0
  out="$(_query_apps_catalog "normalize" "$raw")" || rc=$?
  if [[ "$rc" -eq 0 && -n "$out" ]]; then
    printf '%s' "$out"
    return 0
  elif [[ "$rc" -eq 1 ]]; then
    return 1
  fi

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
    dev-diagnostics|diagnostics|diagnostics-web) printf 'dev-diagnostics' ;;
    message|msg|im|message-web) printf 'message' ;;
    ai|ai-web|ai-center) printf 'ai' ;;
    *) return 1 ;;
  esac
}

web_app_pkg() {
  local app="$1"
  local out rc=0
  out="$(_query_apps_catalog "pkg" "$app")" || rc=$?
  if [[ "$rc" -eq 0 && -n "$out" ]]; then
    printf '%s' "$out"
    return 0
  elif [[ "$rc" -eq 1 ]]; then
    return 1
  fi

  case "$app" in
    system) printf '@swhi/system' ;;
    production-management) printf '@swhi/production-management' ;;
    files) printf '@swhi/files' ;;
    app-factory) printf '@swhi/app-factory' ;;
    dev-diagnostics) printf '@swhi/dev-diagnostics' ;;
    message) printf '@swhi/message' ;;
    ai) printf '@swhi/ai' ;;
    *) return 1 ;;
  esac
}

web_app_dist_rel() {
  local app="$1"
  local out rc=0
  out="$(_query_apps_catalog "dist_rel" "$app")" || rc=$?
  if [[ "$rc" -eq 0 && -n "$out" ]]; then
    printf '%s' "$out"
    return 0
  elif [[ "$rc" -eq 1 ]]; then
    return 1
  fi

  case "$app" in
    system) printf 'apps/system/dist' ;;
    production-management) printf 'apps/production-management/dist' ;;
    files) printf 'apps/files/dist' ;;
    app-factory) printf 'apps/app-factory/dist' ;;
    dev-diagnostics) printf 'apps/dev-diagnostics/dist' ;;
    message) printf 'apps/message/dist' ;;
    ai) printf 'apps/ai/dist' ;;
    *) return 1 ;;
  esac
}

web_app_port() {
  local app="$1"
  local spec rc=0 env_name="" def_port="" env_val=""
  spec="$(_query_apps_catalog "port_spec" "$app")" || rc=$?
  if [[ "$rc" -eq 0 && -n "$spec" ]]; then
    IFS=$'\t' read -r env_name def_port <<< "$spec"
    if [[ -n "$env_name" && "$env_name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
      env_val="${!env_name:-}"
    fi
    if [[ -n "$env_val" ]]; then
      printf '%s' "$env_val"
      return 0
    fi
    if [[ -n "$def_port" ]]; then
      printf '%s' "$def_port"
      return 0
    fi
    return 1
  elif [[ "$rc" -eq 1 ]]; then
    return 1
  fi

  case "$app" in
    system) printf '%s' "${SYSTEM_HTTP_PORT:-${SYSTEM_PORT:-3080}}" ;;
    production-management) printf '%s' "${PRODUCTION_HTTP_PORT:-${PRODUCTION_PORT:-3082}}" ;;
    files) printf '%s' "${FILES_HTTP_PORT:-${FILES_PORT:-3083}}" ;;
    app-factory) printf '%s' "${FACTORY_HTTP_PORT:-${FACTORY_PORT:-3085}}" ;;
    dev-diagnostics) printf '%s' "${DIAGNOSTICS_HTTP_PORT:-${DIAGNOSTICS_PORT:-3086}}" ;;
    message) printf '%s' "${MESSAGE_HTTP_PORT:-${MESSAGE_PORT:-3087}}" ;;
    ai) printf '%s' "${AI_HTTP_PORT:-${AI_PORT:-3088}}" ;;
    *) return 1 ;;
  esac
}

web_app_module() {
  local app="$1"
  local out rc=0
  out="$(_query_apps_catalog "module" "$app")" || rc=$?
  if [[ "$rc" -eq 0 && -n "$out" ]]; then
    printf '%s' "$out"
    return 0
  elif [[ "$rc" -eq 1 ]]; then
    return 1
  fi

  case "$app" in
    system) printf 'core' ;;
    production-management) printf 'production' ;;
    files) printf 'files' ;;
    app-factory) printf 'factory' ;;
    dev-diagnostics) printf 'core' ;;
    message) printf 'message' ;;
    ai) printf 'ai' ;;
    *) return 1 ;;
  esac
}

web_app_health_path() {
  local app="$1"
  local out rc=0
  out="$(_query_apps_catalog "health_path" "$app")" || rc=$?
  if [[ "$rc" -eq 0 && -n "$out" ]]; then
    printf '%s' "$out"
    return 0
  elif [[ "$rc" -eq 1 ]]; then
    return 1
  fi

  case "$app" in
    system|production-management|files|app-factory|dev-diagnostics|message|ai) printf '/health/ready' ;;
    *) return 1 ;;
  esac
}

SOURCE_SYNCED=0

sync_source_to_remote() {
  if [[ "$SOURCE_SYNCED" -eq 1 ]]; then
    return 0
  fi
  log_step "Syncing source changes to ${SSH_HOST}:${REMOTE_DIR} ..."
  ssh -n "$SSH_HOST" "mkdir -p '$REMOTE_DIR'"
  rsync -az --delete \
    --exclude='.git' \
    --exclude='.github' \
    --exclude='.turbo' \
    --exclude='.factory-dev' \
    --exclude='.factory-runtime' \
    --exclude='.tools' \
    --exclude='.pnpm-store' \
    --exclude='/runtime' \
    --exclude='/runtime/' \
    --exclude='node_modules' \
    --exclude='**/node_modules' \
    --exclude='**/dist' \
    --exclude='**/coverage' \
    --exclude='test-results' \
    --exclude='playwright-report' \
    --exclude='tests/e2e/__screenshots__' \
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
    ssh -n "$SSH_HOST" "rm -f '${FACTORY_KEY_TMP_REMOTE}'" >/dev/null 2>&1 || true
  fi
  if [[ -n "${ENTERPRISE_ENV_TMP_REMOTE:-}" && -n "${SSH_HOST:-}" ]]; then
    ssh -n "$SSH_HOST" "rm -f '${ENTERPRISE_ENV_TMP_REMOTE}'" >/dev/null 2>&1 || true
  fi
}
