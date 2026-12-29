#!/usr/bin/env bash
# Batch static frontend release powered by a single Turborepo invocation,
# dist content-fingerprint skipping, parallel delta rsync, and single-SSH activation.
# Bash 3.2 compatible on the local macOS workstation (no associative arrays).

release_web_apps() {
  local skip_http_check="$1"
  shift
  local raw_apps=("$@")

  if [[ "${#raw_apps[@]}" -eq 0 ]]; then
    return 0
  fi

  # Fallback to per-app release when remote build is requested or only 1 app is targeted.
  if [[ "${REMOTE_BUILD:-0}" -eq 1 || "${#raw_apps[@]}" -eq 1 ]]; then
    local raw_one
    for raw_one in "${raw_apps[@]}"; do
      release_web_app "$raw_one" "$skip_http_check"
    done
    return 0
  fi

  local apps=()
  local pkgs=()
  local dists=()
  local ports=()
  local turbo_filters=()
  local raw app existing dup supported_apps

  for raw in "${raw_apps[@]}"; do
    if ! app="$(normalize_web_app "$raw")"; then
      supported_apps="$(web_app_keys | paste -sd', ' -)"
      log_err "Unknown web app: ${raw} (supported: ${supported_apps})"
      return 1
    fi
    dup=0
    for existing in "${apps[@]+"${apps[@]}"}"; do
      if [[ "$existing" == "$app" ]]; then
        dup=1
        break
      fi
    done
    [[ "$dup" -eq 1 ]] && continue
    local pkg dist_rel port
    pkg="$(web_app_pkg "$app")"
    dist_rel="$(web_app_dist_rel "$app")"
    port="$(web_app_port "$app")"
    apps+=("$app")
    pkgs+=("$pkg")
    dists+=("${ROOT_DIR}/${dist_rel}")
    ports+=("$port")
    turbo_filters+=("--filter=${pkg}")
  done

  local ts sha release_id
  ts="$(date -u +%Y%m%d-%H%M%S)"
  sha="$(git -C "$ROOT_DIR" rev-parse --short=7 HEAD 2>/dev/null || echo 'nogit')"
  release_id="${ts}-${sha}"

  log_step "Building ${#apps[@]} static frontend(s) in parallel via Turborepo (${apps[*]}) ..."
  (
    cd "$ROOT_DIR"
    pnpm exec turbo run build "${turbo_filters[@]}"
  )

  # Compute local dist fingerprints and validate local outputs before touching remote.
  local local_fps=()
  local i
  for ((i = 0; i < ${#apps[@]}; i += 1)); do
    if [[ ! -d "${dists[$i]}" ]]; then
      log_err "Expected build output directory missing: ${dists[$i]}"
      return 1
    fi
    local fp
    fp="$(compute_local_dist_fingerprint "${dists[$i]}" || true)"
    local_fps+=("${fp:-__NONE__}")
  done

  # Single SSH round-trip to inspect remote current validity & stored .dist-fingerprint.
  local remote_status_lines
  remote_status_lines="$(
    run_ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "${apps[@]}" <<'REMOTE_WEB_INSPECT'
set -euo pipefail
REMOTE_DIR="$1"
shift
for app in "$@"; do
  cur="${REMOTE_DIR}/runtime/web/${app}/current"
  has_cur=0
  rfp="__NONE__"
  if [[ -d "$cur" && -s "${cur}/index.html" && -d "${cur}/assets" ]]; then
    has_cur=1
    if [[ -s "${cur}/.dist-fingerprint" ]]; then
      rfp="$(tr -d '[:space:]' < "${cur}/.dist-fingerprint")"
    fi
  fi
  printf '%s\t%s\t%s\n' "$app" "$has_cur" "${rfp:-__NONE__}"
done
REMOTE_WEB_INSPECT
  )"

  local has_currents=()
  local remote_fps=()
  local line r_app r_has r_fp
  for ((i = 0; i < ${#apps[@]}; i += 1)); do
    has_currents+=("0")
    remote_fps+=("__NONE__")
  done
  while IFS=$'\t' read -r r_app r_has r_fp; do
    [[ -z "$r_app" ]] && continue
    for ((i = 0; i < ${#apps[@]}; i += 1)); do
      if [[ "${apps[$i]}" == "$r_app" ]]; then
        has_currents[$i]="${r_has:-0}"
        remote_fps[$i]="${r_fp:-__NONE__}"
        break
      fi
    done
  done <<< "$remote_status_lines"

  local changed_indices=()
  local reused_count=0
  for ((i = 0; i < ${#apps[@]}; i += 1)); do
    if [[ "${SWHI_FORCE_REBUILD:-0}" != "1" \
       && -z "${SWHI_WEB_RELEASE_SMOKE_URL:-}" \
       && "${has_currents[$i]}" == "1" \
       && "${local_fps[$i]}" != "__NONE__" \
       && "${local_fps[$i]}" == "${remote_fps[$i]}" ]]; then
      log_info "[reuse] web/${apps[$i]} unchanged (fp=${local_fps[$i]}); skipping upload & symlink swap."
      reused_count=$((reused_count + 1))
    else
      changed_indices+=("$i")
    fi
  done

  if [[ "${#changed_indices[@]}" -eq 0 ]]; then
    log_info "All ${reused_count} static frontend(s) unchanged on ${SSH_HOST}; zero uploads needed."
    return 0
  fi

  # Single SSH call to prepare all changed release directories.
  local changed_apps=()
  local idx
  for idx in "${changed_indices[@]}"; do
    changed_apps+=("${apps[$idx]}")
  done

  log_step "Uploading ${#changed_apps[@]} changed frontend(s) in parallel (reused=${reused_count}, release=${release_id}) ..."
  run_ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$release_id" "${changed_apps[@]}" <<'REMOTE_PREPARE_DIRS'
set -euo pipefail
REMOTE_DIR="$1"
RELEASE_ID="$2"
shift 2
for app in "$@"; do
  mkdir -p "${REMOTE_DIR}/runtime/web/${app}/releases/${RELEASE_ID}" "${REMOTE_DIR}/runtime/web/${app}/shared-assets"
done
REMOTE_PREPARE_DIRS

  # Parallel delta rsync uploads over the multiplexed SSH control socket.
  local upload_pids=()
  local upload_logs=()
  local upload_apps=()
  local log_tmp
  for idx in "${changed_indices[@]}"; do
    log_tmp="$(mktemp "${TMPDIR:-/tmp}/swhi-web-upload.XXXXXX")"
    upload_logs+=("$log_tmp")
    upload_apps+=("${apps[$idx]}")
    (
      upload_web_dist_to_remote "${apps[$idx]}" "${dists[$idx]}" "$release_id" "${has_currents[$idx]}"
    ) >"$log_tmp" 2>&1 &
    upload_pids+=("$!")
  done

  local upload_failed=0
  for ((i = 0; i < ${#upload_pids[@]}; i += 1)); do
    if ! wait "${upload_pids[$i]}"; then
      log_err "Static upload FAILED for [${upload_apps[$i]}]:"
      cat "${upload_logs[$i]}" >&2 || true
      upload_failed=1
    fi
    rm -f "${upload_logs[$i]}"
  done
  if [[ "$upload_failed" -ne 0 ]]; then
    return 1
  fi

  # Single SSH call to validate, hard-link shared-assets, atomically swap, smoke-check, and prune.
  local activate_fn
  activate_fn="$(emit_remote_web_activate_fn)"
  local activate_specs=()
  for idx in "${changed_indices[@]}"; do
    activate_specs+=("${apps[$idx]}:${ports[$idx]}:${local_fps[$idx]}")
  done

  run_ssh "$SSH_HOST" bash -s -- \
    "$REMOTE_DIR" \
    "$release_id" \
    "$WEB_RELEASE_KEEP" \
    "$skip_http_check" \
    "${SWHI_WEB_RELEASE_SMOKE_URL:-__DEFAULT__}" \
    "${activate_specs[@]}" <<EOF
set -euo pipefail
REMOTE_DIR="\$1"
RELEASE_ID="\$2"
KEEP_RELEASES="\$3"
SKIP_HTTP_CHECK="\$4"
SMOKE_URL_OVERRIDE="\$5"
shift 5
${activate_fn}
for spec in "\$@"; do
  IFS=':' read -r app port dist_fp <<< "\$spec"
  activate_single_web_release "\$REMOTE_DIR" "\$app" "\$RELEASE_ID" "\$port" "\$KEEP_RELEASES" "\$SKIP_HTTP_CHECK" "\$SMOKE_URL_OVERRIDE" "\$dist_fp"
done
EOF
}
