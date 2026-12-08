CREATE TABLE fs_mount_scans (
  id uuid PRIMARY KEY,
  location_id text NOT NULL REFERENCES fs_locations(id),
  phase text NOT NULL CHECK (phase IN ('queued', 'scanning', 'indexing', 'complete', 'failed')),
  attempt integer NOT NULL DEFAULT 0,
  worker_id uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  root_identity text,
  scanned integer NOT NULL DEFAULT 0,
  indexed integer NOT NULL DEFAULT 0,
  missing integer NOT NULL DEFAULT 0,
  last_path text,
  error_code text
);

CREATE UNIQUE INDEX idx_fs_mount_scans_one_active
  ON fs_mount_scans (location_id) WHERE phase IN ('queued', 'scanning', 'indexing');

CREATE INDEX idx_fs_mount_scans_location
  ON fs_mount_scans (location_id, created_at DESC);

CREATE TABLE fs_mount_scan_entries (
  scan_id uuid NOT NULL REFERENCES fs_mount_scans(id) ON DELETE CASCADE,
  ordinal integer NOT NULL,
  entry jsonb NOT NULL,
  PRIMARY KEY (scan_id, ordinal)
);

ALTER TABLE fs_nodes ADD COLUMN mount_scan_id uuid;
