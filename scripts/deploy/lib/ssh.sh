#!/usr/bin/env bash
# SSH ControlMaster connection multiplexing, rsync transport, and source sync helpers.
# Reduces 20+ independent SSH handshakes during multi-module deploys to 1 reused TCP/SSH session.
# Automatically degrades to standard ssh/rsync when disabled (SWHI_SSH_MULTIPLEX=0),
# when non-interactive auth is unavailable, or inside stubbed test environments.

if [[ "${_SWHI_DEPLOY_SSH_LOADED:-0}" == "1" ]]; then
  return 0 2>/dev/null || exit 0
fi
_SWHI_DEPLOY_SSH_LOADED=1

SWHI_SSH_MULTIPLEX="${SWHI_SSH_MULTIPLEX:-1}"
SWHI_SSH_CONTROL_DIR=""
SWHI_SSH_CONTROL_PATH=""
SWHI_SSH_MUX_READY=0
SOURCE_SYNCED=0

init_ssh_multiplex() {
  if [[ "${SWHI_SSH_MULTIPLEX:-1}" == "0" ]]; then
    return 0
  fi
  if [[ "$SWHI_SSH_MUX_READY" -eq 1 && -n "$SWHI_SSH_CONTROL_PATH" && -S "$SWHI_SSH_CONTROL_PATH" ]]; then
    return 0
  fi
  if [[ -z "${SSH_HOST:-}" ]]; then
    return 0
  fi
  if ! command -v ssh >/dev/null 2>&1; then
    return 0
  fi

  # Keep control socket path short (< 40 bytes) to stay well below macOS 104-byte sun_path limit.
  if [[ -z "$SWHI_SSH_CONTROL_DIR" || ! -d "$SWHI_SSH_CONTROL_DIR" ]]; then
    SWHI_SSH_CONTROL_DIR="$(mktemp -d /tmp/swhi-ssh.XXXXXX)"
    chmod 700 "$SWHI_SSH_CONTROL_DIR" 2>/dev/null || true
  fi
  SWHI_SSH_CONTROL_PATH="${SWHI_SSH_CONTROL_DIR}/mux"

  if ssh \
    -MNf \
    -o ControlMaster=yes \
    -o ControlPath="$SWHI_SSH_CONTROL_PATH" \
    -o ControlPersist=300 \
    -o ServerAliveInterval=30 \
    -o BatchMode=yes \
    "$SSH_HOST" >/dev/null 2>&1; then
    SWHI_SSH_MUX_READY=1
  else
    SWHI_SSH_MUX_READY=0
  fi
}

close_ssh_multiplex() {
  if [[ "$SWHI_SSH_MUX_READY" -eq 1 && -n "${SWHI_SSH_CONTROL_PATH:-}" && -n "${SSH_HOST:-}" ]]; then
    ssh -O exit -o ControlPath="$SWHI_SSH_CONTROL_PATH" "$SSH_HOST" >/dev/null 2>&1 || true
  fi
  SWHI_SSH_MUX_READY=0
  if [[ -n "${SWHI_SSH_CONTROL_DIR:-}" && -d "$SWHI_SSH_CONTROL_DIR" ]]; then
    rm -rf "$SWHI_SSH_CONTROL_DIR" 2>/dev/null || true
  fi
  SWHI_SSH_CONTROL_DIR=""
  SWHI_SSH_CONTROL_PATH=""
}

run_ssh() {
  if [[ "$SWHI_SSH_MUX_READY" -eq 1 && -n "${SWHI_SSH_CONTROL_PATH:-}" && -S "$SWHI_SSH_CONTROL_PATH" ]]; then
    ssh -o ControlMaster=auto -o ControlPath="$SWHI_SSH_CONTROL_PATH" "$@"
  else
    ssh "$@"
  fi
}

run_rsync() {
  if [[ "$SWHI_SSH_MUX_READY" -eq 1 && -n "${SWHI_SSH_CONTROL_PATH:-}" && -S "$SWHI_SSH_CONTROL_PATH" ]]; then
    rsync -e "ssh -o ControlMaster=auto -o ControlPath=${SWHI_SSH_CONTROL_PATH}" "$@"
  else
    rsync "$@"
  fi
}

sync_source_to_remote() {
  if [[ "$SOURCE_SYNCED" -eq 1 ]]; then
    return 0
  fi
  log_step "Syncing source changes to ${SSH_HOST}:${REMOTE_DIR} ..."
  run_ssh -n "$SSH_HOST" "mkdir -p '$REMOTE_DIR'"
  run_rsync -az --delete \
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
