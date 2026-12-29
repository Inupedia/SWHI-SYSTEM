#!/usr/bin/env bash
# Module-aware live health verification after deployment.
# Covers swhi-web local probe (/__web_health), System (3080), Production Management
# (3082 — previously missing), Files (3083), App Factory (3085 + internal BFF/Runner/Gateway),
# and optional SDK demo (3081).

verify_deployment() {
  local check_core="${1:-1}"
  local check_production="${2:-0}"
  local check_files="${3:-0}"
  local check_factory="${4:-0}"
  local check_sdk="${5:-0}"
  local check_message="${6:-0}"
  local check_ai="${7:-0}"
  if [[ "$check_factory" == "1" ]]; then check_ai=1; fi

  log_step "Verifying live health endpoints (core=${check_core}, pm=${check_production}, files=${check_files}, message=${check_message}, ai=${check_ai}, factory=${check_factory}, sdk=${check_sdk}) ..."

  run_ssh "$SSH_HOST" bash -s -- \
    "$REMOTE_DIR" \
    "$ENV_FILE" \
    "$SYSTEM_PORT" \
    "$PRODUCTION_PORT" \
    "$FILES_PORT" \
    "$FACTORY_PORT" \
    "$SDK_PORT" \
    "$FACTORY_API_PORT" \
    "$FACTORY_RUNNER_PORT" \
    "$FACTORY_OFFICIAL_PORT_BASE" \
    "$check_core" \
    "$check_production" \
    "$check_files" \
    "$check_factory" \
    "$check_sdk" \
    "$check_message" \
    "$MESSAGE_PORT" \
    "$check_ai" \
    "$AI_PORT" <<'REMOTE_HEALTH'
set -euo pipefail
REMOTE_DIR="$1"
ENV_FILE="$2"
SYSTEM_PORT="$3"
PRODUCTION_PORT="$4"
FILES_PORT="$5"
FACTORY_PORT="$6"
SDK_PORT="$7"
FACTORY_API_PORT="$8"
FACTORY_RUNNER_PORT="$9"
FACTORY_GATEWAY_PORT="${10}"
CHECK_CORE="${11}"
CHECK_PRODUCTION="${12}"
CHECK_FILES="${13}"
CHECK_FACTORY="${14}"
CHECK_SDK="${15}"
CHECK_MESSAGE="${16:-0}"
MESSAGE_PORT="${17:-3087}"
CHECK_AI="${18:-0}"
AI_PORT="${19:-3088}"
cd "$REMOTE_DIR"

wait_http_ready() {
  local label="$1" url="$2" max_tries="${3:-30}"
  local i body
  for i in $(seq 1 "$max_tries"); do
    if body="$(curl -fsS --max-time 3 "$url" 2>/dev/null)"; then
      echo "    ${label} PASSED: ${url} -> ${body:-ok}"
      return 0
    fi
    sleep 1
  done
  echo "ERROR: ${label} failed to become healthy at ${url} within ${max_tries}s." >&2
  return 1
}

check_html_200() {
  local label="$1" url="$2"
  local code
  code="$(curl -sS -o /tmp/swhi-verify-html.$$ -w '%{http_code}' --max-time 5 "$url" || echo "000")"
  if [[ "$code" != "200" ]] || ! grep -qi '<script' "/tmp/swhi-verify-html.$$"; then
    rm -f "/tmp/swhi-verify-html.$$"
    echo "ERROR: ${label} HTML check FAILED at ${url} (HTTP ${code})." >&2
    return 1
  fi
  rm -f "/tmp/swhi-verify-html.$$"
  echo "    ${label} HTML PASSED: ${url} -> HTTP 200"
}

if [[ "$CHECK_CORE" == "1" ]]; then
  wait_http_ready "swhi-web local health" "http://127.0.0.1:${SYSTEM_PORT}/__web_health" 20
  wait_http_ready "System API health" "http://127.0.0.1:${SYSTEM_PORT}/health/ready" 30
  check_html_200 "System UI" "http://127.0.0.1:${SYSTEM_PORT}/"
fi

if [[ "$CHECK_PRODUCTION" == "1" ]]; then
  wait_http_ready "Production Management API health" "http://127.0.0.1:${PRODUCTION_PORT}/health/ready" 30
  check_html_200 "Production Management UI" "http://127.0.0.1:${PRODUCTION_PORT}/"
fi

if [[ "$CHECK_FILES" == "1" ]]; then
  wait_http_ready "Files API health" "http://127.0.0.1:${FILES_PORT}/health/ready" 30
  check_html_200 "Files UI" "http://127.0.0.1:${FILES_PORT}/"
fi

if [[ "$CHECK_MESSAGE" == "1" ]]; then
  wait_http_ready "Message API health" "http://127.0.0.1:${MESSAGE_PORT}/health/ready" 30
  check_html_200 "Message UI" "http://127.0.0.1:${MESSAGE_PORT}/"
fi

if [[ "$CHECK_AI" == "1" ]]; then
  wait_http_ready "AI Center API health" "http://127.0.0.1:${AI_PORT}/health/ready" 30
  check_html_200 "AI Center UI" "http://127.0.0.1:${AI_PORT}/"
  AI_DC=(docker compose --env-file "$ENV_FILE" -f infra/compose.yml -f infra/compose.ai.yml)
  agent_runner_ok=0
  for _try in $(seq 1 20); do
    if ar_body="$("${AI_DC[@]}" exec -T agent-runner node -e "fetch('http://127.0.0.1:'+(process.env.AGENT_RUNNER_PORT||'3011')+'/health/ready').then(async r=>{const t=await r.text();if(!r.ok)process.exit(1);process.stdout.write(t)}).catch(()=>process.exit(1))" 2>/dev/null)"; then
      echo "    Agent Runner health PASSED: ${ar_body}"
      agent_runner_ok=1
      break
    fi
    sleep 1
  done
  if [[ "$agent_runner_ok" -ne 1 ]]; then
    echo "ERROR: Restricted agent-runner failed to become healthy within 20s." >&2
    "${AI_DC[@]}" ps >&2 || true
    exit 1
  fi
fi

if [[ "$CHECK_SDK" == "1" ]]; then
  check_html_200 "SDK Test App" "http://127.0.0.1:${SDK_PORT}/"
fi

if [[ "$CHECK_FACTORY" == "1" ]]; then
  DC=(docker compose --env-file "$ENV_FILE" -f infra/compose.yml -f infra/compose.ai.yml -f infra/compose.factory.yml)
  factory_ok=0
  for i in $(seq 1 60); do
    if ! curl -fsS --max-time 3 "http://127.0.0.1:${FACTORY_PORT}/health/ready" >/dev/null 2>&1; then
      sleep 2
      continue
    fi
    if ! "${DC[@]}" exec -T factory-gateway node -e "const t=(u)=>fetch(u).then(r=>r.ok).catch(()=>false);Promise.all([t('http://127.0.0.1:${FACTORY_GATEWAY_PORT}/health/live'),t('http://127.0.0.1:3399/health/live')]).then(([a,b])=>process.exit(a||b?0:1))" >/dev/null 2>&1; then
      sleep 2
      continue
    fi
    if ! factory_api_body="$("${DC[@]}" exec -T factory-api node -e "fetch('http://127.0.0.1:${FACTORY_API_PORT}/health/ready').then(async r=>{const t=await r.text();if(!r.ok)process.exit(1);process.stdout.write(t)}).catch(()=>process.exit(1))" 2>/dev/null)"; then
      sleep 2
      continue
    fi
    if ! factory_runner_body="$("${DC[@]}" exec -T factory-runner node -e "fetch('http://127.0.0.1:${FACTORY_RUNNER_PORT}/health/ready').then(async r=>{const t=await r.text();if(!r.ok)process.exit(1);process.stdout.write(t)}).catch(()=>process.exit(1))" 2>/dev/null)"; then
      sleep 2
      continue
    fi
    factory_ok=1
    echo "    Factory BFF health PASSED: ${factory_api_body}"
    echo "    Factory Runner health PASSED: ${factory_runner_body}"
    echo "    Factory Gateway health PASSED (control listener :3399; artifact ports bind on demand)"
    check_html_200 "Factory UI" "http://127.0.0.1:${FACTORY_PORT}/"
    break
  done
  if [[ "$factory_ok" -ne 1 ]]; then
    echo "ERROR: App Factory stack failed to become healthy within 120s." >&2
    "${DC[@]}" ps >&2 || true
    exit 1
  fi
fi
REMOTE_HEALTH
}
