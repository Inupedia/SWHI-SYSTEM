#!/usr/bin/env bash
# Workstation-side secret staging and SSH stream helpers for .env.local-server sync.

read_env_file_var() {
  local file="$1"
  local target_key="$2"
  local line key val found=""
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
    key="${line%%=*}"
    key="${key#"${key%%[![:space:]]*}"}"
    key="${key%"${key##*[![:space:]]}"}"
    if [[ "$key" == "$target_key" ]]; then
      val="${line#*=}"
      if [[ ${#val} -ge 2 && ( ( "${val:0:1}" == '"' && "${val: -1}" == '"' ) || ( "${val:0:1}" == "'" && "${val: -1}" == "'" ) ) ]]; then
        val="${val:1:${#val}-2}"
      fi
      found="$val"
    fi
  done < "$file"
  printf '%s' "$found"
}

prepare_local_secret_transfers() {
  local include_factory="${1:-0}"

  if [[ "$include_factory" -eq 1 && -n "${DEEPSEEK_API_KEY:-}" ]]; then
    FACTORY_KEY_TMP_LOCAL="$(mktemp "${TMPDIR:-/tmp}/swhi-factory-key.XXXXXX")"
    chmod 600 "$FACTORY_KEY_TMP_LOCAL"
    printf 'DEEPSEEK_API_KEY=%s\n' "${DEEPSEEK_API_KEY}" > "$FACTORY_KEY_TMP_LOCAL"
  fi

  local enterprise_allowed_keys=(
    AUTH_PROVIDER
    ENTERPRISE_BASE_URL
    ENTERPRISE_APP_ID
    ENTERPRISE_TENANT_ID
    ENTERPRISE_PUBLIC_KEY
    ENTERPRISE_CLIENT_ID
    ENTERPRISE_PM_BASE_URL
    ENTERPRISE_SYSTEM_BASE_URL
    ENTERPRISE_RESOURCE_BASE_URL
    ENTERPRISE_TIMEOUT_MS
  )
  local enterprise_local_file="${ROOT_DIR}/.env.enterprise.local"
  local _ent_key _ent_val
  for _ent_key in "${enterprise_allowed_keys[@]}"; do
    _ent_val="${!_ent_key:-}"
    if [[ -z "$_ent_val" && -f "$enterprise_local_file" ]]; then
      _ent_val="$(read_env_file_var "$enterprise_local_file" "$_ent_key")"
    fi
    if [[ -n "$_ent_val" ]]; then
      if [[ "$_ent_val" == *$'\n'* ]]; then
        log_err "${_ent_key} must be single-line (base64 DER/SPKI or escaped) for .env.local-server sync."
        exit 1
      fi
      if [[ -z "$ENTERPRISE_ENV_TMP_LOCAL" ]]; then
        ENTERPRISE_ENV_TMP_LOCAL="$(mktemp "${TMPDIR:-/tmp}/swhi-enterprise-env.XXXXXX")"
        chmod 600 "$ENTERPRISE_ENV_TMP_LOCAL"
      fi
      printf '%s=%s\n' "$_ent_key" "$_ent_val" >> "$ENTERPRISE_ENV_TMP_LOCAL"
    fi
  done
}

stream_secret_transfers_to_remote() {
  if [[ -n "$FACTORY_KEY_TMP_LOCAL" ]]; then
    FACTORY_KEY_TMP_REMOTE="${REMOTE_DIR}/.factory-deploy-env.tmp"
    run_ssh "$SSH_HOST" "umask 077 && cat > '$FACTORY_KEY_TMP_REMOTE'" < "$FACTORY_KEY_TMP_LOCAL"
  fi
  if [[ -n "$ENTERPRISE_ENV_TMP_LOCAL" ]]; then
    ENTERPRISE_ENV_TMP_REMOTE="${REMOTE_DIR}/.enterprise-deploy-env.tmp"
    run_ssh "$SSH_HOST" "umask 077 && cat > '$ENTERPRISE_ENV_TMP_REMOTE'" < "$ENTERPRISE_ENV_TMP_LOCAL"
  fi
}
