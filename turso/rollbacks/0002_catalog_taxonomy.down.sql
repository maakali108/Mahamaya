-- REVIEW ONLY — catalog taxonomy rollback.
--
-- Do not execute automatically. A production rollback requires an owner-approved
-- backup and confirmation. This script refuses to discard catalog rows or any
-- retailer area/assignment relationship. It is intended only for an empty,
-- newly created catalog schema; later migrations must be rolled back first.

PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO schema_migrations (version) VALUES ('0002_catalog_taxonomy.sql');

INSERT INTO schema_migrations (version)
SELECT '0002_catalog_taxonomy.sql'
WHERE EXISTS (
        SELECT 1 FROM schema_migrations WHERE version = '0002_catalog_taxonomy.sql'
      )
  AND (
        (SELECT COUNT(*) FROM areas) > 0
     OR (SELECT COUNT(*) FROM brands) > 0
     OR (SELECT COUNT(*) FROM categories) > 0
     OR (SELECT COUNT(*) FROM products) > 0
     OR EXISTS (SELECT 1 FROM retailer_profiles WHERE area_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM retailer_profiles WHERE assigned_salesman_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM schema_migrations WHERE version > '0002_catalog_taxonomy.sql')
  );

DROP INDEX IF EXISTS idx_retailer_profiles_salesman;
DROP INDEX IF EXISTS idx_retailer_profiles_area;
DROP INDEX IF EXISTS idx_products_hsn_code;
DROP INDEX IF EXISTS idx_products_gst_percent;
DROP INDEX IF EXISTS idx_products_base_price;
DROP INDEX IF EXISTS idx_products_updated_at_desc;
DROP INDEX IF EXISTS idx_products_created_at_desc;
DROP INDEX IF EXISTS idx_products_is_active;
DROP INDEX IF EXISTS idx_products_category_id;
DROP INDEX IF EXISTS idx_products_brand_id;
DROP INDEX IF EXISTS idx_products_barcode;
DROP INDEX IF EXISTS idx_categories_parent_sort;
DROP INDEX IF EXISTS categories_name_parent_ci_uq;

ALTER TABLE retailer_profiles DROP COLUMN assigned_salesman_id;
ALTER TABLE retailer_profiles DROP COLUMN area_id;

DROP TABLE products;
DROP TABLE categories;
DROP TABLE brands;
DROP TABLE areas;
