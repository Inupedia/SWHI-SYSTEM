CREATE TABLE directory_departments (
  auth_realm text NOT NULL,
  dept_id text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  parent_id text,
  PRIMARY KEY (auth_realm, dept_id),
  FOREIGN KEY (auth_realm, parent_id) REFERENCES directory_departments (auth_realm, dept_id)
);

ALTER TABLE users ADD COLUMN dept_id text,
  ADD FOREIGN KEY (auth_realm, dept_id) REFERENCES directory_departments (auth_realm, dept_id);

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'swhi_app') THEN
    GRANT SELECT ON directory_departments TO swhi_app;
  END IF;
END $$;
