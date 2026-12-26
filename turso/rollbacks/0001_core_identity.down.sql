-- REVIEW ONLY — MAHAMAYA core identity rollback.
--
-- Do not execute automatically. A production rollback requires separate owner
-- confirmation and a backup. This script is intended for the initial empty
-- core schema only. It deliberately refuses to discard any application or
-- administrative state. Run inside a transaction; the migration runner's
-- transaction/rollback behavior must be used by the operator.

PRAGMA foreign_keys = ON;

-- Ensure the ledger row exists so the guard below can use a primary-key
-- violation as a portable SQLite/libSQL abort mechanism. If any guarded state
-- exists, this INSERT attempts to reuse the existing version and aborts the
-- transaction. If no guarded state exists, the SELECT returns no row.
INSERT OR IGNORE INTO schema_migrations (version) VALUES ('0001_core_identity.sql');

INSERT INTO schema_migrations (version)
SELECT '0001_core_identity.sql'
WHERE EXISTS (
        SELECT 1 FROM schema_migrations WHERE version = '0001_core_identity.sql'
      )
  AND (
        (SELECT COUNT(*) FROM profiles) > 0
     OR (SELECT COUNT(*) FROM retailer_profiles) > 0
     OR (SELECT COUNT(*) FROM retailer_approval_events) > 0
     OR (SELECT COUNT(*) FROM audit_logs) > 0
     OR (SELECT COUNT(*) FROM user_permission_overrides) > 0
     OR (SELECT COUNT(*) FROM bootstrap_allowlist) > 0
     OR (SELECT COUNT(*) FROM permissions) > 0
     OR (SELECT COUNT(*) FROM role_permissions) > 0
     OR (SELECT COUNT(*) FROM app_roles) <> 6
     OR (SELECT COUNT(*) FROM schema_migrations
         WHERE version <> '0001_core_identity.sql') > 0
  );

-- Drop only after the guard succeeded. Order respects foreign keys.
DROP TABLE IF EXISTS bootstrap_allowlist;
DROP TABLE IF EXISTS retailer_approval_events;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS user_permission_overrides;
DROP TABLE IF EXISTS retailer_profiles;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS profiles;
DROP TABLE IF EXISTS permissions;
DROP TABLE IF EXISTS app_roles;
DROP TABLE IF EXISTS schema_migrations;
