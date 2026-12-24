#!/usr/bin/env bash
# SWHI Files Isolated Restore & Cryptographic Integrity Verification Script (FS-33 / FS-34 / ADR-034)
# Restores a backup bundle into a brand-new isolated PostgreSQL database + temporary object directories,
# verifies every physical object SHA-256 (POSIX & bundled/mirrored S3), validates `fs_blobs` referential
# integrity and `wg_oss` external references, and never touches production databases or directories.

set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/files-restore-verify.sh [options]

Options:
  --bundle-dir <path>           Path to backup bundle created by scripts/files-backup.sh (required)
  --admin-database-url <url>    PostgreSQL admin URL pointing to maintenance DB (e.g. .../postgres)
  --pg-container <name>         Run psql/pg_restore inside named Docker container (env: FILES_PG_CONTAINER)
  --pg-user <user>              PostgreSQL superuser/owner when using --pg-container (env: FILES_PG_USER, default: postgres)
  --s3-mirror-dir <path>        Optional local directory of mirrored S3 bucket `objects/` when not bundled
  --allow-unbundled-remote      Allow S3 blobs when S3 objects are replicated externally outside this bundle
  --keep-temp                   Keep temporary isolated DB and extracted directory after run (default: cleanup)
  -h, --help                    Show this help
EOF
}

BUNDLE_DIR=""
ADMIN_DB_URL="${FILES_PG_ADMIN_URL:-}"
PG_CONTAINER="${FILES_PG_CONTAINER:-}"
PG_USER="${FILES_PG_USER:-postgres}"
EXTERNAL_S3_MIRROR_DIR="${FILE_S3_MIRROR_DIR:-}"
ALLOW_UNBUNDLED_REMOTE=0
KEEP_TEMP=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --bundle-dir) BUNDLE_DIR="$2"; shift 2 ;;
    --admin-database-url) ADMIN_DB_URL="$2"; shift 2 ;;
    --pg-container) PG_CONTAINER="$2"; shift 2 ;;
    --pg-user) PG_USER="$2"; shift 2 ;;
    --s3-mirror-dir) EXTERNAL_S3_MIRROR_DIR="$2"; shift 2 ;;
    --allow-unbundled-remote) ALLOW_UNBUNDLED_REMOTE=1; shift 1 ;;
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

is_valid_managed_object_key() {
  local key="$1"
  [[ "$key" =~ ^objects/[0-9a-fA-F]{2}/[A-Za-z0-9._-]+$ ]] && [[ "$key" != *..* ]]
}

is_valid_wg_oss_key() {
  local key="$1"
  [[ "$key" =~ ^wg-oss/[A-Za-z0-9._-]+$ ]] && [[ "$key" != *..* ]]
}

verify_manifest_dir() {
  local storage_dir="$1"
  local manifest_file="$2"
  local verified=0
  local mismatches=0
  while IFS= read -r line; do
    [[ -z "$line" ]] && continue
    local expected_digest="${line%%  *}"
    local relpath="${line#*  }"
    if ! is_valid_managed_object_key "$relpath"; then
      echo "ERROR: Unsafe or malformed object path in manifest: $relpath" >&2
      mismatches=$((mismatches + 1))
      continue
    fi
    local fullpath="$storage_dir/$relpath"
    if [[ ! -f "$fullpath" ]]; then
      echo "ERROR: Missing physical object from archive: $relpath" >&2
      mismatches=$((mismatches + 1))
      continue
    fi
    local actual_digest
    actual_digest="$(hash_file "$fullpath")"
    if [[ "$actual_digest" != "$expected_digest" ]]; then
      echo "ERROR: Physical object SHA-256 mismatch for $relpath (expected $expected_digest, got $actual_digest)" >&2
      mismatches=$((mismatches + 1))
      continue
    fi
    verified=$((verified + 1))
  done < "$manifest_file"

  if [[ "$mismatches" -gt 0 ]]; then
    echo "ERROR: $mismatches physical object verification failures in $manifest_file." >&2
    exit 1
  fi
  printf '%s' "$verified"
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
S3_ARCHIVE_REL="$(read_json_string "$BUNDLE_DIR/backup-meta.json" "s3ObjectsArchiveFile")"

[[ "$(hash_file "$BUNDLE_DIR/db.dump")" == "$EXPECTED_DB_SHA" ]] || { echo "ERROR: db.dump SHA-256 mismatch!" >&2; exit 1; }
[[ "$(hash_file "$BUNDLE_DIR/objects.tar.gz")" == "$EXPECTED_OBJ_SHA" ]] || { echo "ERROR: objects.tar.gz SHA-256 mismatch!" >&2; exit 1; }
[[ "$(hash_file "$BUNDLE_DIR/objects.sha256")" == "$EXPECTED_MAN_SHA" ]] || { echo "ERROR: objects.sha256 SHA-256 mismatch!" >&2; exit 1; }

if [[ -n "$S3_ARCHIVE_REL" ]]; then
  if [[ ! "$S3_ARCHIVE_REL" =~ ^[A-Za-z0-9._-]+$ || "$S3_ARCHIVE_REL" == *..* ]]; then
    echo "ERROR: Invalid s3ObjectsArchiveFile path in backup-meta.json: $S3_ARCHIVE_REL" >&2
    exit 1
  fi
  EXPECTED_S3_OBJ_SHA="$(read_json_string "$BUNDLE_DIR/backup-meta.json" "s3ObjectsArchiveSha256")"
  EXPECTED_S3_MAN_SHA="$(read_json_string "$BUNDLE_DIR/backup-meta.json" "s3ObjectsManifestSha256")"
  [[ -f "$BUNDLE_DIR/$S3_ARCHIVE_REL" && -f "$BUNDLE_DIR/s3-objects.sha256" ]] || { echo "ERROR: Missing bundled S3 archive/manifest!" >&2; exit 1; }
  [[ "$(hash_file "$BUNDLE_DIR/$S3_ARCHIVE_REL")" == "$EXPECTED_S3_OBJ_SHA" ]] || { echo "ERROR: s3-objects.tar.gz SHA-256 mismatch!" >&2; exit 1; }
  [[ "$(hash_file "$BUNDLE_DIR/s3-objects.sha256")" == "$EXPECTED_S3_MAN_SHA" ]] || { echo "ERROR: s3-objects.sha256 SHA-256 mismatch!" >&2; exit 1; }
fi

echo "[files-restore-verify] 2/4 Extracting objects to isolated dir and verifying per-object SHA-256..."
RESTORE_STORAGE="$TEMP_DIR/SWHI-Managed"
mkdir -p "$RESTORE_STORAGE"
tar -C "$RESTORE_STORAGE" -xzf "$BUNDLE_DIR/objects.tar.gz"
MANIFEST_VERIFIED="$(verify_manifest_dir "$RESTORE_STORAGE" "$BUNDLE_DIR/objects.sha256")"

S3_STORAGE_ROOT=""
S3_MANIFEST_VERIFIED=0
if [[ -n "$S3_ARCHIVE_REL" ]]; then
  S3_STORAGE_ROOT="$TEMP_DIR/SWHI-S3"
  mkdir -p "$S3_STORAGE_ROOT"
  tar -C "$S3_STORAGE_ROOT" -xzf "$BUNDLE_DIR/$S3_ARCHIVE_REL"
  S3_MANIFEST_VERIFIED="$(verify_manifest_dir "$S3_STORAGE_ROOT" "$BUNDLE_DIR/s3-objects.sha256")"
elif [[ -n "$EXTERNAL_S3_MIRROR_DIR" ]]; then
  [[ -d "$EXTERNAL_S3_MIRROR_DIR" ]] || { echo "ERROR: --s3-mirror-dir does not exist: $EXTERNAL_S3_MIRROR_DIR" >&2; exit 2; }
  S3_STORAGE_ROOT="$EXTERNAL_S3_MIRROR_DIR"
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

echo "[files-restore-verify] 4/4 Cross-checking restored DB FileRefs, blobs, pinned versions, and nodes..."
HAS_BLOBS_TABLE="$(run_target_psql_tsv "SELECT CASE WHEN to_regclass('public.fs_blobs') IS NOT NULL THEN '1' ELSE '0' END;" | tr -d '[:space:]')"

RESTORED_NODES=0
RESTORED_VERSIONS=0
PINNED_VERIFIED=0
WG_OSS_VERIFIED=0
S3_BLOBS_VERIFIED=0
DB_OBJ_MISMATCHES=0

verify_local_file() {
  local obj_path="$1"
  local record_desc="$2"
  local expected_size="$3"
  local expected_sha="$4"
  local actual_size
  actual_size="$(wc -c < "$obj_path" | tr -d '[:space:]')"
  if [[ "$actual_size" != "$expected_size" ]]; then
    echo "ERROR: Size mismatch for ${record_desc}: expected ${expected_size}, got ${actual_size}" >&2
    DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
    return 1
  fi
  if [[ -n "$expected_sha" ]]; then
    local actual_sha
    actual_sha="$(hash_file "$obj_path")"
    if [[ "$actual_sha" != "$expected_sha" ]]; then
      echo "ERROR: SHA-256 mismatch for ${record_desc}: expected ${expected_sha}, got ${actual_sha}" >&2
      DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
      return 1
    fi
  fi
  return 0
}

DB_CHECKS_FILE="$TEMP_DIR/db-objects.tsv"
if [[ "$HAS_BLOBS_TABLE" == "1" ]]; then
  DANGLING_VERSIONS="$(run_target_psql_tsv "
    SELECT count(*)
    FROM fs_file_versions v
    JOIN fs_nodes n ON n.id = v.node_id
    LEFT JOIN fs_blobs b ON b.id = v.blob_id
    WHERE (n.status IN ('active', 'detached') OR v.retention_state IN ('pinned_submission', 'archived'))
      AND (b.id IS NULL OR b.state IN ('deleting', 'deleted'));
  " | tr -d '[:space:]')"
  if [[ "${DANGLING_VERSIONS:-0}" -gt 0 ]]; then
    echo "ERROR: ${DANGLING_VERSIONS} live/retained versions reference missing or deleted fs_blobs rows!" >&2
    exit 1
  fi

  run_target_psql_tsv "
    SELECT 'version',
           v.id::text,
           COALESCE(b.storage_key, v.storage_key),
           COALESCE(NULLIF(b.sha256, ''), NULLIF(v.sha256, ''), '-'),
           COALESCE(b.size_bytes, v.size_bytes)::text,
           v.retention_state,
           COALESCE(sb.kind, CASE WHEN v.storage_key LIKE 'wg-oss/%' THEN 'wg_oss' ELSE 'unlocated' END),
           COALESCE(b.state, 'active'),
           CASE WHEN b.id IS NOT NULL THEN '1' ELSE '0' END
    FROM fs_file_versions v
    JOIN fs_nodes n ON n.id = v.node_id
    LEFT JOIN fs_blobs b ON b.id = v.blob_id
    LEFT JOIN fs_storage_backends sb ON sb.id = b.backend_id
    WHERE n.status IN ('active', 'detached')
       OR v.retention_state IN ('pinned_submission', 'archived');
  " > "$DB_CHECKS_FILE"

  RESTORED_NODES="$(run_target_psql_tsv "
    SELECT count(*)
    FROM fs_nodes n
    JOIN fs_locations l ON l.id = n.location_id
    WHERE l.adapter_kind = 'managed_posix' AND n.kind = 'file' AND n.status IN ('active', 'detached');
  " | tr -d '[:space:]')"

  while IFS=$'\t' read -r record_kind record_id storage_key expected_sha expected_size state backend_kind blob_state has_blob_row; do
    [[ -z "$record_kind" ]] && continue
    [[ "$expected_sha" == "-" ]] && expected_sha=""
    if [[ "$blob_state" == "destroyed" ]]; then
      continue
    fi
    if [[ "$backend_kind" == "wg_oss" || "$storage_key" == wg-oss/* ]]; then
      if ! is_valid_wg_oss_key "$storage_key" || [[ "$has_blob_row" != "1" ]]; then
        echo "ERROR: wg_oss version ${record_id} (${storage_key}) has invalid key or missing fs_blobs binding!" >&2
        DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
        continue
      fi
      WG_OSS_VERIFIED=$((WG_OSS_VERIFIED + 1))
    elif [[ "$backend_kind" == "s3" ]]; then
      if ! is_valid_managed_object_key "$storage_key"; then
        echo "ERROR: Invalid S3 storage_key on version ${record_id}: ${storage_key}" >&2
        DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
        continue
      fi
      if [[ -n "$S3_STORAGE_ROOT" && -f "$S3_STORAGE_ROOT/$storage_key" ]]; then
        verify_local_file "$S3_STORAGE_ROOT/$storage_key" "s3 ${record_kind} ${record_id} (${storage_key})" "$expected_size" "$expected_sha" || continue
        S3_BLOBS_VERIFIED=$((S3_BLOBS_VERIFIED + 1))
      elif [[ "$ALLOW_UNBUNDLED_REMOTE" -eq 1 ]]; then
        S3_BLOBS_VERIFIED=$((S3_BLOBS_VERIFIED + 1))
      else
        echo "ERROR: S3 version ${record_id} references ${storage_key}, but no S3 mirror was bundled or supplied (--s3-mirror-dir / --allow-unbundled-remote)." >&2
        DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
        continue
      fi
    else
      if ! is_valid_managed_object_key "$storage_key"; then
        echo "ERROR: Invalid managed storage_key on ${record_kind} ${record_id}: ${storage_key}" >&2
        DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
        continue
      fi
      if [[ -f "$RESTORE_STORAGE/$storage_key" ]]; then
        verify_local_file "$RESTORE_STORAGE/$storage_key" "${record_kind} ${record_id} (${storage_key})" "$expected_size" "$expected_sha" || continue
      elif [[ "$backend_kind" == "unlocated" && -n "$S3_STORAGE_ROOT" && -f "$S3_STORAGE_ROOT/$storage_key" ]]; then
        verify_local_file "$S3_STORAGE_ROOT/$storage_key" "unlocated-s3 ${record_kind} ${record_id} (${storage_key})" "$expected_size" "$expected_sha" || continue
        S3_BLOBS_VERIFIED=$((S3_BLOBS_VERIFIED + 1))
      elif [[ "$backend_kind" == "unlocated" && "$ALLOW_UNBUNDLED_REMOTE" -eq 1 ]]; then
        S3_BLOBS_VERIFIED=$((S3_BLOBS_VERIFIED + 1))
      else
        echo "ERROR: Restored ${record_kind} ${record_id} (${state}) references missing object: ${storage_key}" >&2
        DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
        continue
      fi
    fi

    RESTORED_VERSIONS=$((RESTORED_VERSIONS + 1))
    if [[ "$state" == "pinned_submission" ]]; then
      PINNED_VERIFIED=$((PINNED_VERIFIED + 1))
    fi
  done < "$DB_CHECKS_FILE"
else
  run_target_psql_tsv "
    SELECT 'node', n.id::text, n.storage_key, COALESCE(NULLIF(n.sha256, ''), '-'), n.size_bytes::text, n.status
    FROM fs_nodes n
    JOIN fs_locations l ON l.id = n.location_id
    WHERE l.adapter_kind = 'managed_posix' AND n.kind = 'file' AND n.storage_key IS NOT NULL AND n.status = 'active'
    UNION ALL
    SELECT 'version', v.id::text, v.storage_key, COALESCE(NULLIF(v.sha256, ''), '-'), v.size_bytes::text, v.retention_state
    FROM fs_file_versions v;
  " > "$DB_CHECKS_FILE"

  while IFS=$'\t' read -r record_kind record_id storage_key expected_sha expected_size state; do
    [[ -z "$record_kind" ]] && continue
    [[ "$expected_sha" == "-" ]] && expected_sha=""
    if ! is_valid_managed_object_key "$storage_key"; then
      echo "ERROR: Invalid legacy storage_key on ${record_kind} ${record_id}: ${storage_key}" >&2
      DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
      continue
    fi
    obj_path="$RESTORE_STORAGE/$storage_key"
    if [[ ! -f "$obj_path" ]]; then
      echo "ERROR: Restored ${record_kind} ${record_id} (${state}) references missing object: ${storage_key}" >&2
      DB_OBJ_MISMATCHES=$((DB_OBJ_MISMATCHES + 1))
      continue
    fi
    verify_local_file "$obj_path" "${record_kind} ${record_id} (${storage_key})" "$expected_size" "$expected_sha" || continue
    if [[ "$record_kind" == "node" ]]; then
      RESTORED_NODES=$((RESTORED_NODES + 1))
    else
      RESTORED_VERSIONS=$((RESTORED_VERSIONS + 1))
      if [[ "$state" == "pinned_submission" ]]; then
        PINNED_VERIFIED=$((PINNED_VERIFIED + 1))
      fi
    fi
  done < "$DB_CHECKS_FILE"
fi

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
  "s3ManifestObjectsVerified": ${S3_MANIFEST_VERIFIED},
  "restoredActiveManagedNodes": ${RESTORED_NODES},
  "restoredVersionsVerified": ${RESTORED_VERSIONS},
  "pinnedSubmissionVersionsVerified": ${PINNED_VERIFIED},
  "s3VersionsVerified": ${S3_BLOBS_VERIFIED},
  "wgOssExternalVersionsVerified": ${WG_OSS_VERIFIED},
  "resourceLinksVerified": ${TOTAL_LINKS:-0},
  "orphanLinks": ${ORPHAN_LINKS:-0},
  "sha256Mismatches": 0
}
EOF
