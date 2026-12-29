#!/usr/bin/env bash
set -euo pipefail

# SWHI System modular deployment entrypoint (Phase 1 Docker refactor).
# Reads private SSH host/dir settings from `.env.deploy.local` (gitignored; see `.env.deploy.example`).
# All Docker builds & container operations run exclusively on the remote SSH target.
# Static frontend releases default to local pure-Node `pnpm build` + rsync (pass `--remote-build` to build remotely).
#
# Usage:
#   pnpm deploy:local                       # Daily 6-container stack (core + production + files; no FACTORY_* needed)
#   pnpm deploy:local:core                  # Minimal 3-container stack (postgres + platform-api + swhi-web)
#   pnpm deploy:local:full                  # Full 9-container stack (core + production + files + factory)
#   pnpm deploy:local:web                   # Pure static release: system (zero docker build, zero container restart)
#   pnpm deploy:local:pm                    # Pure static release: production-management
#   pnpm deploy:local:files-web             # Pure static release: files
#   pnpm deploy:local:factory-web           # Pure static release: app-factory
#   pnpm deploy:local:diagnostics-web       # Pure static release: dev-diagnostics (:3086)
#   pnpm deploy:local:frontends             # Pure static release: all official frontends
#   pnpm deploy:local:rollback -- <app> [id]# Atomic 1-second rollback of a single frontend app
#   pnpm deploy:local:production            # Production module update (production-api + production-management static)
#   pnpm deploy:local:files                 # Files module update (file-api + files-preview + files static)
#   pnpm deploy:local:factory               # App Factory module update (platform-api + factory stack + validated swhi-web)
#   pnpm deploy:local:factory:down          # Stop & remove App Factory containers only (preserve core/pm/files & volumes)
#   pnpm deploy:local:api                   # Backend APIs only (platform-api + production-api + file-api + files-preview)
#   pnpm deploy:local:sdk                   # Start/update opt-in sdk-test-app (:3081)
#   pnpm deploy:local -- --web-config       # Validate (nginx -t) & apply swhi-web Nginx config changes
#   pnpm deploy:local -- --status           # Show container status and per-app health
#   pnpm deploy:local -- --logs [service]   # Tail recent container logs
#   pnpm deploy:local -- --down             # Stop containers (preserves PostgreSQL & file volumes)
#
# Optional flags:
#   --remote-build                          # Build frontend Vite bundles on remote host instead of local Node
#   --with-pm | --with-files | --with-factory | --with-sdk-demo
#                                           # Add optional modules to --core / default / --full deploys
#   --prune                                 # Pass --remove-orphans on stack profile deploys (never on partial updates)
#   --skip-image-prune                      # Skip post-deploy SWHI image retention & build-cache governance
#   --force-rebuild                         # Bypass input fingerprints and rebuild all targeted frontends & images
#   --force-migrate                         # Force DB migrations even when service image & migration files are unchanged
#

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_LIB_DIR="${ROOT_DIR}/scripts/deploy/lib"
DEPLOY_STARTED_AT="$(date +%s)"

# shellcheck source=scripts/deploy/lib/common.sh
source "${DEPLOY_LIB_DIR}/common.sh"
# shellcheck source=scripts/deploy/lib/env.sh
source "${DEPLOY_LIB_DIR}/env.sh"
# shellcheck source=scripts/deploy/lib/web-release.sh
source "${DEPLOY_LIB_DIR}/web-release.sh"
# shellcheck source=scripts/deploy/lib/web-batch.sh
source "${DEPLOY_LIB_DIR}/web-batch.sh"
# shellcheck source=scripts/deploy/lib/migrate.sh
source "${DEPLOY_LIB_DIR}/migrate.sh"
# shellcheck source=scripts/deploy/lib/compose-plan.sh
source "${DEPLOY_LIB_DIR}/compose-plan.sh"
# shellcheck source=scripts/deploy/lib/compose.sh
source "${DEPLOY_LIB_DIR}/compose.sh"
# shellcheck source=scripts/deploy/lib/verify.sh
source "${DEPLOY_LIB_DIR}/verify.sh"
# shellcheck source=scripts/deploy/lib/prune.sh
source "${DEPLOY_LIB_DIR}/prune.sh"

MODE="default"
WITH_PRODUCTION=0
WITH_FILES=0
WITH_MESSAGE=0
WITH_AI=0
WITH_FACTORY=0
WITH_SDK_DEMO=0
REMOTE_BUILD=0
PRUNE_ORPHANS=0
SKIP_IMAGE_PRUNE=0
FORCE_REBUILD=0
FORCE_MIGRATE=0
LOG_SERVICE=""
ROLLBACK_APP=""
ROLLBACK_RELEASE=""
EXPLICIT_PM=0
EXPLICIT_FILES=0
EXPLICIT_MESSAGE=0
EXPLICIT_AI=0
EXPLICIT_FACTORY=0

print_usage() {
  sed -n '/^# Usage:/,/^#$/p' "$0" | sed 's/^# \{0,1\}//'
  sed -n '/^# Optional flags:/,/^#$/p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --)
      shift
      ;;
    --core)
      MODE="core"
      shift
      ;;
    --full|--all)
      MODE="full"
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
    --files-web)
      MODE="files-web"
      shift
      ;;
    --factory-web)
      MODE="factory-web"
      shift
      ;;
    --diagnostics-web)
      MODE="diagnostics-web"
      shift
      ;;
    --message-web)
      MODE="message-web"
      shift
      ;;
    --message)
      MODE="message"
      shift
      ;;
    --with-message)
      WITH_MESSAGE=1; EXPLICIT_MESSAGE=1; shift ;;
    --ai-web)
      MODE="ai-web"; shift ;;
    --ai)
      MODE="ai"; shift ;;
    --with-ai)
      WITH_AI=1; EXPLICIT_AI=1; shift ;;
    --frontends)
      MODE="frontends"
      shift
      ;;
    --rollback)
      MODE="rollback"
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
    --factory)
      MODE="factory"
      shift
      ;;
    --factory-down)
      MODE="factory-down"
      shift
      ;;
    --api)
      MODE="api"
      shift
      ;;
    --sdk-demo)
      if [[ "$MODE" == "default" ]]; then
        MODE="sdk-demo"
      else
        WITH_SDK_DEMO=1
      fi
      shift
      ;;
    --with-sdk-demo)
      WITH_SDK_DEMO=1
      shift
      ;;
    --with-pm|--with-production)
      WITH_PRODUCTION=1
      EXPLICIT_PM=1
      shift
      ;;
    --with-files)
      WITH_FILES=1
      EXPLICIT_FILES=1
      shift
      ;;
    --with-factory)
      WITH_FACTORY=1
      EXPLICIT_FACTORY=1
      shift
      ;;
    --remote-build)
      REMOTE_BUILD=1
      shift
      ;;
    --prune)
      PRUNE_ORPHANS=1
      shift
      ;;
    --skip-image-prune)
      SKIP_IMAGE_PRUNE=1
      shift
      ;;
    --force-rebuild)
      FORCE_REBUILD=1
      shift
      ;;
    --force-migrate)
      FORCE_MIGRATE=1
      shift
      ;;
    --web-config)
      MODE="web-config"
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
      print_usage
      exit 0
      ;;
    -*)
      log_err "Unknown option: $1"
      exit 1
      ;;
    *)
      if [[ "$MODE" == "rollback" ]]; then
        if [[ -z "$ROLLBACK_APP" ]]; then
          ROLLBACK_APP="$1"
        elif [[ -z "$ROLLBACK_RELEASE" ]]; then
          ROLLBACK_RELEASE="$1"
        else
          log_err "Unexpected extra rollback argument: $1"
          exit 1
        fi
        shift
      else
        log_err "Unexpected positional argument: $1"
        exit 1
      fi
      ;;
  esac
done

load_local_deploy_config
if [[ "$SKIP_IMAGE_PRUNE" -eq 1 ]]; then
  SWHI_SKIP_IMAGE_PRUNE=1
fi
if [[ "$FORCE_REBUILD" -eq 1 ]]; then
  SWHI_FORCE_REBUILD=1
fi
if [[ "$FORCE_MIGRATE" -eq 1 ]]; then
  SWHI_FORCE_MIGRATE=1
fi
trap cleanup_deploy_tmp EXIT
init_ssh_multiplex

# Operational shortcuts
case "$MODE" in
  status)
    compose_status
    exit 0
    ;;
  logs)
    compose_logs "$LOG_SERVICE"
    exit 0
    ;;
  down)
    compose_down
    exit 0
    ;;
  factory-down)
    compose_factory_down
    exit 0
    ;;
  rollback)
    rollback_web_app "$ROLLBACK_APP" "$ROLLBACK_RELEASE"
    exit 0
    ;;
esac

# Pure static frontend releases (zero docker build, zero container restart)
case "$MODE" in
  web)
    release_web_app "system" 0
    exit 0
    ;;
  production-management)
    release_web_app "production-management" 0
    exit 0
    ;;
  files-web)
    release_web_app "files" 0
    exit 0
    ;;
  factory-web)
    release_web_app "app-factory" 0
    exit 0
    ;;
  diagnostics-web)
    release_web_app "dev-diagnostics" 0
    exit 0
    ;;
  message-web)
    release_web_app "message" 0
    exit 0
    ;;
  ai-web)
    release_web_app "ai" 0
    exit 0
    ;;
  frontends)
    frontend_apps=()
    while IFS= read -r app_key; do
      [[ -z "$app_key" ]] && continue
      frontend_apps+=("$app_key")
    done < <(web_app_keys)
    release_web_apps 0 "${frontend_apps[@]}"
    exit 0
    ;;
esac

# Resolve module selections for stack profiles & partial updates
case "$MODE" in
  default)
    WITH_PRODUCTION=1
    WITH_FILES=1
    WITH_MESSAGE=1
    if [[ "$EXPLICIT_FACTORY" -eq 0 ]]; then
      WITH_FACTORY=0
    fi
    ;;
  core)
    if [[ "$EXPLICIT_PM" -eq 0 ]]; then WITH_PRODUCTION=0; fi
    if [[ "$EXPLICIT_FILES" -eq 0 ]]; then WITH_FILES=0; fi
    if [[ "$EXPLICIT_MESSAGE" -eq 0 ]]; then WITH_MESSAGE=0; fi
    if [[ "$EXPLICIT_AI" -eq 0 ]]; then WITH_AI=0; fi
    if [[ "$EXPLICIT_FACTORY" -eq 0 ]]; then WITH_FACTORY=0; fi
    ;;
  full)
    WITH_PRODUCTION=1; WITH_FILES=1; WITH_MESSAGE=1; WITH_AI=1; WITH_FACTORY=1
    ;;
  production) WITH_PRODUCTION=1 ;;
  files) WITH_FILES=1 ;;
  message) WITH_MESSAGE=1 ;;
  ai) WITH_AI=1 ;;
  factory) WITH_FACTORY=1; WITH_AI=1 ;;
  api)
    WITH_PRODUCTION=1
    WITH_FILES=1
    WITH_MESSAGE=1
    ;;
  sdk-demo)
    WITH_SDK_DEMO=1
    ;;
esac

# Execute requested container/module deployment
resolve_swhi_image_tag

case "$MODE" in
  web-config)
    sync_source_to_remote
    compose_deploy_stack "web-config" 0 0 0 0 0 "$SWHI_IMAGE_TAG"
    verify_deployment 1 0 0 0 0
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
  sdk-demo)
    sync_source_to_remote
    sync_remote_env 0 0 0
    compose_deploy_stack "sdk-demo" 0 0 0 1 0 "$SWHI_IMAGE_TAG"
    verify_deployment 0 0 0 0 1
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
  production)
    sync_source_to_remote
    sync_remote_env 1 0 0
    compose_deploy_stack "production" 1 0 0 "$WITH_SDK_DEMO" 0 "$SWHI_IMAGE_TAG"
    release_web_app "production-management" 0
    verify_deployment 1 1 0 0 "$WITH_SDK_DEMO"
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
  files)
    sync_source_to_remote
    sync_remote_env 0 1 0
    compose_deploy_stack "files" 0 1 0 "$WITH_SDK_DEMO" 0 "$SWHI_IMAGE_TAG"
    release_web_app "files" 0
    verify_deployment 1 0 1 0 "$WITH_SDK_DEMO"
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
  message)
    sync_source_to_remote
    sync_remote_env 0 0 0 1 0
    release_web_app "message" 1
    compose_deploy_stack "message" 0 0 0 "$WITH_SDK_DEMO" 0 "$SWHI_IMAGE_TAG" 1 0
    verify_deployment 1 0 0 0 "$WITH_SDK_DEMO" 1 0
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
  ai)
    sync_source_to_remote
    sync_remote_env 0 0 0 0 1
    release_web_app "ai" 1
    compose_deploy_stack "ai" 0 0 0 "$WITH_SDK_DEMO" 0 "$SWHI_IMAGE_TAG" 0 1
    verify_deployment 1 0 0 0 "$WITH_SDK_DEMO" 0 1
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
  api)
    sync_source_to_remote
    sync_remote_env "$WITH_PRODUCTION" "$WITH_FILES" 0 "$WITH_MESSAGE" "$WITH_AI"
    compose_deploy_stack "api" "$WITH_PRODUCTION" "$WITH_FILES" 0 "$WITH_SDK_DEMO" 0 "$SWHI_IMAGE_TAG" "$WITH_MESSAGE" "$WITH_AI"
    verify_deployment 1 "$WITH_PRODUCTION" "$WITH_FILES" 0 "$WITH_SDK_DEMO" "$WITH_MESSAGE" "$WITH_AI"
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
  factory)
    sync_source_to_remote
    sync_remote_env 0 0 1 0 1
    # Stage static bundles before swhi-web apply so first-time migration has releases on disk.
    release_web_apps 1 "system" "ai" "app-factory"
    compose_deploy_stack "factory" 0 0 1 "$WITH_SDK_DEMO" 0 "$SWHI_IMAGE_TAG" 0 1
    verify_deployment 1 0 0 1 "$WITH_SDK_DEMO" 0 1
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
  core|default|full)
    sync_source_to_remote
    sync_remote_env "$WITH_PRODUCTION" "$WITH_FILES" "$WITH_FACTORY" "$WITH_MESSAGE" "$WITH_AI"
    # Stage target static bundles in one parallel Turbo build + batch upload before compose apply.
    stage_web_apps=("system" "dev-diagnostics")
    if [[ "$WITH_PRODUCTION" -eq 1 ]]; then stage_web_apps+=("production-management"); fi
    if [[ "$WITH_FILES" -eq 1 ]]; then stage_web_apps+=("files"); fi
    if [[ "$WITH_MESSAGE" -eq 1 ]]; then stage_web_apps+=("message"); fi
    if [[ "$WITH_AI" -eq 1 ]]; then stage_web_apps+=("ai"); fi
    if [[ "$WITH_FACTORY" -eq 1 ]]; then stage_web_apps+=("app-factory"); fi
    release_web_apps 1 "${stage_web_apps[@]}"
    compose_deploy_stack "$MODE" "$WITH_PRODUCTION" "$WITH_FILES" "$WITH_FACTORY" "$WITH_SDK_DEMO" "$PRUNE_ORPHANS" "$SWHI_IMAGE_TAG" "$WITH_MESSAGE" "$WITH_AI"
    verify_deployment 1 "$WITH_PRODUCTION" "$WITH_FILES" "$WITH_FACTORY" "$WITH_SDK_DEMO" "$WITH_MESSAGE" "$WITH_AI"
    prune_swhi_images_and_cache "$SWHI_IMAGE_TAG"
    ;;
esac

echo ""
echo "=========================================================="
echo " SWHI System deployed on ${SSH_HOST} (${REMOTE_IP}) [mode=${MODE}]"
echo " Duration                  : $(( $(date +%s) - DEPLOY_STARTED_AT ))s"
echo " Image Tag                 : ${SWHI_IMAGE_TAG}"
echo " Web System URL            : http://${REMOTE_IP}:${SYSTEM_PORT}"
if [[ "$WITH_PRODUCTION" -eq 1 ]]; then
  echo " Production Management URL : http://${REMOTE_IP}:${PRODUCTION_PORT}"
fi
if [[ "$WITH_FILES" -eq 1 ]]; then
  echo " Files App URL             : http://${REMOTE_IP}:${FILES_PORT}"
fi
if [[ "$WITH_FACTORY" -eq 1 ]]; then
  echo " Factory UI URL            : http://${REMOTE_IP}:${FACTORY_PORT}"
  echo " Factory official gateway  : http://${REMOTE_IP}:${FACTORY_OFFICIAL_PORT_BASE}-$((FACTORY_OFFICIAL_PORT_BASE + FACTORY_OFFICIAL_PORT_COUNT - 1))"
  echo " Factory preview  gateway  : http://${REMOTE_IP}:${FACTORY_PREVIEW_PORT_BASE}-$((FACTORY_PREVIEW_PORT_BASE + FACTORY_PREVIEW_PORT_COUNT - 1))"
fi
if [[ "$WITH_SDK_DEMO" -eq 1 ]]; then
  echo " SDK Test App URL          : http://${REMOTE_IP}:${SDK_PORT}"
fi
echo " Quick Commands:"
echo "   pnpm deploy:local              (daily 6-container stack: core + pm + files)"
echo "   pnpm deploy:local:core         (minimal 3-container stack)"
echo "   pnpm deploy:local:full         (full 9-container stack incl. factory)"
echo "   pnpm deploy:local:web|pm|files-web|factory-web|frontends  (static release, 0 docker build)"
echo "   pnpm deploy:local:rollback -- <app> [release_id]          (atomic 1s frontend rollback)"
echo "   pnpm deploy:local:production|files|factory|api            (module update)"
echo "   pnpm deploy:local:factory:down                            (stop factory containers)"
echo "=========================================================="
