#!/usr/bin/env bash
# SWHI System Nightly Backup, Isolated Restore Verification & Retention Script
# Performs disk-headroom preflight, backs up `swhi_system` + `swhi_files` (+ managed objects),
# verifies both dumps in blank isolated PostgreSQL databases, and prunes expired bundles.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<'EOF'
Usage: scripts/nightly-backup.sh [options]

Options:
  --pg-container <name>         PostgreSQL Docker container name (default: swhi-system-postgres-1)
  --pg-user <user>              PostgreSQL admin/migrator user inside container (default: swhi_migrator)
  --system-db <db>              Platform database name in container mode (default: swhi_system)
  --files-db <db>               Files database name in container mode (default: swhi_files)
  --system-database-url <url>   Direct PostgreSQL URL for swhi_system (non-container mode)
  --files-database-url <url>    Direct PostgreSQL URL for swhi_files (non-container mode)
  --admin-database-url <url>    Direct PostgreSQL admin maintenance URL (.../postgres)
  --managed-root <path>         Host path to POSIX SWHI-Managed directory (auto-detected from Docker volume/container if omitted)
  --files-volume <name>         Docker volume name when auto-detecting --managed-root (default: swhi-system_swhi_files_data_local)
  --files-container <name>      File API container fallback when volume path requires root (default: swhi-system-file-api-1)
  --output-dir <path>           Root directory for nightly backup runs (default: /var/backups/swhi-system)
  --retain-days <days>          Retention window in days for successful nightly-* directories (default: 14)
  --min-free-mb <mb>            Minimum free disk space in MiB required on --output-dir before running (default: 2048)
  --allow-unbundled-remote      Pass through to files-restore-verify.sh when remote S3 blobs are replicated externally
  -h, --help                    Show this help
EOF
}

PG_CONTAINER="${SWHI_BACKUP_PG_CONTAINER:-swhi-system-postgres-1}"
PG_USER="${SWHI_BACKUP_PG_USER:-swhi_migrator}"
SYSTEM_DB="${SWHI_BACKUP_SYSTEM_DB:-swhi_system}"
FILES_DB="${SWHI_BACKUP_FILES_DB:-swhi_files}"
SYSTEM_DB_URL="${SYSTEM_DATABASE_URL:-}"
FILES_DB_URL="${FILES_DATABASE_URL:-}"
ADMIN_DB_URL="${ADMIN_DATABASE_URL:-}"
MANAGED_ROOT="${FILE_MANAGED_ROOT:-}"
FILES_VOLUME="${SWHI_FILES_VOLUME:-swhi-system_swhi_files_data_local}"
FILES_CONTAINER="${SWHI_FILES_CONTAINER:-swhi-system-file-api-1}"
TEMP_MANAGED_STAGE=""
OUTPUT_DIR="${BACKUP_OUTPUT_DIR:-/var/backups/swhi-system}"
RETAIN_DAYS="${BACKUP_RETAIN_DAYS:-14}"
MIN_FREE_MB="${BACKUP_MIN_FREE_MB:-2048}"
ALLOW_UNBUNDLED_REMOTE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pg-container) PG_CONTAINER="$2"; shift 2 ;;
    --pg-user) PG_USER="$2"; shift 2 ;;
    --system-db) SYSTEM_DB="$2"; shift 2 ;;
    --files-db) FILES_DB="$2"; shift 2 ;;
    --system-database-url) SYSTEM_DB_URL="$2"; PG_CONTAINER=""; shift 2 ;;
    --files-database-url) FILES_DB_URL="$2"; PG_CONTAINER=""; shift 2 ;;
    --admin-database-url) ADMIN_DB_URL="$2"; PG_CONTAINER=""; shift 2 ;;
    --managed-root) MANAGED_ROOT="$2"; shift 2 ;;
    --files-volume) FILES_VOLUME="$2"; shift 2 ;;
    --files-container) FILES_CONTAINER="$2"; shift 2 ;;
    --output-dir) OUTPUT_DIR="$2"; shift 2 ;;
    --retain-days) RETAIN_DAYS="$2"; shift 2 ;;
    --min-free-mb) MIN_FREE_MB="$2"; shift 2 ;;
    --allow-unbundled-remote) ALLOW_UNBUNDLED_REMOTE=1; shift 1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if ! [[ "$RETAIN_DAYS" =~ ^[0-9]+$ ]] || ! [[ "$MIN_FREE_MB" =~ ^[0-9]+$ ]]; then
  echo "ERROR: --retain-days and --min-free-mb must be non-negative integers." >&2
  exit 2
fi

if [[ -z "$PG_CONTAINER" ]]; then
  if [[ -z "$SYSTEM_DB_URL" || -z "$FILES_DB_URL" || -z "$ADMIN_DB_URL" ]]; then
    echo "ERROR: Direct URL mode requires --system-database-url, --files-database-url, and --admin-database-url." >&2
    exit 2
  fi
fi

if [[ -z "$MANAGED_ROOT" ]]; then
  if command -v docker >/dev/null 2>&1; then
    VOL_MOUNT="$(docker volume inspect -f '{{ .Mountpoint }}' "$FILES_VOLUME" 2>/dev/null || true)"
    if [[ -n "$VOL_MOUNT" && -r "$VOL_MOUNT" && -d "$VOL_MOUNT/SWHI-Managed" ]]; then
      MANAGED_ROOT="$VOL_MOUNT/SWHI-Managed"
    elif docker inspect "$FILES_CONTAINER" >/dev/null 2>&1; then
      TEMP_MANAGED_STAGE="$(mktemp -d "${TMPDIR:-/tmp}/swhi-managed-stage.XXXXXX")"
      mkdir -p "$TEMP_MANAGED_STAGE/SWHI-Managed/objects"
      docker cp "${FILES_CONTAINER}:/data/swhi-files/SWHI-Managed/objects/." "$TEMP_MANAGED_STAGE/SWHI-Managed/objects/" 2>/dev/null || true
      MANAGED_ROOT="$TEMP_MANAGED_STAGE/SWHI-Managed"
    fi
  fi
fi

if [[ -z "$MANAGED_ROOT" || ! -d "$MANAGED_ROOT" ]]; then
  echo "ERROR: Could not resolve POSIX managed storage root (--managed-root). Checked volume: ${FILES_VOLUME}" >&2
  exit 2
fi

hash_file() {
  local target="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$target" | awk '{print $1}'
  else
    shasum -a 256 "$target" | awk '{print $1}'
  fi
}

mkdir -p "$OUTPUT_DIR"

# 1. Disk headroom preflight
read -r TOTAL_KB AVAIL_KB < <(df -Pk "$OUTPUT_DIR" | awk 'NR==2 {print $2, $4}')
AVAIL_MB=$(( AVAIL_KB / 1024 ))
FREE_PCT=100
if [[ "${TOTAL_KB:-0}" -gt 0 ]]; then
  FREE_PCT=$(( AVAIL_KB * 100 / TOTAL_KB ))
fi

if [[ "$AVAIL_MB" -lt "$MIN_FREE_MB" ]]; then
  echo "ERROR: Insufficient free disk space on ${OUTPUT_DIR}: ${AVAIL_MB} MiB available (< ${MIN_FREE_MB} MiB required)." >&2
  exit 1
fi
if [[ "$FREE_PCT" -lt 10 ]]; then
  echo "WARN: Low disk headroom on ${OUTPUT_DIR}: ${FREE_PCT}% (${AVAIL_MB} MiB) remaining." >&2
fi

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RUN_DIR="${OUTPUT_DIR%/}/nightly-${TIMESTAMP}"
mkdir -p "$RUN_DIR"

TEMP_SYS_DB="swhi_system_restore_verify_$(date -u +%Y%m%d%H%M%S)_$$"
TEMP_SYS_CREATED=0

run_admin_psql() {
  local sql="$1"
  if [[ -n "$PG_CONTAINER" ]]; then
    docker exec "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d postgres -c "$sql" >/dev/null
  else
    psql "$ADMIN_DB_URL" -v ON_ERROR_STOP=1 -c "$sql" >/dev/null
  fi
}

derive_db_url() {
  local target_db="$1"
  local base_url="${ADMIN_DB_URL%%\?*}"
  local query_part=""
  if [[ "$ADMIN_DB_URL" == *\?* ]]; then
    query_part="?${ADMIN_DB_URL#*\?}"
  fi
  printf '%s/%s%s\n' "${base_url%/*}" "$target_db" "$query_part"
}

run_sys_verify_query() {
  local sql="$1"
  if [[ -n "$PG_CONTAINER" ]]; then
    docker exec "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$TEMP_SYS_DB" -t -A -c "$sql"
  else
    psql "$(derive_db_url "$TEMP_SYS_DB")" -v ON_ERROR_STOP=1 -t -A -c "$sql"
  fi
}

cleanup_temp_sys_db() {
  if [[ "$TEMP_SYS_CREATED" -eq 1 ]]; then
    run_admin_psql "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEMP_SYS_DB}' AND pid <> pg_backend_pid();" || true
    run_admin_psql "DROP DATABASE IF EXISTS \"${TEMP_SYS_DB}\";" || true
    TEMP_SYS_CREATED=0
  fi
}

cleanup_on_exit() {
  cleanup_temp_sys_db
  if [[ -n "$TEMP_MANAGED_STAGE" && -d "$TEMP_MANAGED_STAGE" ]]; then
    rm -rf "$TEMP_MANAGED_STAGE" || true
  fi
}
trap cleanup_on_exit EXIT

echo "[nightly-backup] 1/4 Dumping & verifying platform database (${SYSTEM_DB})..."
SYS_DUMP="$RUN_DIR/system-db.dump"
if [[ -n "$PG_CONTAINER" ]]; then
  docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "$SYSTEM_DB" --format=custom --no-owner --no-privileges > "$SYS_DUMP"
else
  pg_dump "$SYSTEM_DB_URL" --format=custom --no-owner --no-privileges --file="$SYS_DUMP"
fi
SYS_DUMP_SHA256="$(hash_file "$SYS_DUMP")"
SYS_DUMP_BYTES="$(wc -c < "$SYS_DUMP" | tr -d '[:space:]')"

run_admin_psql "CREATE DATABASE \"${TEMP_SYS_DB}\";"
TEMP_SYS_CREATED=1

if [[ -n "$PG_CONTAINER" ]]; then
  docker exec -i "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$TEMP_SYS_DB" --no-owner --no-privileges --exit-on-error < "$SYS_DUMP"
else
  pg_restore --dbname="$(derive_db_url "$TEMP_SYS_DB")" --no-owner --no-privileges --exit-on-error "$SYS_DUMP"
fi

SYS_MIGRATIONS="$(run_sys_verify_query "SELECT count(*) FROM schema_migrations;" | tr -d '[:space:]')"
SYS_USERS="$(run_sys_verify_query "SELECT count(*) FROM users;" | tr -d '[:space:]')"
SYS_ENABLED_APPS="$(run_sys_verify_query "SELECT count(*) FROM apps WHERE enabled = true;" | tr -d '[:space:]')"
cleanup_temp_sys_db

echo "[nightly-backup] 2/4 Running consistent SWHI Files backup..."
FILES_BUNDLE="$RUN_DIR/files"
if [[ -n "$PG_CONTAINER" ]]; then
  bash "$SCRIPT_DIR/files-backup.sh" \
    --pg-container "$PG_CONTAINER" \
    --pg-user "$PG_USER" \
    --pg-db "$FILES_DB" \
    --managed-root "$MANAGED_ROOT" \
    --bundle-dir "$FILES_BUNDLE"
else
  bash "$SCRIPT_DIR/files-backup.sh" \
    --database-url "$FILES_DB_URL" \
    --managed-root "$MANAGED_ROOT" \
    --bundle-dir "$FILES_BUNDLE"
fi

echo "[nightly-backup] 3/4 Verifying SWHI Files backup in blank isolated database..."
VERIFY_EXTRA=()
if [[ "$ALLOW_UNBUNDLED_REMOTE" -eq 1 ]]; then
  VERIFY_EXTRA+=(--allow-unbundled-remote)
fi

FILES_VERIFY_LOG="$RUN_DIR/files-restore-verify.log"
FILES_VERIFY_JSON="$RUN_DIR/files-verify.json"
if [[ -n "$PG_CONTAINER" ]]; then
  bash "$SCRIPT_DIR/files-restore-verify.sh" \
    --bundle-dir "$FILES_BUNDLE" \
    --pg-container "$PG_CONTAINER" \
    --pg-user "$PG_USER" \
    ${VERIFY_EXTRA[@]+"${VERIFY_EXTRA[@]}"} | tee "$FILES_VERIFY_LOG"
else
  bash "$SCRIPT_DIR/files-restore-verify.sh" \
    --bundle-dir "$FILES_BUNDLE" \
    --admin-database-url "$ADMIN_DB_URL" \
    ${VERIFY_EXTRA[@]+"${VERIFY_EXTRA[@]}"} | tee "$FILES_VERIFY_LOG"
fi
sed -n '/^{$/,$p' "$FILES_VERIFY_LOG" > "$FILES_VERIFY_JSON"

SUMMARY_FILE="$RUN_DIR/nightly-summary.json"
cat > "$SUMMARY_FILE" <<EOF
{
  "status": "PASS",
  "createdAtUtc": "${TIMESTAMP}",
  "runDir": "${RUN_DIR}",
  "diskFreeMiB": ${AVAIL_MB},
  "diskFreePercent": ${FREE_PCT},
  "systemBackup": {
    "dumpFile": "system-db.dump",
    "dumpBytes": ${SYS_DUMP_BYTES},
    "dumpSha256": "${SYS_DUMP_SHA256}",
    "restoredMigrations": ${SYS_MIGRATIONS:-0},
    "restoredUsers": ${SYS_USERS:-0},
    "restoredEnabledApps": ${SYS_ENABLED_APPS:-0}
  },
  "filesVerification": $(cat "$FILES_VERIFY_JSON")
}
EOF

echo "[nightly-backup] 4/4 Applying retention policy (keep >= 3 latest runs, prune > ${RETAIN_DAYS} days)..."
PRUNED_COUNT=0
if [[ "$RETAIN_DAYS" -gt 0 ]]; then
  SUCCESSFUL_RUNS=()
  while IFS= read -r summary_path; do
    [[ -z "$summary_path" ]] && continue
    SUCCESSFUL_RUNS+=("$(dirname "$summary_path")")
  done < <(find "$OUTPUT_DIR" -mindepth 2 -maxdepth 2 -name "nightly-summary.json" | LC_ALL=C sort)

  TOTAL_RUNS="${#SUCCESSFUL_RUNS[@]}"
  if [[ "$TOTAL_RUNS" -gt 3 ]]; then
    MAX_PRUNE=$(( TOTAL_RUNS - 3 ))
    while IFS= read -r expired_dir; do
      [[ -z "$expired_dir" || "$expired_dir" == "$RUN_DIR" ]] && continue
      if [[ "$PRUNED_COUNT" -ge "$MAX_PRUNE" ]]; then
        break
      fi
      rm -rf "$expired_dir"
      PRUNED_COUNT=$(( PRUNED_COUNT + 1 ))
    done < <(find "$OUTPUT_DIR" -mindepth 1 -maxdepth 1 -type d -name "nightly-*" -mtime +"$RETAIN_DAYS" | LC_ALL=C sort)
  fi
fi

echo "[nightly-backup] PASS: ${RUN_DIR} (pruned=${PRUNED_COUNT}, free=${AVAIL_MB} MiB / ${FREE_PCT}%)"
cat "$SUMMARY_FILE"
