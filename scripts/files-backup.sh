#!/usr/bin/env bash
# SWHI Files Consistent Backup Script (FS-33)
# Captures PostgreSQL `swhi_files` custom dump + `SWHI-Managed` immutable objects + SHA-256 manifests.
# Supports both local PostgreSQL client tools (pg_dump/psql) and Docker-hosted PostgreSQL via --pg-container.

set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/files-backup.sh [options]

Options:
  --database-url <url>      PostgreSQL connection URL for swhi_files (env: FILES_DATABASE_URL / DATABASE_URL)
  --pg-container <name>     Run pg_dump/psql inside the named Docker container (env: FILES_PG_CONTAINER)
  --pg-user <user>          PostgreSQL user when using --pg-container (env: FILES_PG_USER, default: postgres)
  --pg-db <db>              PostgreSQL database name when using --pg-container (env: FILES_PG_DB, default: swhi_files)
  --managed-root <path>     Path to SWHI-Managed storage directory (env: FILE_MANAGED_ROOT)
  --output-dir <path>       Parent directory for backup bundles (env: BACKUP_OUTPUT_DIR, default: ./backups)
  --bundle-dir <path>       Exact output directory path for this backup bundle (overrides --output-dir)
  -h, --help                Show this help
EOF
}

DATABASE_URL="${FILES_DATABASE_URL:-${DATABASE_URL:-}}"
PG_CONTAINER="${FILES_PG_CONTAINER:-}"
PG_USER="${FILES_PG_USER:-postgres}"
PG_DB="${FILES_PG_DB:-swhi_files}"
MANAGED_ROOT="${FILE_MANAGED_ROOT:-}"
OUTPUT_DIR="${BACKUP_OUTPUT_DIR:-./backups}"
BUNDLE_DIR=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --database-url) DATABASE_URL="$2"; shift 2 ;;
    --pg-container) PG_CONTAINER="$2"; shift 2 ;;
    --pg-user) PG_USER="$2"; shift 2 ;;
    --pg-db) PG_DB="$2"; shift 2 ;;
    --managed-root) MANAGED_ROOT="$2"; shift 2 ;;
    --output-dir) OUTPUT_DIR="$2"; shift 2 ;;
    --bundle-dir) BUNDLE_DIR="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ -z "$MANAGED_ROOT" ]]; then
  echo "ERROR: --managed-root or FILE_MANAGED_ROOT is required." >&2
  exit 2
fi
if [[ ! -d "$MANAGED_ROOT" ]]; then
  echo "ERROR: Managed storage root does not exist: $MANAGED_ROOT" >&2
  exit 2
fi
if [[ -z "$PG_CONTAINER" && -z "$DATABASE_URL" ]]; then
  echo "ERROR: Either --database-url (FILES_DATABASE_URL) or --pg-container (FILES_PG_CONTAINER) is required." >&2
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

run_psql_query() {
  local sql="$1"
  if [[ -n "$PG_CONTAINER" ]]; then
    docker exec "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -t -A -F $'\t' -c "$sql"
  else
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A -F $'\t' -c "$sql"
  fi
}

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
if [[ -z "$BUNDLE_DIR" ]]; then
  BUNDLE_DIR="${OUTPUT_DIR%/}/files-backup-${TIMESTAMP}"
fi
mkdir -p "$BUNDLE_DIR"

echo "[files-backup] Starting consistent backup into: $BUNDLE_DIR"

# 1. Dump PostgreSQL swhi_files database first (consistent snapshot)
DUMP_FILE="$BUNDLE_DIR/db.dump"
if [[ -n "$PG_CONTAINER" ]]; then
  docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" --format=custom --no-owner --no-privileges > "$DUMP_FILE"
else
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file="$DUMP_FILE"
fi
DB_DUMP_SHA256="$(hash_file "$DUMP_FILE")"
DB_DUMP_BYTES="$(wc -c < "$DUMP_FILE" | tr -d '[:space:]')"

# 2. Export DB version & node SHA-256 inventory for cross-check
VERSIONS_MANIFEST="$BUNDLE_DIR/versions-manifest.tsv"
run_psql_query "
  SELECT 'node', n.id::text, COALESCE(n.storage_key, ''), COALESCE(n.sha256, ''), n.size_bytes::text, n.status
  FROM fs_nodes n
  JOIN fs_locations l ON l.id = n.location_id
  WHERE l.adapter_kind = 'managed_posix' AND n.kind = 'file' AND n.storage_key IS NOT NULL
  UNION ALL
  SELECT 'version', v.id::text, v.storage_key, COALESCE(v.sha256, ''), v.size_bytes::text, v.retention_state
  FROM fs_file_versions v
  ORDER BY 1, 2;
" > "$VERSIONS_MANIFEST"

PINNED_COUNT="$(run_psql_query "SELECT count(*) FROM fs_file_versions WHERE retention_state = 'pinned_submission';" | tr -d '[:space:]')"
LINK_COUNT="$(run_psql_query "SELECT count(*) FROM fs_resource_links;" | tr -d '[:space:]')"

# 3. Archive immutable physical objects under SWHI-Managed/objects and build deterministic SHA-256 manifest
OBJECTS_ARCHIVE="$BUNDLE_DIR/objects.tar.gz"
OBJECTS_MANIFEST="$BUNDLE_DIR/objects.sha256"
: > "$OBJECTS_MANIFEST"

if [[ -d "$MANAGED_ROOT/objects" ]]; then
  (
    cd "$MANAGED_ROOT"
    find objects -type f | LC_ALL=C sort | while IFS= read -r relpath; do
      digest="$(hash_file "$relpath")"
      printf '%s  %s\n' "$digest" "$relpath"
    done
  ) > "$OBJECTS_MANIFEST"
  tar -C "$MANAGED_ROOT" -czf "$OBJECTS_ARCHIVE" objects
else
  mkdir -p "$BUNDLE_DIR/.empty-objects/objects"
  tar -C "$BUNDLE_DIR/.empty-objects" -czf "$OBJECTS_ARCHIVE" objects
  rm -rf "$BUNDLE_DIR/.empty-objects"
fi

OBJECTS_ARCHIVE_SHA256="$(hash_file "$OBJECTS_ARCHIVE")"
OBJECTS_MANIFEST_SHA256="$(hash_file "$OBJECTS_MANIFEST")"
OBJECT_COUNT="$(wc -l < "$OBJECTS_MANIFEST" | tr -d '[:space:]')"

# 4. Write top-level bundle metadata & integrity manifest
META_FILE="$BUNDLE_DIR/backup-meta.json"
cat > "$META_FILE" <<EOF
{
  "formatVersion": 1,
  "createdAtUtc": "${TIMESTAMP}",
  "managedRoot": "${MANAGED_ROOT}",
  "dbDumpFile": "db.dump",
  "dbDumpBytes": ${DB_DUMP_BYTES},
  "dbDumpSha256": "${DB_DUMP_SHA256}",
  "objectsArchiveFile": "objects.tar.gz",
  "objectsArchiveSha256": "${OBJECTS_ARCHIVE_SHA256}",
  "objectsManifestFile": "objects.sha256",
  "objectsManifestSha256": "${OBJECTS_MANIFEST_SHA256}",
  "objectCount": ${OBJECT_COUNT},
  "pinnedSubmissionVersions": ${PINNED_COUNT:-0},
  "resourceLinks": ${LINK_COUNT:-0}
}
EOF

echo "[files-backup] Backup completed successfully:"
echo "  bundle:   $BUNDLE_DIR"
echo "  db.dump:  ${DB_DUMP_BYTES} bytes (sha256=${DB_DUMP_SHA256})"
echo "  objects:  ${OBJECT_COUNT} files (archive sha256=${OBJECTS_ARCHIVE_SHA256})"
echo "  pinned:   ${PINNED_COUNT:-0} pinned submission versions, ${LINK_COUNT:-0} resource links"
