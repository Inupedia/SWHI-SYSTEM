#!/usr/bin/env bash
# Per-service input-fingerprint build planner and migration-skip helpers.
# Compatible with Bash 3.2+ (works on both macOS test harnesses and remote Linux hosts).

compute_service_fingerprints_compact() {
  if command -v node >/dev/null 2>&1 && [[ -f "${DEPLOY_LIB_DIR}/fingerprint.mjs" ]]; then
    node "${DEPLOY_LIB_DIR}/fingerprint.mjs" services --root "$ROOT_DIR" --format=compact
  fi
}

emit_remote_compose_plan_helpers() {
  cat <<'COMPOSE_PLAN_HELPERS'
SERVICES_TO_BUILD=()

DEPLOY_STATE_DIR="${REMOTE_DIR}/runtime/.deploy-state"
mkdir -p "${DEPLOY_STATE_DIR}/migrations" "${DEPLOY_STATE_DIR}/register"

svc_env_prefix() {
  local svc="$1"
  printf '%s' "$svc" | tr '[:lower:]-' '[:upper:]_'
}

_set_svc_var() {
  local kind="$1" svc="$2" val="$3"
  local key="_SWHI_${kind}_$(svc_env_prefix "$svc")"
  printf -v "$key" '%s' "$val"
}

_get_svc_var() {
  local kind="$1" svc="$2"
  local key="_SWHI_${kind}_$(svc_env_prefix "$svc")"
  printf '%s' "${!key:-}"
}

load_target_fingerprints() {
  local raw="$1"
  [[ -z "$raw" || "$raw" == "__NONE__" ]] && return 0
  if [[ "$raw" == *"="* && "$raw" != *$'\t'* ]]; then
    local item svc rest in_fp mig_fp
    local IFS=','
    for item in $raw; do
      [[ -z "$item" ]] && continue
      svc="${item%%=*}"
      rest="${item#*=}"
      in_fp="${rest%%:*}"
      mig_fp="${rest#*:}"
      [[ -z "$svc" ]] && continue
      _set_svc_var "IN_FP" "$svc" "${in_fp:-}"
      _set_svc_var "MIG_FP" "$svc" "${mig_fp:-none}"
    done
    return 0
  fi
  local svc in_fp mig_fp
  while IFS=$'\t' read -r svc in_fp mig_fp; do
    [[ -z "$svc" ]] && continue
    _set_svc_var "IN_FP" "$svc" "${in_fp:-}"
    _set_svc_var "MIG_FP" "$svc" "${mig_fp:-none}"
  done <<< "$raw"
}

# Resolve the currently running/local readable image tag for a service.
# Returns empty string when no local tagged image exists (or only a hex ID exists).
resolve_existing_service_image_tag() {
  local svc="$1"
  local ctr="swhi-system-${svc}-1"
  local repo="swhi-system-${svc}"
  local cfg_img="" tag=""

  cfg_img="$(docker inspect --format '{{.Config.Image}}' "$ctr" 2>/dev/null || true)"
  if [[ "$cfg_img" == "${repo}:"* ]]; then
    tag="${cfg_img#"${repo}:"}"
    if [[ -n "$tag" && "$tag" != "<none>" ]] && docker image inspect "${repo}:${tag}" >/dev/null 2>&1; then
      printf '%s' "$tag"
      return 0
    fi
  elif [[ "$cfg_img" == "$repo" ]]; then
    if docker image inspect "${repo}:latest" >/dev/null 2>&1; then
      printf 'latest'
      return 0
    fi
  fi

  tag="$(docker images --format '{{.CreatedAt}}\t{{.Tag}}' "$repo" 2>/dev/null \
    | awk -F'\t' '$2 != "" && $2 != "<none>" { print $0 }' \
    | LC_ALL=C sort -t $'\t' -k1,1r \
    | head -n 1 \
    | cut -f2 || true)"
  if [[ -n "$tag" ]]; then
    printf '%s' "$tag"
    return 0
  fi
  return 0
}

pin_existing_tag_if_unplanned() {
  local svc="$1"
  local prefix tag cur
  cur="$(_get_svc_var "TAG" "$svc")"
  if [[ -n "$cur" ]]; then
    return 0
  fi
  prefix="$(svc_env_prefix "$svc")"
  tag="$(resolve_existing_service_image_tag "$svc")"
  if [[ -n "$tag" ]]; then
    export "SWHI_${prefix}_IMAGE_TAG=${tag}"
    _set_svc_var "TAG" "$svc" "$tag"
  fi
}

find_local_image_tag_for_fingerprint() {
  local svc="$1"
  local want_fp="$2"
  local repo="swhi-system-${svc}"
  [[ -n "$want_fp" ]] || return 0

  # 1. Prefer the currently running container's readable tag if its label matches.
  local cur_tag cur_fp
  cur_tag="$(resolve_existing_service_image_tag "$svc")"
  if [[ -n "$cur_tag" ]]; then
    cur_fp="$(docker image inspect --format '{{index .Config.Labels "org.swhi.input-fingerprint"}}' "${repo}:${cur_tag}" 2>/dev/null || true)"
    if [[ "$cur_fp" == "$want_fp" ]]; then
      printf '%s' "$cur_tag"
      return 0
    fi
  fi

  # 2. Fall back to the newest local tagged image of this repo carrying the matching fingerprint.
  local tag fp
  while IFS= read -r tag; do
    [[ -z "$tag" || "$tag" == "<none>" || "$tag" == "$cur_tag" ]] && continue
    fp="$(docker image inspect --format '{{index .Config.Labels "org.swhi.input-fingerprint"}}' "${repo}:${tag}" 2>/dev/null || true)"
    if [[ "$fp" == "$want_fp" ]]; then
      printf '%s' "$tag"
      return 0
    fi
  done < <(
    docker images --format '{{.CreatedAt}}\t{{.Tag}}' "$repo" 2>/dev/null \
      | awk -F'\t' '$2 != "" && $2 != "<none>" { print $0 }' \
      | LC_ALL=C sort -t $'\t' -k1,1r \
      | cut -f2 || true
  )
}

# Plan which services require a Docker build and export per-service tag/fingerprint env vars.
plan_service_builds() {
  local force_rebuild="$1"
  shift
  local svc prefix want_fp matched_tag
  SERVICES_TO_BUILD=()

  for svc in "$@"; do
    prefix="$(svc_env_prefix "$svc")"
    want_fp="$(_get_svc_var "IN_FP" "$svc")"
    export "SWHI_${prefix}_FINGERPRINT=${want_fp}"

    matched_tag=""
    if [[ "$force_rebuild" != "1" && -n "$want_fp" ]]; then
      matched_tag="$(find_local_image_tag_for_fingerprint "$svc" "$want_fp")"
    fi

    if [[ -n "$matched_tag" ]]; then
      export "SWHI_${prefix}_IMAGE_TAG=${matched_tag}"
      _set_svc_var "TAG" "$svc" "$matched_tag"
      _set_svc_var "REBUILT" "$svc" "0"
      echo "    [reuse] ${svc} -> tag=${matched_tag} (fp=${want_fp})"
    else
      export "SWHI_${prefix}_IMAGE_TAG=${IMAGE_TAG}"
      _set_svc_var "TAG" "$svc" "$IMAGE_TAG"
      _set_svc_var "REBUILT" "$svc" "1"
      SERVICES_TO_BUILD+=("$svc")
      echo "    [build] ${svc} -> tag=${IMAGE_TAG} (fp=${want_fp:-none})"
    fi
  done
}

build_planned_services() {
  local total="${#SERVICES_TO_BUILD[@]}"
  if [[ "$total" -eq 0 ]]; then
    echo "    All target service images matched input fingerprints; skipping docker compose build."
    return 0
  fi
  local max_parallel="${SWHI_BUILD_CONCURRENCY:-3}"
  if [[ ! "$max_parallel" =~ ^[1-9][0-9]*$ ]]; then
    max_parallel=3
  fi
  echo "    Building ${total} changed service image(s) (concurrency=${max_parallel}): ${SERVICES_TO_BUILD[*]}"
  if (( total <= max_parallel )); then
    "${DC[@]}" build "${SERVICES_TO_BUILD[@]}" </dev/null
    return 0
  fi
  local idx=0
  while (( idx < total )); do
    local chunk=("${SERVICES_TO_BUILD[@]:idx:max_parallel}")
    echo "    -> Build batch ($((idx + 1))-$((idx + ${#chunk[@]}))/${total}): ${chunk[*]}"
    "${DC[@]}" build "${chunk[@]}" </dev/null
    idx=$((idx + max_parallel))
  done
}

is_service_container_running() {
  local svc="$1"
  local state
  state="$(docker inspect --format '{{.State.Running}}' "swhi-system-${svc}-1" 2>/dev/null || true)"
  [[ "$state" == "true" ]]
}

should_run_migration() {
  local svc="$1"
  local force_rebuild="${2:-0}"
  local force_migrate="${3:-0}"
  if [[ "$force_rebuild" == "1" || "$force_migrate" == "1" ]]; then
    return 0
  fi
  local rebuilt
  rebuilt="$(_get_svc_var "REBUILT" "$svc")"
  if [[ "${rebuilt:-1}" == "1" ]]; then
    return 0
  fi
  if ! is_service_container_running "$svc"; then
    return 0
  fi
  local want_mig state_file prev_mig=""
  want_mig="$(_get_svc_var "MIG_FP" "$svc")"
  want_mig="${want_mig:-none}"
  state_file="${DEPLOY_STATE_DIR}/migrations/${svc}.fp"
  if [[ -s "$state_file" ]]; then
    prev_mig="$(tr -d '[:space:]' < "$state_file")"
  fi
  if [[ "$want_mig" != "none" && "$prev_mig" != "$want_mig" ]]; then
    return 0
  fi
  echo "    [skip-migrate] ${svc} (image & migrations unchanged, container running)"
  return 1
}

record_migration_fp() {
  local svc="$1"
  local want_mig
  want_mig="$(_get_svc_var "MIG_FP" "$svc")"
  printf '%s\n' "${want_mig:-none}" > "${DEPLOY_STATE_DIR}/migrations/${svc}.fp"
}

should_run_app_registration() {
  local app_key="$1"
  local owner_svc="$2"
  local origin_val="$3"
  local extra_val="${4:-}"
  local force_rebuild="${5:-0}"
  local platform_rebuilt owner_rebuilt
  platform_rebuilt="$(_get_svc_var "REBUILT" "platform-api")"
  owner_rebuilt="$(_get_svc_var "REBUILT" "$owner_svc")"
  if [[ "$force_rebuild" == "1" || "${platform_rebuilt:-0}" == "1" || "${owner_rebuilt:-0}" == "1" ]]; then
    return 0
  fi
  if ! is_service_container_running "$owner_svc"; then
    return 0
  fi
  local state_file="${DEPLOY_STATE_DIR}/register/${app_key}.fp"
  local want="${origin_val}|${extra_val}"
  local prev=""
  if [[ -f "$state_file" ]]; then
    prev="$(cat "$state_file")"
  fi
  if [[ "$prev" != "$want" ]]; then
    return 0
  fi
  echo "    [skip-register] ${app_key} (origin & owner service unchanged)"
  return 1
}

record_app_registration_fp() {
  local app_key="$1"
  local origin_val="$2"
  local extra_val="${3:-}"
  printf '%s' "${origin_val}|${extra_val}" > "${DEPLOY_STATE_DIR}/register/${app_key}.fp"
}
COMPOSE_PLAN_HELPERS
}
