#!/usr/bin/env bash
# SWHI Files Consistent Backup Script (FS-33 / ADR-034)
# Captures PostgreSQL `swhi_files` custom dump + `fs_blobs` / version manifests +
# POSIX `SWHI-Managed/objects` and optional S3 bucket mirror (`mc mirror` or pre-mirrored directory).

set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/files-backup.sh [options]

Options:
  --database-url <url>      PostgreSQL connection URL for swhi_files (env: FILES_DATABASE_URL / DATABASE_URL)
  --pg-container <name>     Run pg_dump/psql inside the named Docker container (env: FILES_PG_CONTAINER)
  --pg-user <user>          PostgreSQL user when using --pg-container (env: FILES_PG_USER, default: postgres)
  --pg-db <db>              PostgreSQL database name when using --pg-container (env: FILES_PG_DB, default: swhi_files)
  --managed-root <path>     Path to POSIX SWHI-Managed storage directory (env: FILE_MANAGED_ROOT)
  --s3-mirror-dir <path>    Path to local directory containing mirrored S3 bucket `objects/` (env: FILE_S3_MIRROR_DIR)
  --s3-mc-source <target>   Optional `mc` alias/bucket (e.g. `swhi/swhi-files`) to mirror `objects/` via `mc mirror`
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
S3_MIRROR_DIR="${FILE_S3_MIRROR_DIR:-}"
S3_MC_SOURCE="${FILE_S3_MC_SOURCE:-}"
OUTPUT_DIR="${BACKUP_OUTPUT_DIR:-./backups}"
BUNDLE_DIR=""
TEMP_MC_DIR=""

cleanup_tmp() {
  if [[ -n "$TEMP_MC_DIR" && -d "$TEMP_MC_DIR" ]]; then
    rm -rf "$TEMP_MC_DIR" || true
  fi
}
trap cleanup_tmp EXIT

while [[ $# -gt 0 ]]; do
  case "$1" in
    --database-url) DATABASE_URL="$2"; shift 2 ;;
    --pg-container) PG_CONTAINER="$2"; shift 2 ;;
    --pg-user) PG_USER="$2"; shift 2 ;;
    --pg-db) PG_DB="$2"; shift 2 ;;
    --managed-root) MANAGED_ROOT="$2"; shift 2 ;;
    --s3-mirror-dir) S3_MIRROR_DIR="$2"; shift 2 ;;
    --s3-mc-source) S3_MC_SOURCE="$2"; shift 2 ;;
    --output-dir) OUTPUT_DIR="$2"; shift 2 ;;
    --bundle-dir) BUNDLE_DIR="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ -z "$MANAGED_ROOT" && -z "$S3_MIRROR_DIR" && -z "$S3_MC_SOURCE" ]]; then
  echo "ERROR: At least one of --managed-root, --s3-mirror-dir, or --s3-mc-source is required." >&2
  exit 2
fi
if [[ -n "$MANAGED_ROOT" && ! -d "$MANAGED_ROOT" ]]; then
  echo "ERROR: Managed storage root does not exist: $MANAGED_ROOT" >&2
  exit 2
fi
if [[ -n "$S3_MIRROR_DIR" && ! -d "$S3_MIRROR_DIR" ]]; then
  echo "ERROR: S3 mirror directory does not exist: $S3_MIRROR_DIR" >&2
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

archive_objects_tree() {
  local root_dir="$1"
  local archive_out="$2"
  local manifest_out="$3"
  : > "$manifest_out"

  if [[ -n "$root_dir" && -d "$root_dir/objects" ]]; then
    (
      cd "$root_dir"
      find objects -type f | LC_ALL=C sort | while IFS= read -r relpath; do
        digest="$(hash_file "$relpath")"
        printf '%s  %s\n' "$digest" "$relpath"
      done
    ) > "$manifest_out"
    tar -C "$root_dir" -czf "$archive_out" objects
  else
    local empty_stage
    empty_stage="$(mktemp -d "${TMPDIR:-/tmp}/swhi-empty-obj.XXXXXX")"
    mkdir -p "$empty_stage/objects"
    tar -C "$empty_stage" -czf "$archive_out" objects
    rm -rf "$empty_stage"
  fi
}

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
if [[ -z "$BUNDLE_DIR" ]]; then
  BUNDLE_DIR="${OUTPUT_DIR%/}/files-backup-${TIMESTAMP}"
fi
mkdir -p "$BUNDLE_DIR"

echo "[files-backup] Starting consistent backup into: $BUNDLE_DIR"

# 1. Dump PostgreSQL swhi_files database first (consistent snapshot before archiving immutable blobs)
DUMP_FILE="$BUNDLE_DIR/db.dump"
if [[ -n "$PG_CONTAINER" ]]; then
  docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" --format=custom --no-owner --no-privileges > "$DUMP_FILE"
else
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file="$DUMP_FILE"
fi
DB_DUMP_SHA256="$(hash_file "$DUMP_FILE")"
DB_DUMP_BYTES="$(wc -c < "$DUMP_FILE" | tr -d '[:space:]')"

# 2. Export DB version, node, and blob registry manifests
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

HAS_BLOBS_TABLE="$(run_psql_query "SELECT CASE WHEN to_regclass('public.fs_blobs') IS NOT NULL THEN '1' ELSE '0' END;" | tr -d '[:space:]')"
BLOBS_COUNT=0
if [[ "$HAS_BLOBS_TABLE" == "1" ]]; then
  BLOBS_MANIFEST="$BUNDLE_DIR/blobs-manifest.tsv"
  run_psql_query "
    SELECT b.id::text,
           COALESCE(sb.kind, 'unlocated'),
           COALESCE(sb.identity_key, ''),
           b.storage_key,
           COALESCE(b.sha256, ''),
           b.size_bytes::text,
           b.state,
           CASE WHEN EXISTS (SELECT 1 FROM fs_blob_external_refs x WHERE x.blob_id = b.id) THEN '1' ELSE '0' END
    FROM fs_blobs b
    LEFT JOIN fs_storage_backends sb ON sb.id = b.backend_id
    ORDER BY b.id;
  " > "$BLOBS_MANIFEST"
  BLOBS_COUNT="$(wc -l < "$BLOBS_MANIFEST" | tr -d '[:space:]')"
fi

PINNED_COUNT="$(run_psql_query "SELECT count(*) FROM fs_file_versions WHERE retention_state = 'pinned_submission';" | tr -d '[:space:]')"
LINK_COUNT="$(run_psql_query "SELECT count(*) FROM fs_resource_links;" | tr -d '[:space:]')"

# 3. Archive POSIX immutable objects (or empty archive placeholder when running S3-only)
OBJECTS_ARCHIVE="$BUNDLE_DIR/objects.tar.gz"
OBJECTS_MANIFEST="$BUNDLE_DIR/objects.sha256"
archive_objects_tree "$MANAGED_ROOT" "$OBJECTS_ARCHIVE" "$OBJECTS_MANIFEST"

OBJECTS_ARCHIVE_SHA256="$(hash_file "$OBJECTS_ARCHIVE")"
OBJECTS_MANIFEST_SHA256="$(hash_file "$OBJECTS_MANIFEST")"
OBJECT_COUNT="$(wc -l < "$OBJECTS_MANIFEST" | tr -d '[:space:]')"

# 4. Optional S3 bucket mirror & archive (`--s3-mc-source` or `--s3-mirror-dir`)
if [[ -n "$S3_MC_SOURCE" ]]; then
  if ! command -v mc >/dev/null 2>&1; then
    echo "ERROR: --s3-mc-source specified, but 'mc' CLI is not installed in PATH." >&2
    exit 2
  fi
  TEMP_MC_DIR="$(mktemp -d "${TMPDIR:-/tmp}/swhi-s3-mc-mirror.XXXXXX")"
  mkdir -p "$TEMP_MC_DIR/objects"
  echo "[files-backup] Mirroring S3 objects from ${S3_MC_SOURCE%/}/objects ..."
  mc mirror --overwrite "${S3_MC_SOURCE%/}/objects" "$TEMP_MC_DIR/objects"
  S3_MIRROR_DIR="$TEMP_MC_DIR"
fi

S3_ARCHIVE_JSON=""
S3_OBJECT_COUNT=0
if [[ -n "$S3_MIRROR_DIR" ]]; then
  S3_OBJECTS_ARCHIVE="$BUNDLE_DIR/s3-objects.tar.gz"
  S3_OBJECTS_MANIFEST="$BUNDLE_DIR/s3-objects.sha256"
  archive_objects_tree "$S3_MIRROR_DIR" "$S3_OBJECTS_ARCHIVE" "$S3_OBJECTS_MANIFEST"
  S3_ARCHIVE_SHA256="$(hash_file "$S3_OBJECTS_ARCHIVE")"
  S3_MANIFEST_SHA256="$(hash_file "$S3_OBJECTS_MANIFEST")"
  S3_OBJECT_COUNT="$(wc -l < "$S3_OBJECTS_MANIFEST" | tr -d '[:space:]')"
  S3_ARCHIVE_JSON="  \"s3ObjectsArchiveFile\": \"s3-objects.tar.gz\",
  \"s3ObjectsArchiveSha256\": \"${S3_ARCHIVE_SHA256}\",
  \"s3ObjectsManifestFile\": \"s3-objects.sha256\",
  \"s3ObjectsManifestSha256\": \"${S3_MANIFEST_SHA256}\",
  \"s3ObjectCount\": ${S3_OBJECT_COUNT},"
fi

# 5. Write top-level bundle metadata & integrity manifest
META_FILE="$BUNDLE_DIR/backup-meta.json"
cat > "$META_FILE" <<EOF
{
  "formatVersion": 2,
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
${S3_ARCHIVE_JSON}
  "blobRegistryRows": ${BLOBS_COUNT},
  "pinnedSubmissionVersions": ${PINNED_COUNT:-0},
  "resourceLinks": ${LINK_COUNT:-0}
}
EOF

echo "[files-backup] Backup completed successfully:"
echo "  bundle:     $BUNDLE_DIR"
echo "  db.dump:    ${DB_DUMP_BYTES} bytes (sha256=${DB_DUMP_SHA256})"
echo "  posix objs: ${OBJECT_COUNT} files (archive sha256=${OBJECTS_ARCHIVE_SHA256})"
echo "  s3 objs:    ${S3_OBJECT_COUNT} files"
echo "  blobs/pin:  ${BLOBS_COUNT} blob rows, ${PINNED_COUNT:-0} pinned versions, ${LINK_COUNT:-0} resource links"
