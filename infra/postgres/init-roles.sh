#!/bin/sh
set -eu

# Dynamically initialize least-privilege runtime DB role (swhi_app) from env — no hardcoded passwords
APP_USER="${POSTGRES_APP_USER:-swhi_app}"
APP_PASS="${POSTGRES_APP_PASSWORD:?POSTGRES_APP_PASSWORD is required}"
MIGRATOR_USER="${POSTGRES_USER:-swhi_migrator}"
DB_NAME="${POSTGRES_DB:-swhi_system}"

psql -v ON_ERROR_STOP=1 --username "$MIGRATOR_USER" --dbname "$DB_NAME" \
  -v app_user="$APP_USER" \
  -v app_pass="$APP_PASS" \
  -v migrator_user="$MIGRATOR_USER" \
  -v db_name="$DB_NAME" <<'EOSQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', :'app_user', :'app_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user')\gexec

SELECT format('ALTER ROLE %I WITH PASSWORD %L', :'app_user', :'app_pass')\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'app_user')\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'app_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'migrator_user', :'app_user')\gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'migrator_user', :'app_user')\gexec
EOSQL
