#!/usr/bin/env bash
# App Factory V1 post-deploy smoke check.
#
# Probes only host-published endpoints by default:
#   * Factory UI    /health/ready  (via swhi-web :3085 -> proxied to the BFF)
#   * factory-gateway /health/live (first official port)
#   * System        /health/ready
# The BFF (:3004) and Runner (:3010) are intentionally unpublished; run this
# script on the deployment host with --api-url/--runner-url pointing at
# `docker compose exec` or an SSH tunnel if you need those probes.
#
# Usage:
#   infra/app-factory/healthcheck.sh
#   FACTORY_PUBLIC_ORIGIN=http://192.0.2.10:3085 infra/app-factory/healthcheck.sh
#   infra/app-factory/healthcheck.sh --api-url http://127.0.0.1:3004 --runner-url http://127.0.0.1:3010
set -euo pipefail

FACTORY_ORIGIN="${FACTORY_PUBLIC_ORIGIN:-http://127.0.0.1:3085}"
SYSTEM_ORIGIN="${SYSTEM_PUBLIC_ORIGIN:-http://127.0.0.1:3080}"
GATEWAY_PORT="${FACTORY_OFFICIAL_PORT_BASE:-3110}"
GATEWAY_HEALTH_URL="${GATEWAY_HEALTH_URL:-http://127.0.0.1:${GATEWAY_PORT}/health/live}"
API_URL="${FACTORY_API_URL:-}"
RUNNER_URL="${FACTORY_RUNNER_URL:-}"
COMPOSE_CORE_FILE="${COMPOSE_CORE_FILE:-infra/compose.yml}"
COMPOSE_FACTORY_FILE="${COMPOSE_FACTORY_FILE:-infra/compose.factory.yml}"
ENV_FILE="${ENV_FILE:-.env.local-server}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --factory-origin) FACTORY_ORIGIN="$2"; shift 2 ;;
    --system-origin) SYSTEM_ORIGIN="$2"; shift 2 ;;
    --gateway-port) GATEWAY_PORT="$2"; GATEWAY_HEALTH_URL="http://127.0.0.1:${GATEWAY_PORT}/health/live"; shift 2 ;;
    --gateway-url) GATEWAY_HEALTH_URL="$2"; shift 2 ;;
    --api-url) API_URL="$2"; shift 2 ;;
    --runner-url) RUNNER_URL="$2"; shift 2 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

FAILED=0
probe() {
  local label="$1" url="$2"
  local body
  if body="$(curl -fsS --max-time 5 "$url" 2>/dev/null)"; then
    echo "PASS  ${label}: ${url} -> ${body:-ok}"
  else
    echo "FAIL  ${label}: ${url}" >&2
    FAILED=1
  fi
}

probe "System" "${SYSTEM_ORIGIN}/health/ready"
probe "Factory UI/BFF" "${FACTORY_ORIGIN}/health/ready"
# Artifact ports bind lazily from the registry; a fresh install has no listener
# on 3110 yet. Fall back to the always-bound control listener via compose.
if curl -fsS --max-time 5 "$GATEWAY_HEALTH_URL" >/dev/null 2>&1; then
  echo "PASS  Factory gateway: ${GATEWAY_HEALTH_URL}"
elif [[ -f "$COMPOSE_CORE_FILE" && -f "$COMPOSE_FACTORY_FILE" && -f "$ENV_FILE" ]] && \
     docker compose --env-file "$ENV_FILE" -f "$COMPOSE_CORE_FILE" -f "$COMPOSE_FACTORY_FILE" exec -T factory-gateway \
       node -e "fetch('http://127.0.0.1:3399/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
  echo "PASS  Factory gateway: control listener :3399 (artifact ports bind on demand)"
else
  echo "FAIL  Factory gateway: ${GATEWAY_HEALTH_URL} (and control listener :3399 unreachable)" >&2
  FAILED=1
fi
if [[ -n "$API_URL" ]]; then
  probe "Factory BFF direct" "${API_URL}/health/ready"
fi
if [[ -n "$RUNNER_URL" ]]; then
  probe "Factory Runner" "${RUNNER_URL}/health/ready"
fi

if [[ "$FAILED" -ne 0 ]]; then
  echo "App Factory health check FAILED." >&2
  exit 1
fi
echo "App Factory health check PASSED."
