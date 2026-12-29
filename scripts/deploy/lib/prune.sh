#!/usr/bin/env bash
# Controlled SWHI-only Docker image retention & BuildKit cache governance.
# Safety guarantees:
# - Strictly scoped to whitelisted SWHI self-built image repos (^swhi-system-[a-z0-9-]+$).
# - NEVER touches non-SWHI projects, base images, volumes, or any image referenced by
#   any running or stopped container.
# - NEVER runs `docker image prune -a`, `docker system prune -a`, or `docker volume prune`.
# - Per-image and cache-prune failures are non-fatal warnings so a verified deploy never fails.

prune_swhi_images_and_cache() {
  local current_tag="${1:-${SWHI_IMAGE_TAG:-}}"
  local keep_count="${SWHI_IMAGE_KEEP:-3}"
  local cache_until="${SWHI_BUILDER_CACHE_KEEP_UNTIL:-168h}"
  local cache_keep_storage="${SWHI_BUILDER_CACHE_KEEP_STORAGE:-8GB}"

  if [[ "${SWHI_SKIP_IMAGE_PRUNE:-0}" == "1" ]]; then
    log_info "Skipping SWHI image & build-cache governance (SWHI_SKIP_IMAGE_PRUNE=1)."
    return 0
  fi

  if [[ ! "$keep_count" =~ ^[1-9][0-9]*$ ]]; then
    log_warn "Invalid SWHI_IMAGE_KEEP='${keep_count}'; falling back to 3."
    keep_count=3
  fi

  log_step "Running SWHI-only image retention (keep=${keep_count}/repo) & build cache governance (until=${cache_until}, reserve=${cache_keep_storage}) on ${SSH_HOST} ..."

  if ! run_ssh "$SSH_HOST" bash -s -- "$keep_count" "$cache_until" "${current_tag:-__NONE__}" "${cache_keep_storage:-__NONE__}" <<'REMOTE_PRUNE'
set -euo pipefail
KEEP_COUNT="$1"
CACHE_UNTIL="$2"
CURRENT_TAG="$3"
CACHE_KEEP_STORAGE="${4:-__NONE__}"
[[ "$CURRENT_TAG" == "__NONE__" ]] && CURRENT_TAG=""
[[ "$CACHE_KEEP_STORAGE" == "__NONE__" ]] && CACHE_KEEP_STORAGE=""

# 1. Snapshot all image references currently referenced by ANY container (running or stopped).
ACTIVE_REFS=""
while IFS= read -r cid; do
  [[ -z "$cid" ]] && continue
  cfg_img="$(docker inspect --format '{{.Config.Image}}' "$cid" 2>/dev/null || true)"
  if [[ -n "$cfg_img" ]]; then
    ACTIVE_REFS+="${cfg_img}"$'\n'
    if [[ "$cfg_img" != *:* && "$cfg_img" != *@* ]]; then
      ACTIVE_REFS+="${cfg_img}:latest"$'\n'
    fi
  fi
done < <(docker ps -aq)

is_active_ref() {
  local ref="$1"
  [[ -n "$ACTIVE_REFS" ]] && grep -Fxq -- "$ref" <<< "$ACTIVE_REFS"
}

# 2. Discover strictly whitelisted SWHI self-built image repositories only.
REPOS="$(docker images --format '{{.Repository}}' | sort -u | grep -E '^swhi-system-[a-z0-9-]+$' || true)"

removed_total=0
skipped_total=0

while IFS= read -r repo; do
  [[ -z "$repo" ]] && continue

  # Collect tagged images for this repo, prioritizing immutable YYYYMMDD-HHMMSS-* tags
  # over legacy/floating tags (such as :latest) when CreatedAt ties on cached rebuilds.
  SORTED_ENTRIES="$(
    docker images --format '{{.CreatedAt}}\t{{.Tag}}\t{{.ID}}' "$repo" 2>/dev/null \
      | while IFS=$'\t' read -r created_at tag img_id; do
          [[ -z "$tag" || "$tag" == "<none>" ]] && continue
          if [[ "$tag" =~ ^[0-9]{8}-[0-9]{6}- ]]; then
            prio=2
          elif [[ "$tag" == "latest" ]]; then
            prio=0
          else
            prio=1
          fi
          printf '%s\t%s\t%s\t%s\n' "$created_at" "$prio" "$tag" "$img_id"
        done \
      | LC_ALL=C sort -t $'\t' -k1,1r -k2,2rn -k3,3r \
      || true
  )"

  [[ -z "$SORTED_ENTRIES" ]] && continue

  rank=0
  while IFS=$'\t' read -r _created _prio tag _img_id; do
    [[ -z "$tag" ]] && continue
    rank=$((rank + 1))
    ref="${repo}:${tag}"

    if (( rank <= KEEP_COUNT )); then
      continue
    fi
    if [[ -n "$CURRENT_TAG" && "$tag" == "$CURRENT_TAG" ]]; then
      continue
    fi
    if is_active_ref "$ref"; then
      echo "    Preserved in-use SWHI image: ${ref}"
      continue
    fi

    if docker rmi "$ref" >/dev/null 2>&1; then
      echo "    Removed old SWHI image tag: ${ref}"
      removed_total=$((removed_total + 1))
    else
      echo "    WARNING: Failed to remove old SWHI image tag (skipped): ${ref}" >&2
      skipped_total=$((skipped_total + 1))
    fi
  done <<< "$SORTED_ENTRIES"
done <<< "$REPOS"

echo "    SWHI image retention summary: removed=${removed_total}, skipped=${skipped_total}, keep_per_repo=${KEEP_COUNT}"

# 3. Controlled BuildKit build-cache cleanup (never --all; preserves recent hot cache and never touches images/volumes).
if [[ -n "$CACHE_UNTIL" && "$CACHE_UNTIL" != "none" && "$CACHE_UNTIL" != "0" ]]; then
  PRUNE_CMD=(docker builder prune -f --filter "until=${CACHE_UNTIL}")
  if [[ -n "$CACHE_KEEP_STORAGE" && "$CACHE_KEEP_STORAGE" != "0" && "$CACHE_KEEP_STORAGE" != "none" ]]; then
    BUILDER_HELP="$(docker builder prune --help 2>&1 || true)"
    if grep -q -- '--reserved-space' <<< "$BUILDER_HELP"; then
      PRUNE_CMD+=(--reserved-space "$CACHE_KEEP_STORAGE")
    elif grep -q -- '--keep-storage' <<< "$BUILDER_HELP"; then
      PRUNE_CMD+=(--keep-storage "$CACHE_KEEP_STORAGE")
    fi
  fi
  if prune_out="$("${PRUNE_CMD[@]}" 2>&1)"; then
    reclaimed_line="$(printf '%s\n' "$prune_out" | grep -iE '(Total reclaimed space|^Total:)' | tail -n 1 || true)"
    if [[ -n "$reclaimed_line" ]]; then
      echo "    Build cache prune (until=${CACHE_UNTIL}, reserve=${CACHE_KEEP_STORAGE:-none}): ${reclaimed_line}"
    else
      echo "    Build cache prune (until=${CACHE_UNTIL}, reserve=${CACHE_KEEP_STORAGE:-none}): completed"
    fi
  else
    echo "    WARNING: docker builder prune (until=${CACHE_UNTIL}) failed (non-fatal): ${prune_out}" >&2
  fi
fi
REMOTE_PRUNE
  then
    log_warn "SWHI image & build-cache governance exited non-zero (deployment itself succeeded)."
  fi
}
