-- MAHAMAYA core identity and authorization schema for Turso/libSQL.
--
-- This migration is intentionally additive and contains no business records.
-- The six role rows are reference configuration required by the specification;
-- users, customers, products, orders, and transactions are not seeded.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS app_roles (
  code TEXT PRIMARY KEY CHECK (
    code IN ('SUPER_ADMIN', 'ADMIN', 'STAFF', 'SALESMAN', 'CA', 'RETAILER')
  ),
  label TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO app_roles (code, label) VALUES
  ('SUPER_ADMIN', 'Super Admin'),
  ('ADMIN', 'Admin'),
  ('STAFF', 'Staff'),
  ('SALESMAN', 'Salesman'),
  ('CA', 'CA (Chartered Accountant)'),
  ('RETAILER', 'Retailer / Customer')
ON CONFLICT(code) DO NOTHING;

CREATE TABLE IF NOT EXISTS profiles (
  supabase_user_id TEXT PRIMARY KEY,
  email TEXT UNIQUE COLLATE NOCASE,
  phone TEXT UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL REFERENCES app_roles(code),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS permissions (
  code TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  security_critical INTEGER NOT NULL DEFAULT 0 CHECK (security_critical IN (0, 1))
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_code TEXT NOT NULL REFERENCES app_roles(code),
  permission_code TEXT NOT NULL REFERENCES permissions(code),
  PRIMARY KEY (role_code, permission_code)
);

CREATE TABLE IF NOT EXISTS user_permission_overrides (
  supabase_user_id TEXT NOT NULL REFERENCES profiles(supabase_user_id),
  permission_code TEXT NOT NULL REFERENCES permissions(code),
  effect TEXT NOT NULL CHECK (effect IN ('GRANT', 'REVOKE')),
  updated_by TEXT NOT NULL REFERENCES profiles(supabase_user_id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (supabase_user_id, permission_code)
);

CREATE TABLE IF NOT EXISTS retailer_profiles (
  supabase_user_id TEXT PRIMARY KEY REFERENCES profiles(supabase_user_id),
  shop_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  gst_number TEXT,
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  city_village TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  full_address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED')
  ),
  reviewed_by TEXT REFERENCES profiles(supabase_user_id),
  review_reason TEXT,
  approved_at TEXT,
  rejected_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS retailer_approval_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supabase_user_id TEXT NOT NULL REFERENCES retailer_profiles(supabase_user_id),
  actor_id TEXT NOT NULL REFERENCES profiles(supabase_user_id),
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED')),
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT REFERENCES profiles(supabase_user_id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  reason TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Audit records are evidence, not an editable application table.
CREATE TRIGGER IF NOT EXISTS audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs are append-only');
END;

CREATE TRIGGER IF NOT EXISTS audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs are append-only');
END;

-- Owner provisioning is a separate server-only operation. This table never
-- stores a password, Auth token, or Turso credential.
CREATE TABLE IF NOT EXISTS bootstrap_allowlist (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  consumed_at TEXT,
  consumed_profile_id TEXT REFERENCES profiles(supabase_user_id)
);

CREATE INDEX IF NOT EXISTS idx_profiles_role_active
  ON profiles(role, is_active);
CREATE INDEX IF NOT EXISTS idx_retailer_profiles_status
  ON retailer_profiles(status, created_at);
CREATE INDEX IF NOT EXISTS idx_approval_events_retailer
  ON retailer_approval_events(supabase_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
  ON audit_logs(actor_id, created_at);

-- The business role catalog is reference data, not an editable account table.
-- The CHECK constraint limits codes; these triggers keep all six approved rows
-- intact. Owner-driven schema changes require a reviewed new migration.
CREATE TRIGGER IF NOT EXISTS app_roles_no_update
BEFORE UPDATE ON app_roles
BEGIN
  SELECT RAISE(ABORT, 'app_roles are reference-only');
END;

CREATE TRIGGER IF NOT EXISTS app_roles_no_delete
BEFORE DELETE ON app_roles
BEGIN
  SELECT RAISE(ABORT, 'app_roles are reference-only');
END;
