#!/usr/bin/env bash
set -euo pipefail

# Controlled remote deployment regression verification suite for SWHI System.
#
# Safety guarantees:
# - Operates EXCLUSIVELY against the remote SSH target configured in `.env.deploy.local`
#   (e.g., 10.20.148.209). NEVER invokes local Docker or OrbStack on the developer machine.
# - NEVER touches non-SWHI containers/images/volumes (yuxilocal08-*, ydjm-spotlight-local-*,
#   milvus, neo4j, etcd, redis, minio, livekit, etc.).
# - NEVER runs `docker image prune -a`, `docker system prune -a`, or modifies/removes any of
#   the 4 locked SWHI volumes (swhi-system_swhi_pgdata_local, swhi-system_swhi_files_data_local,
#   swhi-system_swhi_preview_socket, swhi_factory_data).
# - Snapshots non-SWHI container states and the 4 locked volumes before & after live runs.
#
# Usage:
#   bash scripts/deploy/verify-deploy-regressions.sh [options]
#
# Options:
#   --all                 Run all 3 regression checks (default when no test flag is passed)
#   --p0-1 | --rollback   Test 1: Static release smoke-failure (HTTP 503) auto-rollback
#   --p0-2 | --env-sync   Test 2: Incremental module config sync (platform-api & swhi-web)
#   --double-deploy       Test 3: 2x consecutive `pnpm deploy:local` immutable image tag check
#   --app <app>           Target web app for Test 1 (default: system)
#   --dry-run             Print exact planned checks without mutating the remote host
#   -h | --help           Show this usage message
#

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEPLOY_LIB_DIR="${ROOT_DIR}/scripts/deploy/lib"

# shellcheck source=scripts/deploy/lib/common.sh
source "${DEPLOY_LIB_DIR}/common.sh"
# shellcheck source=scripts/deploy/lib/web-release.sh
source "${DEPLOY_LIB_DIR}/web-release.sh"

RUN_P0_1=0
RUN_P0_2=0
RUN_DOUBLE_DEPLOY=0
ANY_EXPLICIT_TEST=0
DRY_RUN=0
TARGET_APP="system"

LOCKED_VOLUMES=(
  "swhi-system_swhi_pgdata_local"
  "swhi-system_swhi_files_data_local"
  "swhi-system_swhi_preview_socket"
  "swhi_factory_data"
)

print_usage() {
  sed -n '/^# Usage:/,/^#$/p' "$0" | sed 's/^# \{0,1\}//'
  sed -n '/^# Options:/,/^#$/p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --all)
      RUN_P0_1=1
      RUN_P0_2=1
      RUN_DOUBLE_DEPLOY=1
      ANY_EXPLICIT_TEST=1
      shift
      ;;
    --p0-1|--rollback)
      RUN_P0_1=1
      ANY_EXPLICIT_TEST=1
      shift
      ;;
    --p0-2|--env-sync)
      RUN_P0_2=1
      ANY_EXPLICIT_TEST=1
      shift
      ;;
    --double-deploy)
      RUN_DOUBLE_DEPLOY=1
      ANY_EXPLICIT_TEST=1
      shift
      ;;
    --app)
      if [[ $# -lt 2 ]]; then
        log_err "--app requires an app name (e.g., system, production-management, files, app-factory)."
        exit 1
      fi
      TARGET_APP="$2"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    *)
      log_err "Unknown argument: $1"
      print_usage >&2
      exit 1
      ;;
  esac
done

if [[ "$ANY_EXPLICIT_TEST" -eq 0 ]]; then
  RUN_P0_1=1
  RUN_P0_2=1
  RUN_DOUBLE_DEPLOY=1
fi

if ! TARGET_APP="$(normalize_web_app "$TARGET_APP")"; then
  log_err "Invalid --app '${TARGET_APP}' (supported: $(web_app_keys | paste -sd', ' -))"
  exit 1
fi

# Load remote target config (in --dry-run mode, allow running in a clean worktree without .env.deploy.local)
if [[ "$DRY_RUN" -eq 1 && ! -f "${ROOT_DIR}/.env.deploy.local" && -z "${SWHI_DEPLOY_HOST:-}" ]]; then
  SSH_HOST="<from .env.deploy.local: SWHI_DEPLOY_HOST>"
  REMOTE_DIR="<from .env.deploy.local: SWHI_REMOTE_DIR>"
  REMOTE_IP="<resolved SSH hostname>"
  SYSTEM_PORT="$(web_app_port "system" 2>/dev/null || echo 3080)"
  PRODUCTION_PORT="$(web_app_port "production-management" 2>/dev/null || echo 3082)"
  FILES_PORT="$(web_app_port "files" 2>/dev/null || echo 3083)"
  FACTORY_PORT="$(web_app_port "app-factory" 2>/dev/null || echo 3085)"
  ENV_FILE=".env.local-server"
else
  load_local_deploy_config
fi

NON_SWHI_BASELINE=""
REMOTE_STUB_PID=""
REMOTE_ENV_BACKUP=""

cleanup_remote_test_state() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    return 0
  fi
  if [[ -n "${REMOTE_STUB_PID:-}" ]]; then
    ssh "$SSH_HOST" "kill '${REMOTE_STUB_PID}' >/dev/null 2>&1 || true" >/dev/null 2>&1 || true
    REMOTE_STUB_PID=""
  fi
  if [[ -n "${REMOTE_ENV_BACKUP:-}" ]]; then
    ssh "$SSH_HOST" "if [[ -f '${REMOTE_ENV_BACKUP}' ]]; then cp -p '${REMOTE_ENV_BACKUP}' '${REMOTE_DIR}/${ENV_FILE}' && rm -f '${REMOTE_ENV_BACKUP}'; fi" >/dev/null 2>&1 || true
    REMOTE_ENV_BACKUP=""
  fi
}
trap cleanup_remote_test_state EXIT

snapshot_safety_baseline() {
  log_step "Capturing pre-flight safety baseline on ${SSH_HOST} (${REMOTE_IP}) ..."
  NON_SWHI_BASELINE="$(
    ssh "$SSH_HOST" bash -s -- "${LOCKED_VOLUMES[@]}" <<'REMOTE_BASELINE'
set -euo pipefail
for vol in "$@"; do
  if ! docker volume inspect "$vol" >/dev/null 2>&1; then
    echo "ERROR: Expected locked volume missing before test: ${vol}" >&2
    exit 1
  fi
done
docker ps -a --format '{{.Names}}\t{{.State}}' | grep -v '^swhi-system-' | sort || true
REMOTE_BASELINE
  )"
  log_info "All ${#LOCKED_VOLUMES[@]} locked SWHI volumes present; captured non-SWHI container state snapshot."
}

verify_safety_invariants() {
  log_step "Verifying post-run safety invariants (non-SWHI containers & 4 locked volumes) on ${SSH_HOST} ..."
  local after_non_swhi
  after_non_swhi="$(
    ssh "$SSH_HOST" bash -s -- "${LOCKED_VOLUMES[@]}" <<'REMOTE_AFTER'
set -euo pipefail
for vol in "$@"; do
  if ! docker volume inspect "$vol" >/dev/null 2>&1; then
    echo "ERROR: Locked volume missing after test: ${vol}" >&2
    exit 1
  fi
done
docker ps -a --format '{{.Names}}\t{{.State}}' | grep -v '^swhi-system-' | sort || true
REMOTE_AFTER
  )"

  if [[ "$after_non_swhi" != "$NON_SWHI_BASELINE" ]]; then
    log_err "Non-SWHI container state changed during regression run!"
    diff -u <(printf '%s\n' "$NON_SWHI_BASELINE") <(printf '%s\n' "$after_non_swhi") >&2 || true
    exit 1
  fi
  log_info "PASSED: All ${#LOCKED_VOLUMES[@]} locked volumes intact and non-SWHI containers untouched."
}

# ==============================================================================
# Test 1: P0-1 Static Release Smoke Failure (HTTP 503) -> Automatic Rollback
# ==============================================================================
run_test_p0_1() {
  local app="$TARGET_APP"
  local port
  port="$(web_app_port "$app")"

  log_step "[Test 1 / P0-1] Verifying static release smoke-failure (HTTP 503) auto-rollback for [${app}] (:${port}) ..."

  if [[ "$DRY_RUN" -eq 1 ]]; then
    log_info "[dry-run] Would snapshot ${SSH_HOST}:${REMOTE_DIR}/runtime/web/${app}/{current,.release-history,releases}."
    log_info "[dry-run] Would start an ephemeral 127.0.0.1 HTTP 503 stub on ${SSH_HOST} (never touching live swhi-web :${port})."
    log_info "[dry-run] Would invoke release_web_app '${app}' 0 with SWHI_WEB_RELEASE_SMOKE_URL=http://127.0.0.1:<stub_port>/."
    log_info "[dry-run] Would assert: non-zero exit, current restored to previous target, failed release dir removed, .release-history unchanged, live http://127.0.0.1:${port}/ returns HTTP 200."
    return 0
  fi

  local before_current before_history
  before_current="$(ssh "$SSH_HOST" "readlink '${REMOTE_DIR}/runtime/web/${app}/current' || true")"
  if [[ -z "$before_current" ]]; then
    log_err "[Test 1 / P0-1] Precondition failed: ${REMOTE_DIR}/runtime/web/${app}/current does not exist on ${SSH_HOST}."
    exit 1
  fi
  before_history="$(ssh "$SSH_HOST" "cat '${REMOTE_DIR}/runtime/web/${app}/.release-history' 2>/dev/null || true")"
  log_info "Pre-test current=${before_current}"

  # Start ephemeral 127.0.0.1-only HTTP 503 stub on remote host (auto-exits after 60s)
  local stub_info stub_port
  stub_info="$(
    ssh "$SSH_HOST" python3 - <<'PY'
import http.server, os, signal, socketserver, subprocess, sys, tempfile

code = """
import http.server, socketserver, sys, threading
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(503)
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(b"injected-503-smoke-failure\\n")
    def log_message(self, *args):
        pass
httpd = socketserver.TCPServer(("127.0.0.1", 0), H)
port = httpd.server_address[1]
with open(sys.argv[1], "w") as f:
    f.write(str(port))
threading.Timer(60.0, httpd.shutdown).start()
httpd.serve_forever()
"""
port_file = tempfile.mktemp(prefix="swhi-503-port.")
proc = subprocess.Popen(
    [sys.executable, "-c", code, port_file],
    stdin=subprocess.DEVNULL,
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
    start_new_session=True,
)
import time
for _ in range(50):
    if os.path.exists(port_file) and os.path.getsize(port_file) > 0:
        break
    time.sleep(0.05)
with open(port_file) as f:
    port = f.read().strip()
os.unlink(port_file)
print(f"{proc.pid} {port}")
PY
  )"
  REMOTE_STUB_PID="${stub_info%% *}"
  stub_port="${stub_info#* }"
  log_info "Started ephemeral remote HTTP 503 stub on 127.0.0.1:${stub_port} (pid=${REMOTE_STUB_PID})."

  local release_out="" release_rc=0
  set +e
  release_out="$(
    SWHI_WEB_RELEASE_SMOKE_URL="http://127.0.0.1:${stub_port}/" \
      release_web_app "$app" 0 2>&1
  )"
  release_rc=$?
  set -e

  # Stop remote 503 stub immediately
  ssh "$SSH_HOST" "kill '${REMOTE_STUB_PID}' >/dev/null 2>&1 || true" >/dev/null 2>&1 || true
  REMOTE_STUB_PID=""

  printf '%s\n' "$release_out" | sed 's/^/    | /'

  if [[ "$release_rc" -eq 0 ]]; then
    log_err "[Test 1 / P0-1] FAILED: release_web_app unexpectedly succeeded under injected HTTP 503!"
    exit 1
  fi

  local injected_id
  injected_id="$(printf '%s\n' "$release_out" | sed -n 's/.*release=\([0-9A-Za-z._-]*\).*/\1/p' | head -n 1)"
  if [[ -z "$injected_id" ]]; then
    log_err "[Test 1 / P0-1] FAILED: could not parse injected release_id from release output."
    exit 1
  fi

  local after_current after_history bad_dir_exists live_code
  after_current="$(ssh "$SSH_HOST" "readlink '${REMOTE_DIR}/runtime/web/${app}/current' || true")"
  after_history="$(ssh "$SSH_HOST" "cat '${REMOTE_DIR}/runtime/web/${app}/.release-history' 2>/dev/null || true")"
  bad_dir_exists="$(ssh "$SSH_HOST" "if [[ -d '${REMOTE_DIR}/runtime/web/${app}/releases/${injected_id}' ]]; then echo yes; else echo no; fi")"
  live_code="$(ssh "$SSH_HOST" "curl -sS -o /dev/null -w '%{http_code}' --max-time 5 'http://127.0.0.1:${port}/' || echo 000")"

  if [[ "$after_current" != "$before_current" ]]; then
    log_err "[Test 1 / P0-1] FAILED: current was not restored! before=${before_current}, after=${after_current}"
    exit 1
  fi
  if [[ "$bad_dir_exists" != "no" ]]; then
    log_err "[Test 1 / P0-1] FAILED: failed release directory releases/${injected_id} was not removed!"
    exit 1
  fi
  if [[ "$after_history" != "$before_history" ]] || grep -Fq "$injected_id" <<< "$after_history"; then
    log_err "[Test 1 / P0-1] FAILED: .release-history was polluted with failed release ${injected_id}!"
    exit 1
  fi
  if [[ "$live_code" != "200" ]]; then
    log_err "[Test 1 / P0-1] FAILED: live http://127.0.0.1:${port}/ returned HTTP ${live_code} after rollback!"
    exit 1
  fi

  log_info "PASSED [Test 1 / P0-1]: injected failure (${injected_id}) auto-rolled back to ${after_current}, bad dir deleted, .release-history clean, live :${port} HTTP 200."
}

# ==============================================================================
# Test 2: P0-2 Incremental Module Deploy Config Sync (platform-api & swhi-web)
# ==============================================================================
run_test_p0_2() {
  log_step "[Test 2 / P0-2] Verifying incremental files deploy config sync (no-op skip + .env delta sync without image rebuild) ..."

  if [[ "$DRY_RUN" -eq 1 ]]; then
    log_info "[dry-run] Sub-check 2A (no-op): snapshot platform-api & swhi-web container IDs/images -> run 'bash scripts/deploy-local.sh --files --skip-image-prune' -> assert container IDs & image IDs unchanged (zero-downtime skip)."
    log_info "[dry-run] Sub-check 2B (.env delta): backup ${REMOTE_DIR}/${ENV_FILE}, temporarily remove http://${REMOTE_IP}:${FILES_PORT} from ALLOWED_APP_ORIGINS & CSP_FRAME_SRC_ORIGINS_1 (simulating core-only state), apply to platform-api/swhi-web -> run 'bash scripts/deploy-local.sh --files --skip-image-prune' -> assert platform-api & swhi-web recreated WITHOUT rebuilding images and now carry http://${REMOTE_IP}:${FILES_PORT} in live container env + HTTP 200 on :${SYSTEM_PORT} & :${FILES_PORT}."
    return 0
  fi

  # Sub-check 2A: No-op incremental files deploy -> zero-downtime skip for platform-api & swhi-web
  local snap_before snap_after
  snap_before="$(ssh "$SSH_HOST" "docker inspect --format '{{.Id}} {{.Image}} {{.Config.Image}}' swhi-system-platform-api-1 swhi-system-swhi-web-1")"
  log_info "[2A] Running incremental 'scripts/deploy-local.sh --files --skip-image-prune' with unchanged .env ..."
  bash "${ROOT_DIR}/scripts/deploy-local.sh" --files --skip-image-prune
  snap_after="$(ssh "$SSH_HOST" "docker inspect --format '{{.Id}} {{.Image}} {{.Config.Image}}' swhi-system-platform-api-1 swhi-system-swhi-web-1")"

  if [[ "$snap_before" != "$snap_after" ]]; then
    log_err "[Test 2A / P0-2] FAILED: platform-api or swhi-web was unnecessarily recreated when .env did not change!"
    echo "Before: $snap_before" >&2
    echo "After : $snap_after" >&2
    exit 1
  fi
  log_info "PASSED [2A]: Unchanged .env triggered zero-downtime skip (platform-api & swhi-web container IDs and images unchanged)."

  # Sub-check 2B: Simulate core -> files .env delta (remove files origin from ALLOWED_APP_ORIGINS & CSP)
  REMOTE_ENV_BACKUP="${REMOTE_DIR}/${ENV_FILE}.regression-bak.$$"
  log_info "[2B] Backing up remote ${ENV_FILE} and simulating core-only origin state (removing :${FILES_PORT}) ..."
  local pre_ids
  pre_ids="$(
    ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$ENV_FILE" "$REMOTE_ENV_BACKUP" "$REMOTE_IP" "$FILES_PORT" <<'REMOTE_SIM_CORE'
set -euo pipefail
REMOTE_DIR="$1"
ENV_FILE="$2"
BACKUP="$3"
REMOTE_IP="$4"
FILES_PORT="$5"
FILES_ORIGIN="http://${REMOTE_IP}:${FILES_PORT}"
cd "$REMOTE_DIR"

cp -p "$ENV_FILE" "$BACKUP"

python3 - "$ENV_FILE" "$FILES_ORIGIN" <<'PY'
import sys
env_path, files_origin = sys.argv[1], sys.argv[2]
lines = open(env_path, "r", encoding="utf-8").read().splitlines()
out = []
for line in lines:
    if line.startswith("ALLOWED_APP_ORIGINS="):
        val = line.split("=", 1)[1]
        parts = [p for p in val.split(",") if p and p != files_origin]
        out.append("ALLOWED_APP_ORIGINS=" + ",".join(parts))
    elif line.startswith("CSP_FRAME_SRC_ORIGINS_"):
        k, v = line.split("=", 1)
        inner = v.strip().strip('"')
        parts = [p for p in inner.split() if p and p != files_origin]
        out.append(f'{k}="{" ".join(parts)}"')
    else:
        out.append(line)
with open(env_path, "w", encoding="utf-8") as fh:
    fh.write("\n".join(out) + "\n")
PY
chmod 600 "$ENV_FILE"

resolve_tag() {
  local svc="$1"
  local cfg
  cfg="$(docker inspect --format '{{.Config.Image}}' "swhi-system-${svc}-1")"
  if [[ "$cfg" == "swhi-system-${svc}:"* ]]; then
    printf '%s' "${cfg#swhi-system-${svc}:}"
  else
    printf 'latest'
  fi
}

P_TAG="$(resolve_tag platform-api)"
W_TAG="$(resolve_tag swhi-web)"
DC=(docker compose --env-file "$ENV_FILE" -f infra/compose.yml)
SWHI_IMAGE_TAG="$P_TAG" "${DC[@]}" up -d --no-deps platform-api </dev/null >/dev/null
SWHI_IMAGE_TAG="$W_TAG" "${DC[@]}" up -d --no-deps swhi-web </dev/null >/dev/null

P_CID="$(docker inspect --format '{{.Id}}' swhi-system-platform-api-1)"
P_IMG="$(docker inspect --format '{{.Image}}' swhi-system-platform-api-1)"
W_CID="$(docker inspect --format '{{.Id}}' swhi-system-swhi-web-1)"
W_IMG="$(docker inspect --format '{{.Image}}' swhi-system-swhi-web-1)"
printf '%s\t%s\t%s\t%s\n' "$P_CID" "$P_IMG" "$W_CID" "$W_IMG"
REMOTE_SIM_CORE
  )"

  local p_cid_pre p_img_pre w_cid_pre w_img_pre
  IFS=$'\t' read -r p_cid_pre p_img_pre w_cid_pre w_img_pre <<< "$pre_ids"

  log_info "[2B] Running real 'scripts/deploy-local.sh --files --skip-image-prune' to sync :${FILES_PORT} back into platform-api & swhi-web ..."
  bash "${ROOT_DIR}/scripts/deploy-local.sh" --files --skip-image-prune

  local post_check
  post_check="$(
    ssh "$SSH_HOST" bash -s -- "$REMOTE_IP" "$FILES_PORT" <<'REMOTE_POST_CHECK'
set -euo pipefail
FILES_ORIGIN="http://$1:$2"
P_CID="$(docker inspect --format '{{.Id}}' swhi-system-platform-api-1)"
P_IMG="$(docker inspect --format '{{.Image}}' swhi-system-platform-api-1)"
W_CID="$(docker inspect --format '{{.Id}}' swhi-system-swhi-web-1)"
W_IMG="$(docker inspect --format '{{.Image}}' swhi-system-swhi-web-1)"
P_HAS_ORIGIN="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' swhi-system-platform-api-1 | grep '^ALLOWED_APP_ORIGINS=' | grep -Fq "$FILES_ORIGIN" && echo yes || echo no)"
W_HAS_ORIGIN="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' swhi-system-swhi-web-1 | grep '^CSP_FRAME_SRC_ORIGINS_' | grep -Fq "$FILES_ORIGIN" && echo yes || echo no)"
printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$P_CID" "$P_IMG" "$W_CID" "$W_IMG" "$P_HAS_ORIGIN" "$W_HAS_ORIGIN"
REMOTE_POST_CHECK
  )"

  local p_cid_post p_img_post w_cid_post w_img_post p_has_origin w_has_origin
  IFS=$'\t' read -r p_cid_post p_img_post w_cid_post w_img_post p_has_origin w_has_origin <<< "$post_check"

  # Remove temp backup (env was already restored by deploy-local.sh --files)
  ssh "$SSH_HOST" "rm -f '${REMOTE_ENV_BACKUP}'" >/dev/null 2>&1 || true
  REMOTE_ENV_BACKUP=""

  if [[ "$p_cid_post" == "$p_cid_pre" || "$w_cid_post" == "$w_cid_pre" ]]; then
    log_err "[Test 2B / P0-2] FAILED: platform-api or swhi-web was NOT synced after .env changed!"
    exit 1
  fi
  if [[ "$p_img_post" != "$p_img_pre" || "$w_img_post" != "$w_img_pre" ]]; then
    log_err "[Test 2B / P0-2] FAILED: platform-api or swhi-web image ID changed (unexpected rebuild)!"
    exit 1
  fi
  if [[ "$p_has_origin" != "yes" || "$w_has_origin" != "yes" ]]; then
    log_err "[Test 2B / P0-2] FAILED: synced containers missing http://${REMOTE_IP}:${FILES_PORT} (platform=${p_has_origin}, web=${w_has_origin})!"
    exit 1
  fi

  log_info "PASSED [Test 2 / P0-2]: Incremental files deploy synced platform-api & swhi-web on .env change without rebuilding images, and skipped with zero downtime when unchanged."
}

# ==============================================================================
# Test 3: 2x Consecutive `pnpm deploy:local` -> 0 Twelve-Char Hex Image IDs
# ==============================================================================
run_test_double_deploy() {
  log_step "[Test 3 / Double Deploy] Running 2x consecutive 'pnpm deploy:local' (zero code changes) and checking all swhi-system-* images ..."

  if [[ "$DRY_RUN" -eq 1 ]]; then
    log_info "[dry-run] Would execute Run 1: (cd '${ROOT_DIR}' && pnpm deploy:local)"
    log_info "[dry-run] Would execute Run 2: (cd '${ROOT_DIR}' && pnpm deploy:local)"
    log_info "[dry-run] Would inspect 'docker ps' on ${SSH_HOST}: assert 0 twelve-char hex IDs and readable version tags across all running swhi-system-* containers."
    log_info "[dry-run] Would verify HTTP 200 health on :${SYSTEM_PORT}, :${PRODUCTION_PORT}, :${FILES_PORT} (and :${FACTORY_PORT} if factory-api is running)."
    return 0
  fi

  local out1 out2 tag1 tag2
  log_info "[Run 1/2] Executing pnpm deploy:local ..."
  out1="$(cd "$ROOT_DIR" && pnpm deploy:local)"
  tag1="$(printf '%s\n' "$out1" | sed -n 's/^ Image Tag[[:space:]]*:[[:space:]]*//p' | tail -n 1)"
  log_info "[Run 1/2] Completed with Image Tag: ${tag1:-<unknown>}"

  log_info "[Run 2/2] Executing pnpm deploy:local (zero code changes) ..."
  out2="$(cd "$ROOT_DIR" && pnpm deploy:local)"
  tag2="$(printf '%s\n' "$out2" | sed -n 's/^ Image Tag[[:space:]]*:[[:space:]]*//p' | tail -n 1)"
  log_info "[Run 2/2] Completed with Image Tag: ${tag2:-<unknown>}"

  ssh "$SSH_HOST" bash -s -- "$SYSTEM_PORT" "$PRODUCTION_PORT" "$FILES_PORT" "$FACTORY_PORT" <<'REMOTE_VERIFY_TAGS'
set -euo pipefail
SYSTEM_PORT="$1"
PRODUCTION_PORT="$2"
FILES_PORT="$3"
FACTORY_PORT="$4"

echo "    --- Running SWHI Containers ---"
docker ps --filter 'name=^/swhi-system-' --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}' | sed 's/^/    /'

bad_count=0
while IFS=$'\t' read -r cname cimg cstatus; do
  [[ -z "$cname" ]] && continue
  if [[ "$cimg" =~ ^[0-9a-f]{12}$ || "$cimg" == sha256:* ]]; then
    echo "ERROR: Container ${cname} has decoupled hex/digest IMAGE='${cimg}'!" >&2
    bad_count=$((bad_count + 1))
  elif [[ "$cimg" == swhi-system-* && "$cimg" != *:* ]]; then
    echo "ERROR: Container ${cname} has untagged floating IMAGE='${cimg}'!" >&2
    bad_count=$((bad_count + 1))
  fi
done < <(docker ps --filter 'name=^/swhi-system-' --format '{{.Names}}\t{{.Image}}\t{{.Status}}')

if [[ "$bad_count" -gt 0 ]]; then
  echo "ERROR: Found ${bad_count} SWHI container(s) without readable version-tagged image names." >&2
  exit 1
fi

check_200() {
  local label="$1" url="$2" code
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "$url" || echo 000)"
  echo "    Health ${label} (${url}) -> HTTP ${code}"
  if [[ "$code" != "200" ]]; then
    echo "ERROR: ${label} returned HTTP ${code}" >&2
    exit 1
  fi
}

check_200 "System" "http://127.0.0.1:${SYSTEM_PORT}/health/ready"
check_200 "Production" "http://127.0.0.1:${PRODUCTION_PORT}/health/ready"
check_200 "Files" "http://127.0.0.1:${FILES_PORT}/health/ready"
if docker ps --format '{{.Names}}' | grep -qx 'swhi-system-factory-api-1'; then
  check_200 "Factory" "http://127.0.0.1:${FACTORY_PORT}/health/ready"
fi
REMOTE_VERIFY_TAGS

  log_info "PASSED [Test 3 / Double Deploy]: 0 twelve-char hex IDs across all running swhi-system-* containers (tag1=${tag1}, tag2=${tag2})."
}

# ==============================================================================
# Main Execution
# ==============================================================================
echo "=========================================================="
echo " SWHI Remote Deploy Regression Verification"
echo " Target Host : ${SSH_HOST} (${REMOTE_IP})"
echo " Remote Dir  : ${REMOTE_DIR}"
echo " Mode        : dry_run=${DRY_RUN}, p0_1=${RUN_P0_1}, p0_2=${RUN_P0_2}, double_deploy=${RUN_DOUBLE_DEPLOY}"
echo "=========================================================="

if [[ "$DRY_RUN" -eq 0 ]]; then
  snapshot_safety_baseline
fi

if [[ "$RUN_P0_1" -eq 1 ]]; then
  run_test_p0_1
fi
if [[ "$RUN_P0_2" -eq 1 ]]; then
  run_test_p0_2
fi
if [[ "$RUN_DOUBLE_DEPLOY" -eq 1 ]]; then
  run_test_double_deploy
fi

if [[ "$DRY_RUN" -eq 0 ]]; then
  verify_safety_invariants
fi

echo "=========================================================="
echo " ALL SELECTED REGRESSION CHECKS PASSED (dry_run=${DRY_RUN})"
echo "=========================================================="
