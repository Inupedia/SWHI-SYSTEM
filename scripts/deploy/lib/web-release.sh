#!/usr/bin/env bash
# Pure static frontend release & atomic rollback for swhi-web.
# - Default: local pure Node `pnpm exec turbo run build --filter=<pkg>` + delta rsync (ZERO local Docker)
# - Fallback: `--remote-build` builds on the target host
# - Pre-switch artifact validation gate (fail closed, preserves old current)
# - Hard-linked shared-assets/ pool (retains latest 5 releases) so open tabs never 404 on old chunks
# - Atomic POSIX symlink switch (`ln -sfn` + `mv -Tf`), zero docker build, zero container restart

WEB_RELEASE_KEEP=5

compute_local_dist_fingerprint() {
  local dist_abs="$1"
  if command -v node >/dev/null 2>&1 && [[ -f "${DEPLOY_LIB_DIR}/fingerprint.mjs" ]]; then
    node "${DEPLOY_LIB_DIR}/fingerprint.mjs" dist "$dist_abs"
  fi
}

upload_web_dist_to_remote() {
  local app="$1"
  local dist_abs="$2"
  local release_id="$3"
  local has_current="${4:-0}"
  local remote_release_dir="${REMOTE_DIR}/runtime/web/${app}/releases/${release_id}"
  local rsync_args=(-az --delete)

  if [[ "$has_current" == "1" ]]; then
    rsync_args+=(-c "--copy-dest=${REMOTE_DIR}/runtime/web/${app}/current")
  fi
  run_rsync "${rsync_args[@]}" "${dist_abs}/" "${SSH_HOST}:${remote_release_dir}/"
}

build_and_upload_web_local() {
  local app="$1"
  local release_id="$2"
  local pkg dist_rel dist_abs has_current
  pkg="$(web_app_pkg "$app")"
  dist_rel="$(web_app_dist_rel "$app")"
  dist_abs="${ROOT_DIR}/${dist_rel}"

  log_info "Building ${pkg} locally via Turborepo (pure Node, no local Docker) ..."
  (
    cd "$ROOT_DIR"
    pnpm exec turbo run build --filter="${pkg}"
  )

  if [[ ! -d "$dist_abs" ]]; then
    log_err "Expected build output directory missing: ${dist_abs}"
    return 1
  fi

  LAST_WEB_DIST_FP="$(compute_local_dist_fingerprint "$dist_abs" || true)"

  local remote_release_dir="${REMOTE_DIR}/runtime/web/${app}/releases/${release_id}"
  log_info "Uploading static bundle (${dist_rel}) -> ${SSH_HOST}:${remote_release_dir} ..."
  has_current="$(run_ssh -n "$SSH_HOST" "mkdir -p '${remote_release_dir}' '${REMOTE_DIR}/runtime/web/${app}/shared-assets' && if [[ -d '${REMOTE_DIR}/runtime/web/${app}/current' ]]; then echo 1; else echo 0; fi")"
  upload_web_dist_to_remote "$app" "$dist_abs" "$release_id" "$has_current"
}

build_web_remote() {
  local app="$1"
  local release_id="$2"
  local pkg dist_rel
  pkg="$(web_app_pkg "$app")"
  dist_rel="$(web_app_dist_rel "$app")"

  sync_source_to_remote

  log_info "Building ${pkg} remotely on ${SSH_HOST} (--remote-build) ..."
  run_ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$app" "$pkg" "$dist_rel" "$release_id" <<'REMOTE_BUILD_EOF'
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
  pnpm exec turbo run build --filter="${PKG}"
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
  LAST_WEB_DIST_FP=""
}

emit_remote_web_activate_fn() {
  cat <<'REMOTE_ACTIVATE_FN'
activate_single_web_release() {
  local REMOTE_DIR="$1"
  local APP="$2"
  local RELEASE_ID="$3"
  local PORT="$4"
  local KEEP_RELEASES="$5"
  local SKIP_HTTP_CHECK="$6"
  local SMOKE_URL_OVERRIDE="${7:-__DEFAULT__}"
  local DIST_FP="${8:-__NONE__}"
  [[ "$SMOKE_URL_OVERRIDE" == "__DEFAULT__" ]] && SMOKE_URL_OVERRIDE=""
  [[ "$DIST_FP" == "__NONE__" ]] && DIST_FP=""

  local APP_DIR="${REMOTE_DIR}/runtime/web/${APP}"
  local RELEASE_DIR="${APP_DIR}/releases/${RELEASE_ID}"
  local SHARED_DIR="${APP_DIR}/shared-assets"
  local HISTORY_FILE="${APP_DIR}/.release-history"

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
      [[ -s "${RELEASE_DIR}/favicon.svg" ]] || fail_validation "production-management bundle missing favicon.svg"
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

  rebuild_shared_assets_and_prune_orphans() {
    local kept_dir
    while IFS= read -r kept_dir; do
      [[ -z "$kept_dir" ]] && continue
      link_release_assets "${APP_DIR}/releases/${kept_dir}/assets"
    done < <(find "${APP_DIR}/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort)
    find "$SHARED_DIR" -type f -links 1 -delete
    find "$SHARED_DIR" -mindepth 1 -type d -empty -delete
  }

  smoke_check_http_html() {
    local url="$1"
    local body_file="/tmp/swhi-web-smoke.$$"
    local headers_file="/tmp/swhi-web-headers.$$"
    local code
    code="$(curl -sS -o "$body_file" -D "$headers_file" -w '%{http_code}' --max-time 5 "$url" || echo "000")"
    LAST_SMOKE_HTTP_CODE="$code"
    if [[ "$code" == "200" ]] && grep -qi '<script' "$body_file"; then
      rm -f "$body_file" "$headers_file"
      return 0
    fi
    rm -f "$body_file" "$headers_file"
    return 1
  }

  link_release_assets "${RELEASE_DIR}/assets"

  # 4. Record previous target BEFORE atomic POSIX symlink replacement (relative symlink!)
  local PREV_TARGET
  PREV_TARGET="$(readlink "${APP_DIR}/current" 2>/dev/null || true)"
  (
    cd "$APP_DIR"
    ln -sfn "releases/${RELEASE_ID}" ".current.tmp"
    mv -Tf ".current.tmp" "current"
  )
  echo "    Switched ${APP}/current -> releases/${RELEASE_ID} (atomic rename)"

  # 5. Immediate post-switch HTTP 200 + <script smoke check BEFORE touching .release-history or pruning
  if [[ "$SKIP_HTTP_CHECK" != "1" ]]; then
    local LIVE_URL="http://127.0.0.1:${PORT}/"
    local PRIMARY_SMOKE_URL="${SMOKE_URL_OVERRIDE:-$LIVE_URL}"
    LAST_SMOKE_HTTP_CODE="000"

    if ! smoke_check_http_html "$PRIMARY_SMOKE_URL"; then
      echo "ERROR: Post-switch smoke check FAILED for ${APP} (${RELEASE_ID}) at ${PRIMARY_SMOKE_URL} (HTTP ${LAST_SMOKE_HTTP_CODE})." >&2

      local PREV_DIR=""
      if [[ -n "$PREV_TARGET" ]]; then
        if [[ "$PREV_TARGET" == /* ]]; then
          PREV_DIR="$PREV_TARGET"
        else
          PREV_DIR="${APP_DIR}/${PREV_TARGET}"
        fi
      fi

      if [[ -n "$PREV_DIR" && -d "$PREV_DIR" ]]; then
        echo "    Auto-rolling back ${APP}/current -> ${PREV_TARGET} ..." >&2
        (
          cd "$APP_DIR"
          ln -sfn "$PREV_TARGET" ".current.tmp"
          mv -Tf ".current.tmp" "current"
        )

        rm -rf "$RELEASE_DIR"
        rebuild_shared_assets_and_prune_orphans

        if smoke_check_http_html "$LIVE_URL"; then
          echo "    Auto-rollback SUCCEEDED: ${APP}/current restored to ${PREV_TARGET} (${LIVE_URL} -> HTTP 200), failed release ${RELEASE_ID} removed, orphaned shared-assets cleaned, .release-history untouched." >&2
        else
          echo "ERROR: Auto-rollback restored ${APP}/current -> ${PREV_TARGET} and cleaned failed release ${RELEASE_ID}, but recovery smoke check at ${LIVE_URL} returned HTTP ${LAST_SMOKE_HTTP_CODE}!" >&2
        fi
        exit 1
      else
        echo "ERROR: Cold deploy failure for ${APP} (${RELEASE_ID}): no previous valid release exists (prev=${PREV_TARGET:-none}). Cleaning broken symlink and failed release ..." >&2
        rm -f "${APP_DIR}/current" "${APP_DIR}/.current.tmp"
        rm -rf "$RELEASE_DIR"
        rebuild_shared_assets_and_prune_orphans
        echo "    Cleaned broken ${APP}/current symlink, removed failed release ${RELEASE_ID}, cleaned orphaned shared-assets, .release-history untouched." >&2
        exit 1
      fi
    fi
    echo "    Smoke check PASSED: ${PRIMARY_SMOKE_URL} -> HTTP 200 (zero Docker build, zero container restart)"
  fi

  # 6. Persist verified dist fingerprint & release history ONLY after smoke check passed
  if [[ -n "$DIST_FP" ]]; then
    printf '%s\n' "$DIST_FP" > "${RELEASE_DIR}/.dist-fingerprint"
    chmod 0644 "${RELEASE_DIR}/.dist-fingerprint"
  fi
  touch "$HISTORY_FILE"
  local LAST_HIST
  LAST_HIST="$(tail -n 1 "$HISTORY_FILE" 2>/dev/null || true)"
  if [[ "$LAST_HIST" != "$RELEASE_ID" ]]; then
    printf '%s\n' "$RELEASE_ID" >> "$HISTORY_FILE"
  fi
  chmod 0644 "$HISTORY_FILE"

  # 7. Prune releases beyond KEEP_RELEASES ONLY after smoke check passed (never delete currently active release)
  local ACTIVE_TARGET ACTIVE_ID PRUNED=0 INDEX=0 dir_name
  ACTIVE_TARGET="$(readlink "${APP_DIR}/current" || true)"
  ACTIVE_ID="${ACTIVE_TARGET#releases/}"

  while IFS= read -r dir_name; do
    [[ -z "$dir_name" ]] && continue
    INDEX=$((INDEX + 1))
    if (( INDEX > KEEP_RELEASES )) && [[ "$dir_name" != "$ACTIVE_ID" ]]; then
      rm -rf "${APP_DIR}/releases/${dir_name}"
      PRUNED=$((PRUNED + 1))
    fi
  done < <(find "${APP_DIR}/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r)

  if (( PRUNED > 0 )); then
    rebuild_shared_assets_and_prune_orphans
    echo "    Pruned ${PRUNED} old release(s) and cleaned orphaned shared-assets entries (retained latest ${KEEP_RELEASES})."
  fi
}
REMOTE_ACTIVATE_FN
}

release_web_app() {
  local raw_app="$1"
  local skip_http_check="${2:-0}"
  local app port sha ts release_id supported_apps

  if ! app="$(normalize_web_app "$raw_app")"; then
    supported_apps="$(web_app_keys | paste -sd', ' -)"
    log_err "Unknown web app: ${raw_app} (supported: ${supported_apps})"
    return 1
  fi
  port="$(web_app_port "$app")"
  ts="$(date -u +%Y%m%d-%H%M%S)"
  sha="$(git -C "$ROOT_DIR" rev-parse --short=7 HEAD 2>/dev/null || echo 'nogit')"
  release_id="${ts}-${sha}"
  LAST_WEB_DIST_FP=""

  log_step "Releasing static frontend [${app}] (release=${release_id}, remote_build=${REMOTE_BUILD:-0}) ..."
  if [[ "${REMOTE_BUILD:-0}" -eq 1 ]]; then
    build_web_remote "$app" "$release_id"
  else
    build_and_upload_web_local "$app" "$release_id"
  fi

  local activate_fn
  activate_fn="$(emit_remote_web_activate_fn)"

  run_ssh "$SSH_HOST" bash -s -- \
    "$REMOTE_DIR" \
    "$app" \
    "$release_id" \
    "$port" \
    "$WEB_RELEASE_KEEP" \
    "$skip_http_check" \
    "${SWHI_WEB_RELEASE_SMOKE_URL:-__DEFAULT__}" \
    "${LAST_WEB_DIST_FP:-__NONE__}" <<EOF
set -euo pipefail
${activate_fn}
activate_single_web_release "\$1" "\$2" "\$3" "\$4" "\$5" "\$6" "\$7" "\$8"
EOF
}

rollback_web_app() {
  local raw_app="$1"
  local target_release="${2:-}"
  local app port supported_apps

  if [[ -z "$raw_app" ]]; then
    supported_apps="$(web_app_keys | paste -sd', ' -)"
    log_err "Usage: pnpm deploy:local:rollback -- <app> [release_id]"
    echo "Supported apps: ${supported_apps}" >&2
    return 1
  fi

  if ! app="$(normalize_web_app "$raw_app")"; then
    supported_apps="$(web_app_keys | paste -sd', ' -)"
    log_err "Unknown web app: ${raw_app} (supported: ${supported_apps})"
    return 1
  fi
  port="$(web_app_port "$app")"

  log_step "Rolling back static frontend [${app}]${target_release:+ to ${target_release}} ..."
  run_ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$app" "$port" "${target_release:-__AUTO__}" <<'REMOTE_ROLLBACK'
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

[[ -s "${TARGET_DIR}/index.html" ]] || { echo "ERROR: Target release ${TARGET_ID} missing index.html." >&2; exit 1; }
grep -qi '<script' "${TARGET_DIR}/index.html" || { echo "ERROR: Target release ${TARGET_ID} index.html invalid." >&2; exit 1; }
[[ -d "${TARGET_DIR}/assets" ]] || { echo "ERROR: Target release ${TARGET_ID} missing assets/." >&2; exit 1; }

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

(
  cd "$APP_DIR"
  ln -sfn "releases/${TARGET_ID}" ".current.tmp"
  mv -Tf ".current.tmp" "current"
)

touch "$HISTORY_FILE"
printf '%s\n' "$TARGET_ID" >> "$HISTORY_FILE"
chmod 0644 "$HISTORY_FILE"

echo "    Rolled back ${APP}: ${ACTIVE_ID:-none} -> ${TARGET_ID} (atomic rename)"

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
