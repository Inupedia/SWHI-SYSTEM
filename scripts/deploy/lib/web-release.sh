#!/usr/bin/env bash
# Pure static frontend release & atomic rollback for swhi-web.
# - Default: local pure Node `pnpm --filter <pkg>... build` + rsync to remote (ZERO local Docker)
# - Fallback: `--remote-build` builds on the target host
# - Pre-switch artifact validation gate (fail closed, preserves old current)
# - Hard-linked shared-assets/ pool (retains latest 5 releases) so open tabs never 404 on old chunks
# - Atomic POSIX symlink switch (`ln -sfn` + `mv -Tf`), zero docker build, zero container restart

WEB_RELEASE_KEEP=5

build_and_upload_web_local() {
  local app="$1"
  local release_id="$2"
  local pkg dist_rel dist_abs
  pkg="$(web_app_pkg "$app")"
  dist_rel="$(web_app_dist_rel "$app")"
  dist_abs="${ROOT_DIR}/${dist_rel}"

  log_info "Building ${pkg} locally (pure Node, no local Docker) ..."
  (
    cd "$ROOT_DIR"
    pnpm --filter "${pkg}..." build
  )

  if [[ ! -d "$dist_abs" ]]; then
    log_err "Expected build output directory missing: ${dist_abs}"
    return 1
  fi

  local remote_release_dir="${REMOTE_DIR}/runtime/web/${app}/releases/${release_id}"
  log_info "Uploading static bundle (${dist_rel}) -> ${SSH_HOST}:${remote_release_dir} ..."
  ssh "$SSH_HOST" "mkdir -p '${REMOTE_DIR}/runtime/web/${app}/releases/${release_id}' '${REMOTE_DIR}/runtime/web/${app}/shared-assets'"
  rsync -az --delete "${dist_abs}/" "${SSH_HOST}:${remote_release_dir}/"
}

build_web_remote() {
  local app="$1"
  local release_id="$2"
  local pkg dist_rel
  pkg="$(web_app_pkg "$app")"
  dist_rel="$(web_app_dist_rel "$app")"

  sync_source_to_remote

  log_info "Building ${pkg} remotely on ${SSH_HOST} (--remote-build) ..."
  ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$app" "$pkg" "$dist_rel" "$release_id" <<'REMOTE_BUILD_EOF'
set -euo pipefail
REMOTE_DIR="$1"
APP="$2"
PKG="$3"
DIST_REL="$4"
RELEASE_ID="$5"
cd "$REMOTE_DIR"

DEST="${REMOTE_DIR}/runtime/web/${APP}/releases/${RELEASE_ID}"
mkdir -p "$DEST" "${REMOTE_DIR}/runtime/web/${APP}/shared-assets"

if command -v pnpm >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  pnpm install --frozen-lockfile --filter "${PKG}..."
  pnpm --filter "${PKG}..." build
  if [[ ! -d "${REMOTE_DIR}/${DIST_REL}" ]]; then
    echo "ERROR: Remote build output missing: ${REMOTE_DIR}/${DIST_REL}" >&2
    exit 1
  fi
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete "${REMOTE_DIR}/${DIST_REL}/" "${DEST}/"
  else
    rm -rf "${DEST:?}/"*
    cp -a "${REMOTE_DIR}/${DIST_REL}/." "${DEST}/"
  fi
else
  # One-shot remote Node 22 builder container (runs ONLY on the remote Docker host).
  # Mounts source read-only and builds in container-local /build so root-owned
  # node_modules/dist never pollute ${REMOTE_DIR}; only dist is exported to ${DEST}
  # and chowned back to the host SSH user's uid:gid.
  HOST_UID="$(id -u)"
  HOST_GID="$(id -g)"
  docker run --rm \
    -v "${REMOTE_DIR}:/src:ro" \
    -v "${DEST}:/out" \
    -v swhi_web_builder_pnpm_store:/pnpm/store \
    -e PNPM_HOME=/pnpm \
    -e PATH="/pnpm:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
    -e TARGET_PKG="${PKG}" \
    -e TARGET_DIST_REL="${DIST_REL}" \
    -e HOST_UID="${HOST_UID}" \
    -e HOST_GID="${HOST_GID}" \
    node:22-bookworm-slim \
    sh -c 'set -eu
      mkdir -p /build
      tar -C /src --exclude="./runtime" --exclude="./.git" --exclude="./node_modules" -cf - . | tar -C /build -xf -
      cd /build
      corepack enable
      corepack prepare pnpm@10.33.2 --activate
      pnpm config set store-dir /pnpm/store
      pnpm install --frozen-lockfile --filter "${TARGET_PKG}..."
      pnpm --filter "${TARGET_PKG}..." build
      if [ ! -d "/build/${TARGET_DIST_REL}" ]; then
        echo "ERROR: Remote container build output missing: /build/${TARGET_DIST_REL}" >&2
        exit 1
      fi
      rm -rf /out/*
      cp -a "/build/${TARGET_DIST_REL}/." /out/
      chown -R "${HOST_UID}:${HOST_GID}" /out
    '
fi
REMOTE_BUILD_EOF
}

release_web_app() {
  local raw_app="$1"
  local skip_http_check="${2:-0}"
  local app port sha ts release_id

  if ! app="$(normalize_web_app "$raw_app")"; then
    log_err "Unknown web app: ${raw_app} (expected: system, production-management|pm, files, app-factory|factory)"
    return 1
  fi
  port="$(web_app_port "$app")"
  ts="$(date -u +%Y%m%d-%H%M%S)"
  sha="$(git -C "$ROOT_DIR" rev-parse --short=7 HEAD 2>/dev/null || echo 'nogit')"
  release_id="${ts}-${sha}"

  log_step "Releasing static frontend [${app}] (release=${release_id}, remote_build=${REMOTE_BUILD:-0}) ..."
  if [[ "${REMOTE_BUILD:-0}" -eq 1 ]]; then
    build_web_remote "$app" "$release_id"
  else
    build_and_upload_web_local "$app" "$release_id"
  fi

  # Validate staged release, normalize permissions, refresh shared-assets hard-link pool,
  # atomically swap `current`, prune old releases, and smoke-check HTTP 200.
  ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$app" "$release_id" "$port" "$WEB_RELEASE_KEEP" "$skip_http_check" <<'REMOTE_ACTIVATE'
set -euo pipefail
REMOTE_DIR="$1"
APP="$2"
RELEASE_ID="$3"
PORT="$4"
KEEP_RELEASES="$5"
SKIP_HTTP_CHECK="$6"

APP_DIR="${REMOTE_DIR}/runtime/web/${APP}"
RELEASE_DIR="${APP_DIR}/releases/${RELEASE_ID}"
SHARED_DIR="${APP_DIR}/shared-assets"
HISTORY_FILE="${APP_DIR}/.release-history"

fail_validation() {
  echo "ERROR: Pre-switch artifact validation FAILED for ${APP} (${RELEASE_ID}): $*" >&2
  echo "    Aborting switch; previous 'current' release remains intact." >&2
  rm -rf "$RELEASE_DIR"
  exit 1
}

# 1. Pre-switch artifact validation gate
[[ -d "$RELEASE_DIR" ]] || fail_validation "release directory missing"
[[ -s "${RELEASE_DIR}/index.html" ]] || fail_validation "index.html is missing or empty"
grep -qi '<script' "${RELEASE_DIR}/index.html" || fail_validation "index.html does not contain a <script> entrypoint"
[[ -d "${RELEASE_DIR}/assets" ]] || fail_validation "assets/ directory missing"
if ! find "${RELEASE_DIR}/assets" -type f -print -quit | grep -q .; then
  fail_validation "assets/ directory is empty"
fi

case "$APP" in
  files)
    [[ -s "${RELEASE_DIR}/cad-font/NotoSansSC-Regular.otf" ]] || fail_validation "files bundle missing cad-font/NotoSansSC-Regular.otf"
    if ! find "${RELEASE_DIR}" -type f -name '*.mjs' -print -quit | grep -q .; then
      fail_validation "files bundle missing required .mjs worker asset"
    fi
    if ! find "${RELEASE_DIR}" -type f -name '*.wasm' -print -quit | grep -q .; then
      fail_validation "files bundle missing required .wasm asset"
    fi
    ;;
  production-management)
    [[ -s "${RELEASE_DIR}/icons.svg" ]] || fail_validation "production-management bundle missing icons.svg"
    ;;
esac

# 2. Enforce readable permissions for nginx-unprivileged (UID 101)
chmod 0755 "${REMOTE_DIR}/runtime" "${REMOTE_DIR}/runtime/web" "$APP_DIR" "${APP_DIR}/releases" "$SHARED_DIR"
find "$RELEASE_DIR" -type d -exec chmod 0755 {} +
find "$RELEASE_DIR" -type f -exec chmod 0644 {} +

# 3. Hard-link release assets into shared-assets/ BEFORE switching current
link_release_assets() {
  local rel_assets_dir="$1"
  [[ -d "$rel_assets_dir" ]] || return 0
  (
    cd "$rel_assets_dir"
    find . -type d | while IFS= read -r sub; do
      [[ "$sub" == "." ]] && continue
      mkdir -p "${SHARED_DIR}/${sub#./}"
      chmod 0755 "${SHARED_DIR}/${sub#./}"
    done
    find . -type f | while IFS= read -r rel_file; do
      rel_file="${rel_file#./}"
      ln -f "${rel_assets_dir}/${rel_file}" "${SHARED_DIR}/${rel_file}"
    done
  )
}

link_release_assets "${RELEASE_DIR}/assets"

# 4. Atomic POSIX symlink replacement (relative symlink!)
(
  cd "$APP_DIR"
  ln -sfn "releases/${RELEASE_ID}" ".current.tmp"
  mv -Tf ".current.tmp" "current"
)
echo "    Switched ${APP}/current -> releases/${RELEASE_ID} (atomic rename)"

# 5. Record release history
touch "$HISTORY_FILE"
LAST_HIST="$(tail -n 1 "$HISTORY_FILE" 2>/dev/null || true)"
if [[ "$LAST_HIST" != "$RELEASE_ID" ]]; then
  printf '%s\n' "$RELEASE_ID" >> "$HISTORY_FILE"
fi
chmod 0644 "$HISTORY_FILE"

# 6. Prune releases beyond KEEP_RELEASES (never delete currently active release) and clean orphaned hard-links
ACTIVE_TARGET="$(readlink "${APP_DIR}/current" || true)"
ACTIVE_ID="${ACTIVE_TARGET#releases/}"

PRUNED=0
INDEX=0
while IFS= read -r dir_name; do
  [[ -z "$dir_name" ]] && continue
  INDEX=$((INDEX + 1))
  if (( INDEX > KEEP_RELEASES )) && [[ "$dir_name" != "$ACTIVE_ID" ]]; then
    rm -rf "${APP_DIR}/releases/${dir_name}"
    PRUNED=$((PRUNED + 1))
  fi
done < <(find "${APP_DIR}/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r)

if (( PRUNED > 0 )); then
  # Re-link all retained releases oldest->newest so newest copy owns each shared-assets hard-link (nlink >= 2),
  # then delete any orphaned files whose link count dropped to 1 (zero downtime).
  while IFS= read -r kept_dir; do
    [[ -z "$kept_dir" ]] && continue
    link_release_assets "${APP_DIR}/releases/${kept_dir}/assets"
  done < <(find "${APP_DIR}/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort)
  find "$SHARED_DIR" -type f -links 1 -delete
  find "$SHARED_DIR" -mindepth 1 -type d -empty -delete
  echo "    Pruned ${PRUNED} old release(s) and cleaned orphaned shared-assets entries (retained latest ${KEEP_RELEASES})."
fi

# 7. Post-switch HTTP 200 smoke verification (when swhi-web is already serving)
if [[ "$SKIP_HTTP_CHECK" != "1" ]]; then
  HTTP_CODE="$(curl -sS -o /tmp/swhi-web-smoke.$$ -D /tmp/swhi-web-headers.$$ -w '%{http_code}' --max-time 5 "http://127.0.0.1:${PORT}/" || echo "000")"
  if [[ "$HTTP_CODE" != "200" ]] || ! grep -qi '<script' "/tmp/swhi-web-smoke.$$"; then
    rm -f "/tmp/swhi-web-smoke.$$" "/tmp/swhi-web-headers.$$"
    echo "ERROR: Smoke check failed for ${APP} on http://127.0.0.1:${PORT}/ (HTTP ${HTTP_CODE})." >&2
    exit 1
  fi
  rm -f "/tmp/swhi-web-smoke.$$" "/tmp/swhi-web-headers.$$"
  echo "    Smoke check PASSED: http://127.0.0.1:${PORT}/ -> HTTP 200 (zero Docker build, zero container restart)"
fi
REMOTE_ACTIVATE
}

rollback_web_app() {
  local raw_app="$1"
  local target_release="${2:-}"
  local app port

  if [[ -z "$raw_app" ]]; then
    log_err "Usage: pnpm deploy:local:rollback -- <app> [release_id]"
    echo "Supported apps: system, production-management (pm), files, app-factory (factory)" >&2
    return 1
  fi

  if ! app="$(normalize_web_app "$raw_app")"; then
    log_err "Unknown web app: ${raw_app} (expected: system, production-management|pm, files, app-factory|factory)"
    return 1
  fi
  port="$(web_app_port "$app")"

  log_step "Rolling back static frontend [${app}]${target_release:+ to ${target_release}} ..."
  ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$app" "$port" "${target_release:-__AUTO__}" <<'REMOTE_ROLLBACK'
set -euo pipefail
REMOTE_DIR="$1"
APP="$2"
PORT="$3"
TARGET_ID="${4:-}"
if [[ "$TARGET_ID" == "__AUTO__" ]]; then
  TARGET_ID=""
fi

APP_DIR="${REMOTE_DIR}/runtime/web/${APP}"
RELEASES_DIR="${APP_DIR}/releases"
SHARED_DIR="${APP_DIR}/shared-assets"
HISTORY_FILE="${APP_DIR}/.release-history"

if [[ ! -d "$RELEASES_DIR" ]]; then
  echo "ERROR: No releases directory found for ${APP} at ${RELEASES_DIR}." >&2
  exit 1
fi

ACTIVE_TARGET="$(readlink "${APP_DIR}/current" 2>/dev/null || true)"
ACTIVE_ID="${ACTIVE_TARGET#releases/}"

if [[ -z "$TARGET_ID" ]]; then
  if [[ -f "$HISTORY_FILE" ]]; then
    while IFS= read -r candidate; do
      [[ -z "$candidate" || "$candidate" == "$ACTIVE_ID" ]] && continue
      if [[ -d "${RELEASES_DIR}/${candidate}" ]]; then
        TARGET_ID="$candidate"
        break
      fi
    done < <(tac "$HISTORY_FILE")
  fi
  if [[ -z "$TARGET_ID" ]]; then
    while IFS= read -r candidate; do
      [[ -z "$candidate" || "$candidate" == "$ACTIVE_ID" ]] && continue
      TARGET_ID="$candidate"
      break
    done < <(find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r)
  fi
fi

if [[ -z "$TARGET_ID" ]]; then
  echo "ERROR: No previous release available to roll back for ${APP} (current=${ACTIVE_ID:-none})." >&2
  echo "Available releases:" >&2
  find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d -printf '  - %f\n' | sort -r >&2 || true
  exit 1
fi

TARGET_DIR="${RELEASES_DIR}/${TARGET_ID}"
if [[ ! -d "$TARGET_DIR" ]]; then
  echo "ERROR: Requested release '${TARGET_ID}' does not exist under ${RELEASES_DIR}." >&2
  echo "Available releases:" >&2
  find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d -printf '  - %f\n' | sort -r >&2 || true
  exit 1
fi

# Validate target release before switching
[[ -s "${TARGET_DIR}/index.html" ]] || { echo "ERROR: Target release ${TARGET_ID} missing index.html." >&2; exit 1; }
grep -qi '<script' "${TARGET_DIR}/index.html" || { echo "ERROR: Target release ${TARGET_ID} index.html invalid." >&2; exit 1; }
[[ -d "${TARGET_DIR}/assets" ]] || { echo "ERROR: Target release ${TARGET_ID} missing assets/." >&2; exit 1; }

# Ensure target release assets are linked into shared-assets
mkdir -p "$SHARED_DIR"
chmod 0755 "$SHARED_DIR"
(
  cd "${TARGET_DIR}/assets"
  find . -type d | while IFS= read -r sub; do
    [[ "$sub" == "." ]] && continue
    mkdir -p "${SHARED_DIR}/${sub#./}"
    chmod 0755 "${SHARED_DIR}/${sub#./}"
  done
  find . -type f | while IFS= read -r rel_file; do
    rel_file="${rel_file#./}"
    ln -f "${TARGET_DIR}/assets/${rel_file}" "${SHARED_DIR}/${rel_file}"
  done
)

# Atomic symlink swap
(
  cd "$APP_DIR"
  ln -sfn "releases/${TARGET_ID}" ".current.tmp"
  mv -Tf ".current.tmp" "current"
)

touch "$HISTORY_FILE"
printf '%s\n' "$TARGET_ID" >> "$HISTORY_FILE"
chmod 0644 "$HISTORY_FILE"

echo "    Rolled back ${APP}: ${ACTIVE_ID:-none} -> ${TARGET_ID} (atomic rename)"

# Smoke verify HTTP 200
HTTP_CODE="$(curl -sS -o /tmp/swhi-rollback-smoke.$$ -w '%{http_code}' --max-time 5 "http://127.0.0.1:${PORT}/" || echo "000")"
if [[ "$HTTP_CODE" != "200" ]] || ! grep -qi '<script' "/tmp/swhi-rollback-smoke.$$"; then
  rm -f "/tmp/swhi-rollback-smoke.$$"
  echo "ERROR: Rollback smoke check failed for ${APP} on http://127.0.0.1:${PORT}/ (HTTP ${HTTP_CODE})." >&2
  exit 1
fi
rm -f "/tmp/swhi-rollback-smoke.$$"
echo "    Rollback smoke check PASSED: http://127.0.0.1:${PORT}/ -> HTTP 200"
REMOTE_ROLLBACK
}
