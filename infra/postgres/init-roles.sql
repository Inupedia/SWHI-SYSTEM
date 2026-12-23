-- Create least-privilege runtime database role separate from migrator owner role (ADR-005, ADR-010)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swhi_app') THEN
    CREATE ROLE swhi_app LOGIN PASSWORD 'swhi_dev_app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE swhi_system TO swhi_app;
GRANT USAGE ON SCHEMA public TO swhi_app;
ALTER DEFAULT PRIVILEGES FOR ROLE swhi_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO swhi_app;
ALTER DEFAULT PRIVILEGES FOR ROLE swhi_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO swhi_app;

-- Create dedicated isolated test database (P0-01: destructive tests NEVER touch dev/prod DB)
SELECT 'CREATE DATABASE swhi_system_test OWNER swhi_migrator'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'swhi_system_test')\gexec

GRANT CONNECT ON DATABASE swhi_system_test TO swhi_app;

\connect swhi_system_test
GRANT USAGE ON SCHEMA public TO swhi_app;
ALTER DEFAULT PRIVILEGES FOR ROLE swhi_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO swhi_app;
ALTER DEFAULT PRIVILEGES FOR ROLE swhi_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO swhi_app;
