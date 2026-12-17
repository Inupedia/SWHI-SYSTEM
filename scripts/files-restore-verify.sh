#!/usr/bin/env bash
# SWHI Files Isolated Restore & Cryptographic Integrity Verification Script (FS-33 / FS-34)
# Restores a backup bundle into a brand-new isolated PostgreSQL database + temporary object directory,
# verifies every physical object SHA-256, and cross-checks every restored FileRef / pinned version / node
# against the physical object store. Never touches production databases or directories.

set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/files-restore-verify.sh [options]

Options:
  --bundle-dir <path>           Path to backup bundle created by scripts/files-backup.sh (required)
  --admin-database-url <url>    PostgreSQL admin URL pointing to maintenance DB (e.g. .../postgres)
  --pg-container <name>         Run psql/pg_restore inside named Docker container (env: FILES_PG_CONTAINER)
  --pg-user <user>              PostgreSQL superuser/owner when using --pg-container (env: FILES_PG_USER, default: postgres)
  --keep-temp                   Keep temporary isolated DB and extracted directory after run (default: cleanup)
  -h, --help                    Show this help
EOF
}

BUNDLE_DIR=""
ADMIN_DB_URL="${FILES_PG_ADMIN_URL:-}"
PG_CONTAINER="${FILES_PG_CONTAINER:-}"
PG_USER="${FILES_PG_USER:-postgres}"
KEEP_TEMP=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --bundle-dir) BUNDLE_DIR="$2"; shift 2 ;;
    --admin-database-url) ADMIN_DB_URL="$2"; shift 2 ;;
    --pg-container) PG_CONTAINER="$2"; shift 2 ;;
    --pg-user) PG_USER="$2"; shift 2 ;;
    --keep-temp) KEEP_TEMP=1; shift 1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ -z "$BUNDLE_DIR" || ! -d "$BUNDLE_DIR" ]]; then
  echo "ERROR: Valid --bundle-dir is required." >&2
  exit 2
fi
if [[ -z "$PG_CONTAINER" && -z "$ADMIN_DB_URL" ]]; then
  echo "ERROR: Either --admin-database-url (FILES_PG_ADMIN_URL) or --pg-container (FILES_PG_CONTAINER) is required." >&2
  exit 2
fi

for req in backup-meta.json db.dump objects.tar.gz objects.sha256; do
  if [[ ! -f "$BUNDLE_DIR/$req" ]]; then
    echo "ERROR: Backup bundle missing required file: $BUNDLE_DIR/$req" >&2
    exit 1
  fi
done

hash_file() {
  local target="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$target" | awk '{print $1}'
  else
    shasum -a 256 "$target" | awk '{print $1}'
  fi
}

TEMP_DB="swhi_files_restore_verify_$(date -u +%Y%m%d%H%M%S)_$$"
TEMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/swhi-files-restore-verify.XXXXXX")"
TEMP_DB_CREATED=0

read_json_string() {
  local file="$1"
  local key="$2"
  if command -v jq >/dev/null 2>&1; then
    jq -r --arg k "$key" '.[$k] // empty' "$file"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get(sys.argv[2], ""))' "$file" "$key"
  else
    sed -nE "s/.*\"${key}\"[[:space:]]*:[[:space:]]*\"([^\"]*)\".*/\1/p" "$file" | head -n 1
  fi
}

derive_target_db_url() {
  local base_url="${ADMIN_DB_URL%%\?*}"
  local query_part=""
  if [[ "$ADMIN_DB_URL" == *\?* ]]; then
    query_part="?${ADMIN_DB_URL#*\?}"
  fi
  printf '%s/%s%s\n' "${base_url%/*}" "$TEMP_DB" "$query_part"
}

run_admin_psql() {
  local sql="$1"
  if [[ -n "$PG_CONTAINER" ]]; then
    docker exec "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d postgres -c "$sql" >/dev/null
  else
    psql "$ADMIN_DB_URL" -v ON_ERROR_STOP=1 -c "$sql" >/dev/null
  fi
}

run_target_psql_tsv() {
  local sql="$1"
  if [[ -n "$PG_CONTAINER" ]]; then
    docker exec "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$TEMP_DB" -t -A -F $'\t' -c "$sql"
  else
    local target_url
    target_url="$(derive_target_db_url)"
    psql "$target_url" -v ON_ERROR_STOP=1 -t -A -F $'\t' -c "$sql"
  fi
}

cleanup() {
  local rc=$?
  if [[ "$KEEP_TEMP" -eq 0 ]]; then
    if [[ "$TEMP_DB_CREATED" -eq 1 ]]; then
      run_admin_psql "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEMP_DB}' AND pid <> pg_backend_pid();" || true
      run_admin_psql "DROP DATABASE IF EXISTS \"${TEMP_DB}\";" || true
    fi
    rm -rf "$TEMP_DIR" || true
  else
    echo "[files-restore-verify] --keep-temp set; retained DB=${TEMP_DB} and dir=${TEMP_DIR}"
  fi
  exit "$rc"
}
trap cleanup EXIT

echo "[files-restore-verify] 1/4 Verifying bundle archive & dump checksums..."
EXPECTED_DB_SHA="$(read_json_string "$BUNDLE_DIR/backup-meta.json" "dbDumpSha256")"
EXPECTED_OBJ_SHA="$(read_json_string "$BUNDLE_DIR/backup-meta.json" "objectsArchiveSha256")"
EXPECTED_MAN_SHA="$(read_json_string "$BUNDLE_DIR/backup-meta.json" "objectsManifestSha256")"

ACTUAL_DB_SHA="$(hash_file "$BUNDLE_DIR/db.dump")"
ACTUAL_OBJ_SHA="$(hash_file "$BUNDLE_DIR/objects.tar.gz")"
ACTUAL_MAN_SHA="$(hash_file "$BUNDLE_DIR/objects.sha256")"

[[ "$ACTUAL_DB_SHA" == "$EXPECTED_DB_SHA" ]] || { echo "ERROR: db.dump SHA-256 mismatch!" >&2; exit 1; }
[[ "$ACTUAL_OBJ_SHA" == "$EXPECTED_OBJ_SHA" ]] || { echo "ERROR: objects.tar.gz SHA-256 mismatch!" >&2; exit 1; }
[[ "$ACTUAL_MAN_SHA" == "$EXPECTED_MAN_SHA" ]] || { echo "ERROR: objects.sha256 SHA-256 mismatch!" >&2; exit 1; }

echo "[files-restore-verify] 2/4 Extracting objects to isolated dir and verifying per-object SHA-256..."
RESTORE_STORAGE="$TEMP_DIR/SWHI-Managed"
mkdir -p "$RESTORE_STORAGE"
tar -C "$RESTORE_STORAGE" -xzf "$BUNDLE_DIR/objects.tar.gz"

MANIFEST_VERIFIED=0
MANIFEST_MISMATCHES=0
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  expected_digest="${line%%  *}"
  relpath="${line#*  }"
  fullpath="$RESTORE_STORAGE/$relpath"
  if [[ ! -f "$fullpath" ]]; then
    echo "ERROR: Missing physical object from archive: $relpath" >&2
    MANIFEST_MISMATCHES=$((MANIFEST_MISMATCHES + 1))
    continue
  fi
  actual_digest="$(hash_file "$fullpath")"
  if [[ "$actual_digest" != "$expected_digest" ]]; then
    echo "ERROR: Physical object SHA-256 mismatch for $relpath (expected $expected_digest, got $actual_digest)" >&2
    MANIFEST_MISMATCHES=$((MANIFEST_MISMATCHES + 1))
    continue
  fi
  MANIFEST_VERIFIED=$((MANIFEST_VERIFIED + 1))
done < "$BUNDLE_DIR/objects.sha256"

if [[ "$MANIFEST_MISMATCHES" -gt 0 ]]; then
  echo "ERROR: $MANIFEST_MISMATCHES physical object verification failures." >&2
  exit 1
fi

echo "[files-restore-verify] 3/4 Restoring db.dump into blank isolated database ${TEMP_DB}..."
run_admin_psql "CREATE DATABASE \"${TEMP_DB}\";"
TEMP_DB_CREATED=1

if [[ -n "$PG_CONTAINER" ]]; then
  docker exec -i "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$TEMP_DB" --no-owner --no-privileges --exit-on-error < "$BUNDLE_DIR/db.dump"
else
  TARGET_URL="$(derive_target_db_url)"
  pg_restore --dbname="$TARGET_URL" --no-owner --no-privileges --exit-on-error "$BUNDLE_DIR/db.dump"
fi

echo "[files-restore-verify] 4/4 Cross-checking restored DB FileRefs, pinned versions, and nodes against physical objects..."
DB_CHECKS_FILE="$TEMP_DIR/db-objects.tsv"
run_target_psql_tsv "
  SELECT 'node', n.id::text, n.storage_key, COALESCE(n.sha256, ''), n.size_bytes::text, n.status
  FROM fs_nodes n
  JOIN fs_locations l ON l.id = n.location_id
  WHERE l.adapter_kind = 'managed_posix' AND n.kind = 'file' AND n.storage_key IS NOT NULL AND n.status = 'active'
  UNION ALL
  SELECT 'version', v.id::text, v.storage_key, COALESCE(v.sha256, ''), v.size_bytes::text, v.retention_state
  FROM fs_file_versions v;
" > "$DB_CHECKS_FILE"

RESTORED_NODES=0
RESTORED_VERSIONS=0
PINNED_VERIFIED=0
DB_OBJ_MISMATCHES=0

while IFS=$'\t' read -r record_kind record_id storage_key expected_sha expected_size state; do
  [[ -z "$record_kind" ]] && continue
  obj_path="$RESTORE_STORAGE/$storage_key"
  if [[ ! -f "$obj_path" ]]; then
    echo "ERROR: Restored ${record_kind} ${record_id} (${state}) references missing object: ${storage_key}" >&2
    DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
    continue
  fi
  actual_size="$(wc -c < "$obj_path" | tr -d '[:space:]')"
  if [[ "$actual_size" != "$expected_size" ]]; then
    echo "ERROR: Size mismatch for ${record_kind} ${record_id} (${storage_key}): expected ${expected_size}, got ${actual_size}" >&2
    DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
    continue
  fi
  if [[ -n "$expected_sha" ]]; then
    actual_sha="$(hash_file "$obj_path")"
    if [[ "$actual_sha" != "$expected_sha" ]]; then
      echo "ERROR: SHA-256 mismatch for ${record_kind} ${record_id} (${storage_key}): expected ${expected_sha}, got ${actual_sha}" >&2
      DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
      continue
    fi
  fi
  if [[ "$record_kind" == "node" ]]; then
    RESTORED_NODES=$((RESTORED_NODES + 1))
  else
    RESTORED_VERSIONS=$((RESTORED_VERSIONS + 1))
    if [[ "$state" == "pinned_submission" ]]; then
      PINNED_VERIFIED=$((PINNED_VERIFIED + 1))
    fi
  fi
done < "$DB_CHECKS_FILE"

# Verify every fs_resource_links row resolves cleanly to a node (and pinned version if specified)
ORPHAN_LINKS="$(run_target_psql_tsv "
  SELECT count(*)
  FROM fs_resource_links rl
  LEFT JOIN fs_nodes n ON n.id = rl.node_id
  LEFT JOIN fs_file_versions v ON v.id = rl.version_id
  WHERE n.id IS NULL OR (rl.version_id IS NOT NULL AND v.id IS NULL);
" | tr -d '[:space:]')"

TOTAL_LINKS="$(run_target_psql_tsv "SELECT count(*) FROM fs_resource_links;" | tr -d '[:space:]')"
MIGRATIONS_COUNT="$(run_target_psql_tsv "SELECT count(*) FROM schema_migrations;" | tr -d '[:space:]')"

if [[ "$DB_OBJ_MISMATCHES" -gt 0 || "${ORPHAN_LINKS:-0}" -gt 0 ]]; then
  echo "ERROR: Restore verification failed (dbObjMismatches=${DB_OBJ_MISMATCHES}, orphanLinks=${ORPHAN_LINKS})." >&2
  exit 1
fi

cat <<EOF
{
  "status": "PASS",
  "bundleDir": "${BUNDLE_DIR}",
  "isolatedDb": "${TEMP_DB}",
  "schemaMigrations": ${MIGRATIONS_COUNT:-0},
  "manifestObjectsVerified": ${MANIFEST_VERIFIED},
  "restoredActiveManagedNodes": ${RESTORED_NODES},
  "restoredVersionsVerified": ${RESTORED_VERSIONS},
  "pinnedSubmissionVersionsVerified": ${PINNED_VERIFIED},
  "resourceLinksVerified": ${TOTAL_LINKS:-0},
  "orphanLinks": ${ORPHAN_LINKS:-0},
  "sha256Mismatches": 0
}
EOF
