#!/usr/bin/env bash
set -euo pipefail

# SWHI System isolated remote verification & test runner.
# Offloads heavy lint, typecheck, unit/PG-integration tests, builds, OpenAPI drift checks,
# and Playwright E2E suites from the developer's local Mac to the remote Linux Docker server.
#
# Hard isolation guarantees:
# - Syncs source to "${SWHI_REMOTE_CI_DIR:-${SWHI_REMOTE_DIR}-ci}/workspace" (NEVER touches live ${SWHI_REMOTE_DIR}).
# - Uses dedicated Docker network "swhi-ci-net" and RAM-backed "swhi-ci-postgres" (tmpfs, _test DBs only, zero host ports,
#   zero persistent volumes; NEVER touches swhi-system-postgres-1 or the 4 locked production/local volumes).
# - Runs container workloads as the remote SSH user's UID:GID with shared /ci mount so pnpm hardlinks,
#   node_modules, and Turborepo (.turbo) caches persist cleanly across runs.
#
# Usage:
#   pnpm test:remote [pkg-or-filter...]          # Workspace unit + isolated PostgreSQL integration tests
#   pnpm test:remote scripts/check-docs.test.mjs # Root script unit test(s) on remote server
#   pnpm test:scripts:remote                     # All root script unit tests on remote server
#   pnpm typecheck:remote [pkg-or-filter...]     # Remote Turborepo typecheck
#   pnpm lint:remote [eslint-args...]            # Remote ESLint + oxlint
#   pnpm build:remote [pkg-or-filter...]         # Clean-dist + cached Turborepo build on remote server
#   pnpm test:e2e:remote [playwright-args...]    # Headless Chromium & WebKit E2E on remote server
#   pnpm check:remote [--with-e2e]               # Full CI gate suite on remote server
#   pnpm exec:remote [--with-pg] -- <cmd...>     # Run any workspace command inside the isolated remote sandbox
#   bash scripts/remote-verify.sh down [--clean] # Stop swhi-ci-postgres (add --clean to wipe remote CI caches)
#
# Optional wrapper flags (before `--`):
#   --filter <target> | --filter=<target>        # Scope test/typecheck/build to specific workspace package(s)
#   --no-pg                                      # Skip isolated PostgreSQL container setup in `test` mode
#   --with-pg                                    # Provision isolated PostgreSQL `_test` DBs in `exec` mode
#   --with-e2e                                   # Append Playwright E2E suite to `check` mode
#   --install                                    # Force `pnpm install --frozen-lockfile` regardless of manifest hash
#   --clean-dist                                 # Wipe workspace `**/dist` before running (keeps `.turbo` cache)
#   --clean                                      # Wipe remote `node_modules`, `.turbo`, and `**/dist` (or full CI dir with `down`)
#   --dry-run                                    # Print resolved remote target and container command without executing

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_LIB_DIR="${ROOT_DIR}/scripts/deploy/lib"

# shellcheck source=scripts/deploy/lib/ssh.sh
source "${DEPLOY_LIB_DIR}/ssh.sh"

print_usage() {
  sed -n '/^# Usage:/,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

log_step() {
  echo "==> [remote-verify] $*"
}

log_err() {
  echo "ERROR: [remote-verify] $*" >&2
}

if [[ $# -eq 0 || "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  print_usage
  exit 0
fi

MODE="$1"
shift

case "$MODE" in
  static|lint|typecheck|test|test:scripts|build|e2e|check|exec|down) ;;
  *)
    log_err "Unknown mode '${MODE}'. Expected: static | lint | typecheck | test | test:scripts | build | e2e | check | exec | down"
    print_usage >&2
    exit 1
    ;;
esac

DRY_RUN=0
NO_PG=0
WITH_PG=0
WITH_E2E=0
FORCE_INSTALL=0
CLEAN_DIST=0
CLEAN_ALL=0
TURBO_FILTERS=()
PASSTHROUGH_ARGS=()
SCRIPT_TEST_TARGETS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
  -h|--help) print_usage; exit 0 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --no-pg) NO_PG=1; shift ;;
    --with-pg) WITH_PG=1; shift ;;
    --with-e2e) WITH_E2E=1; shift ;;
    --install) FORCE_INSTALL=1; shift ;;
    --clean-dist) CLEAN_DIST=1; shift ;;
    --clean) CLEAN_ALL=1; shift ;;
    --filter)
      if [[ $# -lt 2 ]]; then
        log_err "--filter requires a package/path argument."
        exit 1
      fi
      TURBO_FILTERS+=("--filter=$2")
      shift 2
      ;;
    --filter=*)
      TURBO_FILTERS+=("$1")
      shift
      ;;
    --)
      shift
      PASSTHROUGH_ARGS+=("$@")
      break
      ;;
    *)
      if [[ "$MODE" == "test" && "$1" == scripts/*.test.mjs ]]; then
        SCRIPT_TEST_TARGETS+=("$1")
      elif [[ ("$MODE" == "test" || "$MODE" == "typecheck" || "$MODE" == "build") && "$1" != -* ]]; then
        TURBO_FILTERS+=("--filter=$1")
      else
        PASSTHROUGH_ARGS+=("$1")
      fi
      shift
      ;;
  esac
done

DEPLOY_ENV_FILE="${SWHI_DEPLOY_ENV_FILE:-${ROOT_DIR}/.env.deploy.local}"
if [[ -f "$DEPLOY_ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$DEPLOY_ENV_FILE"
  set +a
fi

SSH_HOST="${SWHI_DEPLOY_HOST:-}"
LIVE_REMOTE_DIR="${SWHI_REMOTE_DIR:-}"
LIVE_REMOTE_DIR="${LIVE_REMOTE_DIR%/}"
REMOTE_CI_DIR="${SWHI_REMOTE_CI_DIR:-${LIVE_REMOTE_DIR:+"${LIVE_REMOTE_DIR}-ci"}}"
REMOTE_CI_DIR="${REMOTE_CI_DIR%/}"
TEST_CONCURRENCY="${SWHI_REMOTE_TEST_CONCURRENCY:-6}"

if [[ -z "$SSH_HOST" || -z "$LIVE_REMOTE_DIR" || -z "$REMOTE_CI_DIR" ]]; then
  log_err "Missing SWHI_DEPLOY_HOST or SWHI_REMOTE_DIR (checked ${DEPLOY_ENV_FILE})."
  exit 1
fi

if [[ "$REMOTE_CI_DIR" == "/" || "$REMOTE_CI_DIR" == "$LIVE_REMOTE_DIR" || "$REMOTE_CI_DIR" == "${LIVE_REMOTE_DIR}/"* ]]; then
  log_err "Safety guard: SWHI_REMOTE_CI_DIR ('${REMOTE_CI_DIR}') must be isolated from live SWHI_REMOTE_DIR ('${LIVE_REMOTE_DIR}')."
  exit 1
fi

quote_args() {
  local out="" arg
  for arg in "$@"; do
    out+=" $(printf '%q' "$arg")"
  done
  printf '%s' "${out# }"
}

NEEDS_PG=0
NEEDS_E2E=0
INNER_CMD=""

case "$MODE" in
  static)
    INNER_CMD="pnpm check:static"
    ;;
  lint)
    if [[ ${#PASSTHROUGH_ARGS[@]} -gt 0 ]]; then
      INNER_CMD="pnpm exec eslint $(quote_args "${PASSTHROUGH_ARGS[@]}")"
    else
      INNER_CMD="pnpm lint"
    fi
    ;;
  typecheck)
    INNER_CMD="pnpm exec turbo run typecheck"
    [[ ${#TURBO_FILTERS[@]} -gt 0 ]] && INNER_CMD+=" $(quote_args "${TURBO_FILTERS[@]}")"
    [[ ${#PASSTHROUGH_ARGS[@]} -gt 0 ]] && INNER_CMD+=" $(quote_args "${PASSTHROUGH_ARGS[@]}")"
    ;;
  test:scripts)
    if [[ ${#PASSTHROUGH_ARGS[@]} -gt 0 ]]; then
      INNER_CMD="pnpm exec vitest run $(quote_args "${PASSTHROUGH_ARGS[@]}")"
    else
      INNER_CMD="pnpm test:scripts"
    fi
    ;;
  test)
    if [[ ${#SCRIPT_TEST_TARGETS[@]} -gt 0 && ${#TURBO_FILTERS[@]} -eq 0 ]]; then
      INNER_CMD="pnpm exec vitest run $(quote_args "${SCRIPT_TEST_TARGETS[@]}")"
      [[ ${#PASSTHROUGH_ARGS[@]} -gt 0 ]] && INNER_CMD+=" $(quote_args "${PASSTHROUGH_ARGS[@]}")"
      [[ "$WITH_PG" -eq 1 ]] && NEEDS_PG=1
    else
      [[ "$NO_PG" -eq 0 ]] && NEEDS_PG=1
      INNER_CMD="pnpm exec turbo run test --concurrency=$(printf '%q' "$TEST_CONCURRENCY")"
      [[ ${#TURBO_FILTERS[@]} -gt 0 ]] && INNER_CMD+=" $(quote_args "${TURBO_FILTERS[@]}")"
      [[ ${#PASSTHROUGH_ARGS[@]} -gt 0 ]] && INNER_CMD+=" $(quote_args "${PASSTHROUGH_ARGS[@]}")"
    fi
    ;;
  build)
    CLEAN_DIST=1
    INNER_CMD="pnpm exec turbo run build"
    [[ ${#TURBO_FILTERS[@]} -gt 0 ]] && INNER_CMD+=" $(quote_args "${TURBO_FILTERS[@]}")"
    [[ ${#PASSTHROUGH_ARGS[@]} -gt 0 ]] && INNER_CMD+=" $(quote_args "${PASSTHROUGH_ARGS[@]}")"
    ;;
  e2e)
    NEEDS_PG=1
    NEEDS_E2E=1
    INNER_CMD="pnpm exec turbo run build --filter=@swhi/platform-api... --filter=@swhi/system^... --filter=@swhi/sdk-test-app^... && CI=true pnpm exec playwright test"
    [[ ${#PASSTHROUGH_ARGS[@]} -gt 0 ]] && INNER_CMD+=" $(quote_args "${PASSTHROUGH_ARGS[@]}")"
    ;;
  check)
    NEEDS_PG=1
    CLEAN_DIST=1
    INNER_CMD="pnpm check:static && pnpm lint && pnpm typecheck && pnpm test:scripts && pnpm build && pnpm check:artifacts && pnpm check:openapi && pnpm check:api-types && pnpm db:migrate && pnpm exec turbo run test --concurrency=$(printf '%q' "$TEST_CONCURRENCY")"
    if [[ "$WITH_E2E" -eq 1 ]]; then
      NEEDS_E2E=1
      INNER_CMD+=" && CI=true pnpm exec playwright test"
    fi
    ;;
  exec)
    if [[ ${#PASSTHROUGH_ARGS[@]} -eq 0 ]]; then
      log_err "Mode 'exec' requires a command after '--' (e.g. pnpm exec:remote -- pnpm --filter @swhi/ai-api test)."
      exit 1
    fi
    [[ "$WITH_PG" -eq 1 ]] && NEEDS_PG=1
    INNER_CMD="$(quote_args "${PASSTHROUGH_ARGS[@]}")"
    ;;
  down)
    INNER_CMD=""
    ;;
esac

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "HOST=${SSH_HOST}"
  echo "LIVE_REMOTE_DIR=${LIVE_REMOTE_DIR}"
  echo "REMOTE_CI_DIR=${REMOTE_CI_DIR}"
  echo "MODE=${MODE}"
  echo "NEEDS_PG=${NEEDS_PG}"
  echo "NEEDS_E2E=${NEEDS_E2E}"
  echo "CLEAN_DIST=${CLEAN_DIST}"
  echo "CLEAN_ALL=${CLEAN_ALL}"
  echo "CMD=${INNER_CMD}"
  exit 0
fi

trap 'close_ssh_multiplex' EXIT
init_ssh_multiplex

if [[ "$MODE" == "down" ]]; then
  log_step "Stopping isolated CI Postgres/network on ${SSH_HOST} (clean=${CLEAN_ALL}) ..."
  run_ssh "$SSH_HOST" bash -s -- "$REMOTE_CI_DIR" "$CLEAN_ALL" <<'REMOTE_DOWN_EOF'
set -euo pipefail
REMOTE_CI_DIR="$1"
CLEAN_ALL="$2"
docker rm -f swhi-ci-postgres >/dev/null 2>&1 || true
docker network rm swhi-ci-net >/dev/null 2>&1 || true
if [[ "$CLEAN_ALL" == "1" && -n "$REMOTE_CI_DIR" && "$REMOTE_CI_DIR" != "/" ]]; then
  rm -rf "$REMOTE_CI_DIR"
  echo "    Removed isolated remote CI cache directory: ${REMOTE_CI_DIR}"
fi
REMOTE_DOWN_EOF
  exit 0
fi

STARTED_AT="$(date +%s)"
log_step "Syncing workspace to ${SSH_HOST}:${REMOTE_CI_DIR}/workspace ..."
run_ssh -n "$SSH_HOST" "mkdir -p '$REMOTE_CI_DIR/workspace' '$REMOTE_CI_DIR/pnpm-store' '$REMOTE_CI_DIR/home' '$REMOTE_CI_DIR/ms-playwright'"
run_rsync -az --delete \
  --include='.gitkeep' \
  --exclude='.git' \
  --exclude='.turbo' \
  --exclude='.pnpm-store' \
  --exclude='.factory-dev' \
  --exclude='.factory-runtime' \
  --exclude='.tools' \
  --exclude='.impeccable' \
  --exclude='/runtime' \
  --exclude='/runtime/' \
  --exclude='node_modules' \
  --exclude='**/node_modules' \
  --exclude='**/dist' \
  --exclude='**/coverage' \
  --exclude='test-results' \
  --exclude='playwright-report' \
  --exclude='tests/e2e/__screenshots__/darwin' \
  --exclude='services/app-factory/engineering/templates/app-template/vendor' \
  --exclude='infra/app-factory/template/*' \
  --exclude='infra/app-factory/skills/*' \
  --exclude='infra/app-factory/hidden-tests/*' \
  --exclude='infra/app-factory/distribution/*' \
  --exclude='infra/app-factory/ms-playwright/*' \
  --exclude='.env' \
  --exclude='.env.local' \
  --exclude='.env.*.local' \
  --exclude='.env.local-server' \
  --exclude='*.tsbuildinfo' \
  --exclude='*.log' \
  --exclude='.DS_Store' \
  "$ROOT_DIR/" "${SSH_HOST}:${REMOTE_CI_DIR}/workspace/"

INNER_CMD_B64="$(printf '%s' "$INNER_CMD" | base64 | tr -d '\r\n')"

log_step "Running [${MODE}] on ${SSH_HOST} (pg=${NEEDS_PG}, e2e=${NEEDS_E2E}) ..."
run_ssh "$SSH_HOST" bash -s -- \
  "$REMOTE_CI_DIR" \
  "$LIVE_REMOTE_DIR" \
  "$NEEDS_PG" \
  "$NEEDS_E2E" \
  "$FORCE_INSTALL" \
  "$CLEAN_DIST" \
  "$CLEAN_ALL" \
  "$INNER_CMD_B64" <<'REMOTE_EXEC_EOF'
set -euo pipefail

REMOTE_CI_DIR="$1"
LIVE_REMOTE_DIR="$2"
NEEDS_PG="$3"
NEEDS_E2E="$4"
FORCE_INSTALL="$5"
CLEAN_DIST="$6"
CLEAN_ALL="$7"
INNER_CMD_B64="$8"

exec 9>"${REMOTE_CI_DIR}/.ci.lock"
if ! flock -n 9; then
  echo "==> [remote-verify] Waiting for active remote verification lock on ${REMOTE_CI_DIR} ..."
  flock 9
fi

HOST_UID="$(id -u)"
HOST_GID="$(id -g)"
BASE_IMAGE="swhi-ci-runner:node22-v1-${HOST_UID}-${HOST_GID}"
RUNNER_IMAGE="$BASE_IMAGE"

if ! docker image inspect "$BASE_IMAGE" >/dev/null 2>&1; then
  echo "==> [remote-verify] Building cached runner image ${BASE_IMAGE} (one-time setup) ..."
  docker build -t "$BASE_IMAGE" \
    --build-arg HOST_UID="$HOST_UID" \
    --build-arg HOST_GID="$HOST_GID" \
    - <<'DOCKERFILE_BASE'
FROM node:22-bookworm-slim
ARG HOST_UID=1000
ARG HOST_GID=1000
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
      ca-certificates curl git openssh-client openssl postgresql-client procps rsync && \
    rm -rf /var/lib/apt/lists/* && \
    corepack enable && \
    corepack prepare pnpm@10.33.2 --activate && \
    if ! getent group "${HOST_GID}" >/dev/null 2>&1; then groupadd -g "${HOST_GID}" swhici; fi && \
    if ! getent passwd "${HOST_UID}" >/dev/null 2>&1; then useradd -u "${HOST_UID}" -g "${HOST_GID}" -m -s /bin/bash swhici; fi
DOCKERFILE_BASE
fi

PW_MOUNT_ARGS=()
PW_NEEDS_INSTALL=0
if [[ "$NEEDS_E2E" == "1" ]]; then
  E2E_IMAGE="swhi-ci-runner:node22-e2e-v1-${HOST_UID}-${HOST_GID}"
  if ! docker image inspect "$E2E_IMAGE" >/dev/null 2>&1; then
    echo "==> [remote-verify] Building cached Playwright E2E runner image ${E2E_IMAGE} (one-time setup) ..."
    docker build -t "$E2E_IMAGE" --build-arg BASE_IMAGE="$BASE_IMAGE" - <<'DOCKERFILE_E2E'
ARG BASE_IMAGE
FROM ${BASE_IMAGE}
ENV DEBIAN_FRONTEND=noninteractive
RUN pnpm --package=@playwright/test@1.52.0 dlx playwright install-deps chromium webkit && \
    rm -rf /var/lib/apt/lists/*
DOCKERFILE_E2E
  fi
  RUNNER_IMAGE="$E2E_IMAGE"
  if [[ -d "${LIVE_REMOTE_DIR}/infra/app-factory/ms-playwright" ]] && compgen -G "${LIVE_REMOTE_DIR}/infra/app-factory/ms-playwright/chromium_headless_shell-*" >/dev/null && compgen -G "${LIVE_REMOTE_DIR}/infra/app-factory/ms-playwright/webkit-*" >/dev/null; then
    PW_MOUNT_ARGS=(-v "${LIVE_REMOTE_DIR}/infra/app-factory/ms-playwright:/ms-playwright:ro" -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright)
  else
    PW_MOUNT_ARGS=(-v "${REMOTE_CI_DIR}/ms-playwright:/ms-playwright" -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright)
    if ! compgen -G "${REMOTE_CI_DIR}/ms-playwright/chromium_headless_shell-*" >/dev/null || ! compgen -G "${REMOTE_CI_DIR}/ms-playwright/webkit-*" >/dev/null; then
      PW_NEEDS_INSTALL=1
    fi
  fi
fi

if [[ "$CLEAN_ALL" == "1" ]]; then
  rm -rf "${REMOTE_CI_DIR}/workspace/node_modules" "${REMOTE_CI_DIR}/workspace/.turbo" "${REMOTE_CI_DIR}/.ci-manifest.sha256"
  find "${REMOTE_CI_DIR}/workspace" -maxdepth 3 \( -name node_modules -o -name dist \) -exec rm -rf {} +
elif [[ "$CLEAN_DIST" == "1" ]]; then
  find "${REMOTE_CI_DIR}/workspace" -maxdepth 3 -name dist -not -path "*/node_modules/*" -exec rm -rf {} +
fi

DOCKER_NET_ARGS=()
DOCKER_PG_ENV_ARGS=()
if [[ "$NEEDS_PG" == "1" ]]; then
  docker network inspect swhi-ci-net >/dev/null 2>&1 || docker network create swhi-ci-net >/dev/null
  if ! docker ps --format '{{.Names}}' | grep -Fxq 'swhi-ci-postgres'; then
    docker rm -f swhi-ci-postgres >/dev/null 2>&1 || true
    docker run -d \
      --name swhi-ci-postgres \
      --network swhi-ci-net \
      --tmpfs /var/lib/postgresql/data:rw,size=512m \
      -e POSTGRES_USER=swhi_migrator \
      -e POSTGRES_PASSWORD=ci_migrator_password \
      -e POSTGRES_DB=postgres \
      postgres:16-alpine \
      postgres -c fsync=off -c synchronous_commit=off -c full_page_writes=off >/dev/null
  fi
  for _ in $(seq 1 30); do
    if docker exec swhi-ci-postgres pg_isready -U swhi_migrator -d postgres >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
  docker exec -i swhi-ci-postgres psql -U swhi_migrator -d postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL_RESET'
DROP DATABASE IF EXISTS swhi_system_test WITH (FORCE);
DROP DATABASE IF EXISTS swhi_files_test WITH (FORCE);
DROP DATABASE IF EXISTS swhi_production_test WITH (FORCE);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    CREATE ROLE swhi_app LOGIN PASSWORD 'ci_app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  ELSE
    ALTER ROLE swhi_app WITH LOGIN PASSWORD 'ci_app_password';
  END IF;
END
$$;
CREATE DATABASE swhi_system_test;
CREATE DATABASE swhi_files_test;
CREATE DATABASE swhi_production_test;
SQL_RESET
  docker exec -i swhi-ci-postgres psql -U swhi_migrator -d swhi_system_test -v ON_ERROR_STOP=1 >/dev/null <<'SQL_GRANTS'
GRANT CONNECT ON DATABASE swhi_system_test TO swhi_app;
GRANT USAGE ON SCHEMA public TO swhi_app;
ALTER DEFAULT PRIVILEGES FOR ROLE swhi_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO swhi_app;
SQL_GRANTS

  DOCKER_NET_ARGS=(--network swhi-ci-net)
  DOCKER_PG_ENV_ARGS=(
    -e DATABASE_MIGRATION_URL="postgresql://swhi_migrator:ci_migrator_password@swhi-ci-postgres:5432/swhi_system_test"
    -e DATABASE_URL="postgresql://swhi_app:ci_app_password@swhi-ci-postgres:5432/swhi_system_test"
    -e FILES_TEST_DATABASE_URL="postgresql://swhi_migrator:ci_migrator_password@swhi-ci-postgres:5432/swhi_files_test"
    -e PRODUCTION_TEST_DATABASE_URL="postgresql://swhi_migrator:ci_migrator_password@swhi-ci-postgres:5432/swhi_production_test"
    -e REQUIRE_PG_TESTS="1"
  )
fi

docker run --rm --init \
  --shm-size=1g \
  --user "${HOST_UID}:${HOST_GID}" \
  "${DOCKER_NET_ARGS[@]}" \
  "${DOCKER_PG_ENV_ARGS[@]}" \
  "${PW_MOUNT_ARGS[@]}" \
  -v "${REMOTE_CI_DIR}:/ci" \
  -w /ci/workspace \
  -e HOME=/ci/home \
  -e NPM_CONFIG_STORE_DIR=/ci/pnpm-store \
  -e GIT_AUTHOR_NAME="SWHI Remote CI" \
  -e GIT_AUTHOR_EMAIL="ci@swhi.local" \
  -e GIT_COMMITTER_NAME="SWHI Remote CI" \
  -e GIT_COMMITTER_EMAIL="ci@swhi.local" \
  -e FORCE_INSTALL="$FORCE_INSTALL" \
  -e NEEDS_PG="$NEEDS_PG" \
  -e PW_NEEDS_INSTALL="$PW_NEEDS_INSTALL" \
  -e INNER_CMD_B64="$INNER_CMD_B64" \
  "$RUNNER_IMAGE" \
  bash -c '
    set -euo pipefail
    MANIFEST_HASH="$(
      find . -maxdepth 3 -name package.json -not -path "*/node_modules/*" | LC_ALL=C sort | xargs sha256sum
      sha256sum pnpm-lock.yaml pnpm-workspace.yaml
    )"
    MANIFEST_DIGEST="$(printf "%s" "$MANIFEST_HASH" | sha256sum | awk "{print \$1}")"
    STAMP_FILE="/ci/.ci-manifest.sha256"
    if [[ "$FORCE_INSTALL" == "1" || ! -f node_modules/.modules.yaml || "$(cat "$STAMP_FILE" 2>/dev/null || true)" != "$MANIFEST_DIGEST" ]]; then
      echo "==> [remote-verify] Installing workspace dependencies (cached pnpm store) ..."
      CI=true pnpm install --frozen-lockfile
      printf "%s\n" "$MANIFEST_DIGEST" > "$STAMP_FILE"
    fi
    if [[ "$PW_NEEDS_INSTALL" == "1" ]]; then
      echo "==> [remote-verify] Installing Playwright browsers into persistent cache ..."
      pnpm exec playwright install chromium webkit
    fi
    if [[ "$NEEDS_PG" == "1" ]]; then
      pnpm exec turbo run build --filter=@swhi/system-contracts --filter=@swhi/service-kit >/dev/null
      pnpm db:migrate >/dev/null
    fi
    INNER_CMD="$(printf "%s" "$INNER_CMD_B64" | base64 -d)"
    echo "==> [remote-verify] Executing: ${INNER_CMD}"
    eval "$INNER_CMD"
  '
REMOTE_EXEC_EOF

ELAPSED="$(( $(date +%s) - STARTED_AT ))"
log_step "Completed [${MODE}] on ${SSH_HOST} in ${ELAPSED}s."
