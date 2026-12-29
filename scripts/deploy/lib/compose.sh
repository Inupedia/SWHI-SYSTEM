#!/usr/bin/env bash
# Modular Docker Compose lifecycle management on the remote SSH target.
# Supports per-service input-fingerprint image reuse, selective builds, and parallel DB migrations.

emit_remote_detect_compose_args() {
  cat <<'DETECT_DC'
build_active_dc() {
  DC=(docker compose --env-file "$ENV_FILE" -f infra/compose.yml)
  grep -q '^PRODUCTION_SERVICE_SECRET=.\+' "$ENV_FILE" 2>/dev/null && DC+=(-f infra/compose.production.yml)
  grep -q '^FILES_SERVICE_SECRET=.\+' "$ENV_FILE" 2>/dev/null && DC+=(-f infra/compose.files.yml)
  grep -q '^MESSAGE_SERVICE_SECRET=.\+' "$ENV_FILE" 2>/dev/null && DC+=(-f infra/compose.message.yml)
  grep -q '^AI_SERVICE_SECRET=.\+' "$ENV_FILE" 2>/dev/null && DC+=(-f infra/compose.ai.yml)
  grep -q '^FACTORY_SERVICE_SECRET=.\+' "$ENV_FILE" 2>/dev/null && grep -q '^FACTORY_PUBLISHER_SECRET=.\+' "$ENV_FILE" 2>/dev/null && DC+=(-f infra/compose.factory.yml)
  [[ -f infra/compose.sdk-demo.yml ]] && grep -q '^SYSTEM_PUBLIC_ORIGIN=.\+' "$ENV_FILE" 2>/dev/null && DC+=(-f infra/compose.sdk-demo.yml)
}
DETECT_DC
}

compose_status() {
  run_ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" "$SYSTEM_PORT" "$PRODUCTION_PORT" "$FILES_PORT" "$FACTORY_PORT" "$MESSAGE_PORT" "$AI_PORT" <<EOF
set -euo pipefail
REMOTE_DIR="\$1"; ENV_FILE="\$2"; SYSTEM_PORT="\$3"; PRODUCTION_PORT="\$4"
FILES_PORT="\$5"; FACTORY_PORT="\$6"; MESSAGE_PORT="\$7"; AI_PORT="\${8:-3088}"
cd "\$REMOTE_DIR"
$(emit_remote_detect_compose_args)
build_active_dc
"\${DC[@]}" ps
echo '--- Health ---'
printf 'swhi-web (:%s/__web_health) : ' "\$SYSTEM_PORT"
curl -sS --max-time 3 "http://127.0.0.1:\${SYSTEM_PORT}/__web_health" || echo "UNREACHABLE"
printf 'System   (:%s/health/ready) : ' "\$SYSTEM_PORT"
curl -sS --max-time 3 "http://127.0.0.1:\${SYSTEM_PORT}/health/ready" && echo '' || echo "UNREACHABLE"
printf 'PM       (:%s/health/ready) : ' "\$PRODUCTION_PORT"
curl -sS --max-time 3 "http://127.0.0.1:\${PRODUCTION_PORT}/health/ready" && echo '' || echo "OFFLINE/UNREACHABLE"
printf 'Files    (:%s/health/ready) : ' "\$FILES_PORT"
curl -sS --max-time 3 "http://127.0.0.1:\${FILES_PORT}/health/ready" && echo '' || echo "OFFLINE/UNREACHABLE"
printf 'Message  (:%s/health/ready) : ' "\$MESSAGE_PORT"
curl -sS --max-time 3 "http://127.0.0.1:\${MESSAGE_PORT}/health/ready" && echo '' || echo "OFFLINE/UNREACHABLE"
printf 'AI       (:%s/health/ready) : ' "\$AI_PORT"
curl -sS --max-time 3 "http://127.0.0.1:\${AI_PORT}/health/ready" && echo '' || echo "OFFLINE/UNREACHABLE"
printf 'Factory  (:%s/health/ready) : ' "\$FACTORY_PORT"
curl -sS --max-time 3 "http://127.0.0.1:\${FACTORY_PORT}/health/ready" && echo '' || echo "OFFLINE/UNREACHABLE"
EOF
}

compose_logs() {
  local service="${1:-}"
  run_ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" "${service:-__ALL__}" <<EOF
set -euo pipefail
REMOTE_DIR="\$1"
ENV_FILE="\$2"
LOG_SERVICE="\${3:-}"
if [[ "\$LOG_SERVICE" == "__ALL__" ]]; then
  LOG_SERVICE=""
fi
cd "\$REMOTE_DIR"
$(emit_remote_detect_compose_args)
build_active_dc
if [[ -n "\$LOG_SERVICE" ]]; then
  "\${DC[@]}" logs --tail=80 -f "\$LOG_SERVICE"
else
  "\${DC[@]}" logs --tail=80 -f
fi
EOF
}

compose_down() {
  run_ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" <<EOF
set -euo pipefail
REMOTE_DIR="\$1"
ENV_FILE="\$2"
cd "\$REMOTE_DIR"
$(emit_remote_detect_compose_args)
build_active_dc
"\${DC[@]}" down
EOF
  echo "Stopped SWHI System containers on ${SSH_HOST} (PostgreSQL & file volumes preserved)."
}

compose_factory_down() {
  log_step "Stopping App Factory containers on ${SSH_HOST} (preserving core/production/files & swhi_factory_data volume) ..."
  run_ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" <<'REMOTE_FACTORY_DOWN'
set -euo pipefail
REMOTE_DIR="$1"
ENV_FILE="$2"
cd "$REMOTE_DIR"

for svc in factory-gateway factory-runner factory-api; do
  ctr="swhi-system-${svc}-1"
  if docker ps -a --format '{{.Names}}' | grep -qx "$ctr"; then
    echo "    Stopping & removing ${ctr} ..."
    docker rm -f "$ctr" >/dev/null 2>&1 || true
  fi
done
if docker ps -a --format '{{.Names}}' | grep -qx "swhi-system-factory-web-1"; then
  echo "    Removing legacy container swhi-system-factory-web-1 ..."
  docker rm -f swhi-system-factory-web-1 >/dev/null 2>&1 || true
fi
echo "    App Factory containers stopped. Core, Production, Files and swhi-web remain running."
REMOTE_FACTORY_DOWN
}

compose_deploy_stack() {
  local mode="$1" with_production="$2" with_files="$3" with_factory="$4" with_sdk="$5" prune_orphans="$6"
  local image_tag="${7:-${SWHI_IMAGE_TAG:-}}" with_message="${8:-0}" with_ai="${9:-0}"
  if [[ "$with_factory" == "1" || "$mode" == "ai" ]]; then with_ai=1; fi

  if [[ -z "$image_tag" ]]; then resolve_swhi_image_tag; image_tag="$SWHI_IMAGE_TAG"; fi

  local force_rebuild="${SWHI_FORCE_REBUILD:-0}"
  local force_migrate="${SWHI_FORCE_MIGRATE:-0}"
  local service_fingerprints_compact
  service_fingerprints_compact="$(compute_service_fingerprints_compact || true)"

  log_step "Planning & updating Docker containers on ${SSH_HOST} (mode=${mode}, tag=${image_tag}, force_rebuild=${force_rebuild}, pm=${with_production}, files=${with_files}, message=${with_message}, ai=${with_ai}, factory=${with_factory}, sdk=${with_sdk}) ..."

  local plan_helpers migrate_helpers
  plan_helpers="$(emit_remote_compose_plan_helpers)"
  migrate_helpers="$(emit_remote_migrate_helpers)"

  run_ssh "$SSH_HOST" bash -s -- \
    "$REMOTE_DIR" "$ENV_FILE" "$mode" "$with_production" "$with_files" "$with_factory" "$with_sdk" \
    "$prune_orphans" "$image_tag" "$with_message" "$with_ai" "$force_rebuild" "$force_migrate" \
    "${service_fingerprints_compact:-__NONE__}" <<EOF
set -euo pipefail
REMOTE_DIR="\$1"; ENV_FILE="\$2"; MODE="\$3"; WITH_PRODUCTION="\$4"; WITH_FILES="\$5"
WITH_FACTORY="\$6"; WITH_SDK="\$7"; PRUNE_ORPHANS="\$8"; IMAGE_TAG="\$9"
WITH_MESSAGE="\${10:-0}"; WITH_AI="\${11:-0}"; FORCE_REBUILD="\${12:-0}"; FORCE_MIGRATE="\${13:-0}"
SERVICE_FINGERPRINTS_SPEC="\${14:-__NONE__}"
cd "\$REMOTE_DIR"

mkdir -p "\${REMOTE_DIR}/runtime/web"
chmod 0755 "\${REMOTE_DIR}/runtime" "\${REMOTE_DIR}/runtime/web"

set -a
# shellcheck disable=SC1090
source "\$ENV_FILE"
set +a

export SWHI_IMAGE_TAG="\$IMAGE_TAG"
export SWHI_BUILD_CONCURRENCY="${SWHI_BUILD_CONCURRENCY:-3}"
export DOCKER_BUILDKIT=1
export COMPOSE_DOCKER_CLI_BUILD=1
export BUILDX_NO_DEFAULT_ATTESTATIONS=1

echo "    Remote build env: SWHI_IMAGE_TAG=\${SWHI_IMAGE_TAG}, FORCE_REBUILD=\${FORCE_REBUILD}, DOCKER_BUILDKIT=\${DOCKER_BUILDKIT}, BUILDX_NO_DEFAULT_ATTESTATIONS=\${BUILDX_NO_DEFAULT_ATTESTATIONS}"

DC=(docker compose --env-file "\$ENV_FILE" -f infra/compose.yml)
if [[ "\$WITH_PRODUCTION" == "1" ]]; then DC+=(-f infra/compose.production.yml); fi
if [[ "\$WITH_FILES" == "1" ]]; then DC+=(-f infra/compose.files.yml); fi
if [[ "\$WITH_MESSAGE" == "1" ]]; then DC+=(-f infra/compose.message.yml); fi
if [[ "\$WITH_AI" == "1" ]]; then DC+=(-f infra/compose.ai.yml); fi
if [[ "\$WITH_FACTORY" == "1" ]]; then DC+=(-f infra/compose.factory.yml); fi
if [[ "\$WITH_SDK" == "1" ]]; then DC+=(-f infra/compose.sdk-demo.yml); fi

if [[ "\$WITH_FACTORY" == "1" || "\$WITH_AI" == "1" ]]; then
  _runner_net_internal="\$(docker network inspect -f '{{.Internal}}' swhi-system_factory-runner-net 2>/dev/null || true)"
  if [[ "\$_runner_net_internal" == "false" ]]; then
    echo "    Upgrading swhi-system_factory-runner-net to internal:true ..."
    for _ctr in swhi-system-factory-runner-1 swhi-system-factory-api-1 swhi-system-agent-runner-1 swhi-system-ai-api-1; do
      docker rm -f "\$_ctr" >/dev/null 2>&1 || true
    done
    docker network rm swhi-system_factory-runner-net >/dev/null 2>&1 || true
  fi
fi

${plan_helpers}
${migrate_helpers}

load_target_fingerprints "\$SERVICE_FINGERPRINTS_SPEC"

sync_factory_asset() {
  local src="\$1" dst="\$2" label="\$3"
  if [[ -d "\$src" ]]; then
    mkdir -p "\$dst"
    if command -v rsync >/dev/null 2>&1; then
      if rsync -a --delete --exclude 'node_modules' --exclude 'dist' "\$src/" "\$dst/"; then
        echo "    Factory \${label} runtime assets synced from \${src}"
      else
        echo "    WARNING: failed to sync Factory \${label} assets from \${src} to \${dst}." >&2
      fi
    elif cp -a "\$src/." "\$dst/"; then
      echo "    Factory \${label} runtime assets synced from \${src}"
    else
      echo "    WARNING: failed to copy Factory \${label} assets from \${src} to \${dst}." >&2
    fi
    chmod -R a+rX "\$dst" || true
  else
    echo "    WARNING: Factory \${label} source missing at \${src}; mount \${dst} is empty." >&2
  fi
}

materialize_template_file_deps() {
  local dst="\$1" link target
  [[ -d "\$dst/node_modules/@swhi" ]] || return 0
  for link in "\$dst"/node_modules/@swhi/*; do
    [[ -L "\$link" ]] || continue
    target="\$(readlink -f "\$link" 2>/dev/null || true)"
    if [[ -n "\$target" && -d "\$target" ]]; then
      rm -f "\$link"
      cp -a "\$target" "\$link"
    fi
  done
}

ensure_template_dependency_cache() {
  local dst="\$REMOTE_DIR/infra/app-factory/template"
  local log="/tmp/swhi-factory-template-npm-ci.log"
  if [[ ! -f "\$dst/package-lock.json" ]]; then
    echo "    WARNING: template package-lock.json missing; Runner jobs cannot prepare workspaces." >&2
    return 0
  fi
  if [[ -d "\$dst/node_modules" ]]; then
    materialize_template_file_deps "\$dst"
    chmod -R a+rX "\$dst" || true
    echo "    Factory template dependency cache present."
    return 0
  fi
  echo "    Preparing Factory template dependency cache (one-time npm ci; needs package-registry egress)..."
  if docker run --rm -v "\$dst:/template" -w /template node:24-bookworm-slim \
       npm ci --install-links --no-audit --no-fund >"\$log" 2>&1; then
    materialize_template_file_deps "\$dst"
    chmod -R a+rX "\$dst" || true
    echo "    Factory template dependency cache ready."
  else
    echo "    WARNING: template npm ci failed; see \${log}. Runner workspace preparation will fail." >&2
    tail -n 20 "\$log" >&2 || true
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

validate_swhi_web_config() {
  echo "    Validating swhi-web Nginx templates & syntax via entrypoint (nginx -t) ..."
  "\${DC[@]}" run -T --rm --no-deps swhi-web nginx -t </dev/null
}

retire_legacy_frontend_containers() {
  local ctr
  for ctr in \
    swhi-system-system-web-1 \
    swhi-system-production-management-1 \
    swhi-system-files-web-1 \
    swhi-system-factory-web-1 \
    swhi-system-s01-production-1; do
    if docker ps -a --format '{{.Names}}' | grep -qx "\$ctr"; then
      echo "    Retiring legacy frontend container: \${ctr}"
      docker rm -f "\$ctr" >/dev/null 2>&1 || true
    fi
  done
}

apply_swhi_web() {
  local force_reload="\${1:-0}"
  plan_service_builds "\$FORCE_REBUILD" swhi-web
  build_planned_services
  validate_swhi_web_config
  retire_legacy_frontend_containers
  if [[ "\$force_reload" == "1" ]] && docker ps --format '{{.Names}}' | grep -qx "swhi-system-swhi-web-1"; then
    "\${DC[@]}" up -d --no-deps swhi-web </dev/null
    "\${DC[@]}" exec -T swhi-web nginx -s reload >/dev/null 2>&1 || true
  else
    "\${DC[@]}" up -d --no-deps swhi-web </dev/null
  fi
}

# Sync platform-api & swhi-web config after incremental module deploys WITHOUT rebuilding images.
sync_core_config_without_rebuild() {
  local platform_tag web_tag
  platform_tag="\$(resolve_existing_service_image_tag platform-api)"
  web_tag="\$(resolve_existing_service_image_tag swhi-web)"
  platform_tag="\${platform_tag:-\$IMAGE_TAG}"
  web_tag="\${web_tag:-\$IMAGE_TAG}"
  echo "    Syncing platform-api (tag=\${platform_tag}) and swhi-web (tag=\${web_tag}) config without image rebuild ..."
  SWHI_SWHI_WEB_IMAGE_TAG="\$web_tag" SWHI_IMAGE_TAG="\$web_tag" validate_swhi_web_config
  SWHI_PLATFORM_API_IMAGE_TAG="\$platform_tag" SWHI_SWHI_WEB_IMAGE_TAG="\$web_tag" \
    "\${DC[@]}" up -d --no-deps platform-api swhi-web </dev/null
}

run_module_migrations_and_registrations() {
  local do_platform="\$1" do_prod="\$2" do_files="\$3" do_msg="\$4" do_ai="\$5" do_factory="\$6"
  if [[ "\$do_platform" == "1" ]] && should_run_migration "platform-api" "\$FORCE_REBUILD" "\$FORCE_MIGRATE"; then
    migrate_platform_api
  fi
  if [[ "\$do_platform" == "1" ]]; then
    register_diagnostics_app_if_enabled
  fi

  local pending_mods=()
  if [[ "\$do_prod" == "1" ]] && should_run_migration "production-api" "\$FORCE_REBUILD" "\$FORCE_MIGRATE"; then
    pending_mods+=(production-api)
  fi
  if [[ "\$do_files" == "1" ]] && should_run_migration "file-api" "\$FORCE_REBUILD" "\$FORCE_MIGRATE"; then
    pending_mods+=(file-api)
  fi
  if [[ "\$do_msg" == "1" ]] && should_run_migration "message-api" "\$FORCE_REBUILD" "\$FORCE_MIGRATE"; then
    pending_mods+=(message-api)
  fi
  if [[ "\$do_ai" == "1" ]] && should_run_migration "ai-api" "\$FORCE_REBUILD" "\$FORCE_MIGRATE"; then
    pending_mods+=(ai-api)
  fi
  if [[ "\$do_factory" == "1" ]] && should_run_migration "factory-api" "\$FORCE_REBUILD" "\$FORCE_MIGRATE"; then
    pending_mods+=(factory-api)
  fi

  if [[ "\${#pending_mods[@]}" -gt 0 ]]; then
    run_parallel_module_migrations "\${pending_mods[@]}"
  fi

  if [[ "\$do_msg" == "1" ]] && should_run_app_registration "system.message" "message-api" "\${MESSAGE_PUBLIC_ORIGIN:-}" "" "\$FORCE_REBUILD"; then
    register_message_app
  fi
  if [[ "\$do_ai" == "1" ]] && should_run_app_registration "ai.workspace" "ai-api" "\${AI_PUBLIC_ORIGIN:-}" "" "\$FORCE_REBUILD"; then
    register_ai_app
  fi
  if [[ "\$do_factory" == "1" ]] && should_run_app_registration "factory.workspace" "factory-api" "\${FACTORY_PUBLIC_ORIGIN:-}" "\${FACTORY_APP_GRANT_LOGINS:-}" "\$FORCE_REBUILD"; then
    register_factory_app
  fi
}

if [[ "\$MODE" == "web-config" ]]; then
  apply_swhi_web 1
elif [[ "\$MODE" == "sdk-demo" ]]; then
  plan_service_builds "\$FORCE_REBUILD" sdk-test-app
  build_planned_services
  "\${DC[@]}" up -d --no-deps sdk-test-app </dev/null
elif [[ "\$MODE" == "production" ]]; then
  "\${DC[@]}" up -d postgres </dev/null
  wait_for_postgres
  PROD_SERVICES=(production-api)
  if [[ "\$WITH_SDK" == "1" ]]; then PROD_SERVICES+=(sdk-test-app); fi
  plan_service_builds "\$FORCE_REBUILD" "\${PROD_SERVICES[@]}"
  build_planned_services
  run_module_migrations_and_registrations 0 1 0 0 0 0
  "\${DC[@]}" up -d --no-deps "\${PROD_SERVICES[@]}" </dev/null
  sync_core_config_without_rebuild
elif [[ "\$MODE" == "files" ]]; then
  "\${DC[@]}" up -d postgres </dev/null
  wait_for_postgres
  FILES_SERVICES=(files-preview file-api)
  if [[ "\$WITH_SDK" == "1" ]]; then FILES_SERVICES+=(sdk-test-app); fi
  plan_service_builds "\$FORCE_REBUILD" "\${FILES_SERVICES[@]}"
  build_planned_services
  run_module_migrations_and_registrations 0 0 1 0 0 0
  "\${DC[@]}" up -d --no-deps "\${FILES_SERVICES[@]}" </dev/null
  sync_core_config_without_rebuild
elif [[ "\$MODE" == "message" ]]; then
  "\${DC[@]}" up -d postgres </dev/null
  wait_for_postgres
  plan_service_builds "\$FORCE_REBUILD" message-api
  build_planned_services
  run_module_migrations_and_registrations 0 0 0 1 0 0
  "\${DC[@]}" up -d --no-deps message-api </dev/null
  sync_core_config_without_rebuild
elif [[ "\$MODE" == "ai" ]]; then
  "\${DC[@]}" up -d postgres </dev/null
  wait_for_postgres
  plan_service_builds "\$FORCE_REBUILD" ai-api agent-runner
  build_planned_services
  run_module_migrations_and_registrations 0 0 0 0 1 0
  "\${DC[@]}" up -d --no-deps agent-runner ai-api </dev/null
  sync_core_config_without_rebuild
  if grep -q '^MESSAGE_SERVICE_SECRET=.\+' "\$ENV_FILE" 2>/dev/null && docker ps --format '{{.Names}}' | grep -qx 'swhi-system-message-api-1'; then
    msg_tag="\$(resolve_existing_service_image_tag message-api)"
    msg_tag="\${msg_tag:-\$IMAGE_TAG}"
    SWHI_MESSAGE_API_IMAGE_TAG="\$msg_tag" SWHI_IMAGE_TAG="\$msg_tag" \
      docker compose --env-file "\$ENV_FILE" -f infra/compose.yml -f infra/compose.message.yml up -d --no-deps message-api </dev/null
  fi
elif [[ "\$MODE" == "api" ]]; then
  HAS_AI_ACTIVE=0
  if [[ "\$WITH_AI" == "1" ]] || grep -q '^AI_SERVICE_SECRET=.\+' "\$ENV_FILE" 2>/dev/null; then
    HAS_AI_ACTIVE=1
    if [[ "\$WITH_AI" != "1" ]]; then DC+=(-f infra/compose.ai.yml); fi
  fi
  "\${DC[@]}" up -d postgres </dev/null
  wait_for_postgres
  API_SERVICES=(platform-api)
  if [[ "\$WITH_PRODUCTION" == "1" ]]; then API_SERVICES+=(production-api); fi
  if [[ "\$WITH_FILES" == "1" ]]; then API_SERVICES+=(file-api files-preview); fi
  if [[ "\$WITH_MESSAGE" == "1" ]]; then API_SERVICES+=(message-api); fi
  if [[ "\$HAS_AI_ACTIVE" == "1" ]]; then API_SERVICES+=(agent-runner ai-api); fi
  if [[ "\$WITH_SDK" == "1" ]]; then API_SERVICES+=(sdk-test-app); fi
  plan_service_builds "\$FORCE_REBUILD" "\${API_SERVICES[@]}"
  build_planned_services
  run_module_migrations_and_registrations 1 "\$WITH_PRODUCTION" "\$WITH_FILES" "\$WITH_MESSAGE" "\$HAS_AI_ACTIVE" 0
  "\${DC[@]}" up -d --no-deps "\${API_SERVICES[@]}" </dev/null
elif [[ "\$MODE" == "factory" ]]; then
  sync_factory_runtime_assets
  ensure_template_dependency_cache
  "\${DC[@]}" up -d postgres </dev/null
  wait_for_postgres
  FACTORY_BACKEND_SERVICES=(platform-api agent-runner ai-api factory-api factory-runner factory-gateway)
  if [[ "\$WITH_SDK" == "1" ]]; then FACTORY_BACKEND_SERVICES+=(sdk-test-app); fi
  plan_service_builds "\$FORCE_REBUILD" "\${FACTORY_BACKEND_SERVICES[@]}" swhi-web
  build_planned_services
  validate_swhi_web_config
  run_module_migrations_and_registrations 1 0 0 0 1 1
  retire_legacy_frontend_containers
  "\${DC[@]}" up -d "\${FACTORY_BACKEND_SERVICES[@]}" swhi-web </dev/null
else
  if [[ "\$WITH_FACTORY" == "1" ]]; then
    sync_factory_runtime_assets
    ensure_template_dependency_cache
  fi
  "\${DC[@]}" up -d postgres </dev/null
  wait_for_postgres

  BACKEND_SERVICES=(platform-api)
  if [[ "\$WITH_PRODUCTION" == "1" ]]; then BACKEND_SERVICES+=(production-api); fi
  if [[ "\$WITH_FILES" == "1" ]]; then BACKEND_SERVICES+=(files-preview file-api); fi
  if [[ "\$WITH_MESSAGE" == "1" ]]; then BACKEND_SERVICES+=(message-api); fi
  if [[ "\$WITH_AI" == "1" ]]; then BACKEND_SERVICES+=(agent-runner ai-api); fi
  if [[ "\$WITH_FACTORY" == "1" ]]; then BACKEND_SERVICES+=(factory-api factory-runner factory-gateway); fi
  if [[ "\$WITH_SDK" == "1" ]]; then BACKEND_SERVICES+=(sdk-test-app); fi

  plan_service_builds "\$FORCE_REBUILD" "\${BACKEND_SERVICES[@]}" swhi-web
  build_planned_services
  validate_swhi_web_config
  run_module_migrations_and_registrations 1 "\$WITH_PRODUCTION" "\$WITH_FILES" "\$WITH_MESSAGE" "\$WITH_AI" "\$WITH_FACTORY"
  retire_legacy_frontend_containers

  UP_ARGS=(-d)
  if [[ "\$PRUNE_ORPHANS" == "1" ]]; then UP_ARGS+=(--remove-orphans); fi
  "\${DC[@]}" up "\${UP_ARGS[@]}" "\${BACKEND_SERVICES[@]}" swhi-web </dev/null
fi
EOF
}
