-- Catalog master data for the isolated Turso catalog replacement.
--
-- IDs are TEXT because the existing Turso identity uses the verified Auth user
-- ID as TEXT. Real Auth/UUID values remain valid; no client-supplied role or
-- retailer ID is accepted by the API. Money is stored as integer paise, never
-- as a floating-point rupee value. This migration creates schema only: it does
-- not import business rows or create a public Super Admin.

PRAGMA foreign_keys = ON;

CREATE TABLE areas (
  id TEXT PRIMARY KEY CHECK (
    length(id) = 36
    AND id GLOB '????????-????-????-????-????????????'
    AND id NOT GLOB '*[^0-9A-Fa-f-]*'
  ),
  name TEXT NOT NULL UNIQUE,
  district TEXT NOT NULL DEFAULT 'Gaya',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE brands (
  id TEXT PRIMARY KEY CHECK (
    length(id) = 36
    AND id GLOB '????????-????-????-????-????????????'
    AND id NOT GLOB '*[^0-9A-Fa-f-]*'
  ),
  name TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  description TEXT,
  cover_url TEXT,
  is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
  display_order INTEGER NOT NULL DEFAULT 0,
  promo_headline TEXT,
  promo_body TEXT,
  promo_cta_label TEXT,
  promo_link_url TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE categories (
  id TEXT PRIMARY KEY CHECK (
    length(id) = 36
    AND id GLOB '????????-????-????-????-????????????'
    AND id NOT GLOB '*[^0-9A-Fa-f-]*'
  ),
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES categories(id),
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  compliance_scope TEXT NOT NULL DEFAULT 'unapproved' CHECK (
    compliance_scope IN ('cosmetics', 'fmcg', 'food_blocked', 'unapproved')
  ),
  compliance_scope_reason TEXT,
  compliance_scope_reviewed_by TEXT REFERENCES profiles(supabase_user_id),
  compliance_scope_reviewed_at TEXT,
  UNIQUE (name, parent_id),
  CHECK (
    compliance_scope_reason IS NULL OR
    (length(trim(compliance_scope_reason)) >= 3 AND length(trim(compliance_scope_reason)) <= 1000)
  )
) STRICT;

-- The legacy schema also has a case-insensitive, trimmed unique index. SQLite
-- treats NULL values as distinct in an ordinary UNIQUE constraint, so coalesce
-- the parent key for the root-category case as well.
CREATE UNIQUE INDEX categories_name_parent_ci_uq
  ON categories(lower(trim(name)), COALESCE(parent_id, ''));
CREATE INDEX idx_categories_parent_sort ON categories(parent_id, sort_order);

CREATE TABLE products (
  id TEXT PRIMARY KEY CHECK (
    length(id) = 36
    AND id GLOB '????????-????-????-????-????????????'
    AND id NOT GLOB '*[^0-9A-Fa-f-]*'
  ),
  sku_code TEXT UNIQUE,
  name TEXT NOT NULL,
  brand_id TEXT REFERENCES brands(id),
  category_id TEXT REFERENCES categories(id),
  unit TEXT NOT NULL,
  units_per_case INTEGER NOT NULL DEFAULT 1,
  base_price_paise INTEGER NOT NULL,
  cost_price_paise INTEGER,
  gst_percent REAL NOT NULL DEFAULT 0,
  hsn_code TEXT,
  lead_time_days INTEGER NOT NULL DEFAULT 2,
  is_new_launch INTEGER NOT NULL DEFAULT 0 CHECK (is_new_launch IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by TEXT REFERENCES profiles(supabase_user_id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  barcode TEXT,
  min_stock INTEGER NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  max_stock INTEGER NOT NULL DEFAULT 0 CHECK (max_stock >= 0),
  regulatory_classification TEXT NOT NULL DEFAULT 'unclassified' CHECK (
    regulatory_classification IN ('cosmetics', 'non_food_fmcg', 'food_blocked', 'unclassified')
  ),
  regulatory_classification_reason TEXT,
  regulatory_classification_reviewed_by TEXT REFERENCES profiles(supabase_user_id),
  regulatory_classification_reviewed_at TEXT,
  compliance_revision INTEGER NOT NULL DEFAULT 1 CHECK (compliance_revision >= 1),
  description TEXT,
  CHECK (description IS NULL OR length(trim(description)) <= 2000),
  CHECK (
    regulatory_classification_reason IS NULL OR
    (length(trim(regulatory_classification_reason)) >= 3 AND
     length(trim(regulatory_classification_reason)) <= 1000)
  )
) STRICT;

CREATE UNIQUE INDEX idx_products_barcode ON products(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX idx_products_brand_id ON products(brand_id);
CREATE INDEX idx_products_category_id ON products(category_id);
CREATE INDEX idx_products_is_active ON products(is_active);
CREATE INDEX idx_products_created_at_desc ON products(created_at DESC);
CREATE INDEX idx_products_updated_at_desc ON products(updated_at DESC);
CREATE INDEX idx_products_base_price ON products(base_price_paise);
CREATE INDEX idx_products_gst_percent ON products(gst_percent);
CREATE INDEX idx_products_hsn_code ON products(hsn_code) WHERE hsn_code IS NOT NULL;

-- Complete the retailer relationship needed by registration and catalog
-- pricing. These are nullable for existing pending rows and for non-retailers;
-- registration validates an active area before inserting.
ALTER TABLE retailer_profiles
  ADD COLUMN area_id TEXT REFERENCES areas(id);
ALTER TABLE retailer_profiles
  ADD COLUMN assigned_salesman_id TEXT REFERENCES profiles(supabase_user_id);
CREATE INDEX idx_retailer_profiles_area ON retailer_profiles(area_id);
CREATE INDEX idx_retailer_profiles_salesman ON retailer_profiles(assigned_salesman_id);
