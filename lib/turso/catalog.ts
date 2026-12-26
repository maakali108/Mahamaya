import 'server-only';

/**
 * Catalog helpers split into two explicit boundaries:
 * - the legacy, optional search-suggestion cache below;
 * - authoritative Turso taxonomy reads, which are never cached.
 * Neither boundary accepts a client-supplied role or retailer identity.
 */

import type { Client } from '@libsql/client';

import {
  toMobileBrands,
  toMobileCategories,
  type MobileBrandRow,
  type MobileCatalogBrand,
  type MobileCatalogCategory,
  type MobileCategoryRow,
} from '@/lib/mobile/catalog';
import { cacheInvalidateNamespace, cached } from './cache';

/** Suggestions change rarely; five minutes of staleness is invisible to users. */
const SEARCH_SUGGESTIONS_TTL_SECONDS = 300;

/**
 * Read-through cache for the existing catalog-wide search suggestions.
 * The key is the normalized query only because this payload has no
 * per-retailer prices, favorites, credit, or other private data.
 */
export async function cachedSearchSuggestions<T>(
  normalisedQuery: string,
  loader: () => Promise<T>,
): Promise<T> {
  return cached('search-suggestions', normalisedQuery, loader, SEARCH_SUGGESTIONS_TTL_SECONDS);
}

/** Invalidate cached suggestions after a bulk catalog change. */
export async function invalidateSearchSuggestions(): Promise<void> {
  await cacheInvalidateNamespace('search-suggestions');
}

/**
 * Active-retailer authorization is repeated in every business query. The HTTP
 * identity helper is not a substitute for this predicate: repository callers
 * must not be able to read a catalog after a profile is deactivated or a shop
 * is suspended between requests.
 */
const ACTIVE_RETAILER_EXISTS = `EXISTS (
  SELECT 1
  FROM profiles caller_profile
  JOIN retailer_profiles caller_retailer
    ON caller_retailer.supabase_user_id = caller_profile.supabase_user_id
  WHERE caller_profile.supabase_user_id = ?
    AND caller_profile.role = 'RETAILER'
    AND caller_profile.is_active = 1
    AND caller_retailer.status = 'ACTIVE'
)`;

interface CategoryCountRow extends MobileCategoryRow {
  product_count: number;
}

interface BrandCountRow extends MobileBrandRow {
  product_count: number;
}

function directCounts<T extends { id: string; product_count: number }>(rows: T[]): Map<string, number> {
  return new Map(rows.map((row) => [row.id, Number(row.product_count)]));
}

/** Read active categories and exact direct active-product counts from Turso. */
export async function loadTursoCatalogCategories(
  client: Client,
  supabaseUserId: string,
): Promise<MobileCatalogCategory[]> {
  const result = await client.execute({
    sql: `SELECT c.id, c.name, c.image_url, c.parent_id,
                 (SELECT COUNT(*)
                  FROM products p
                  WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
          FROM categories c
          WHERE c.is_active = 1
            AND ${ACTIVE_RETAILER_EXISTS}
          ORDER BY c.sort_order, c.id`,
    args: [supabaseUserId],
  });
  const rows = result.rows as unknown as CategoryCountRow[];
  return toMobileCategories(rows, directCounts(rows));
}

/** Read active brands and exact direct active-product counts from Turso. */
export async function loadTursoCatalogBrands(
  client: Client,
  supabaseUserId: string,
): Promise<MobileCatalogBrand[]> {
  const result = await client.execute({
    sql: `SELECT b.id, b.name, b.logo_url, b.cover_url, b.description,
                 b.is_featured, b.display_order, b.promo_headline, b.promo_body,
                 b.promo_cta_label, b.promo_link_url,
                 (SELECT COUNT(*)
                  FROM products p
                  WHERE p.brand_id = b.id AND p.is_active = 1) AS product_count
          FROM brands b
          WHERE b.is_active = 1
            AND ${ACTIVE_RETAILER_EXISTS}
          ORDER BY b.name, b.id`,
    args: [supabaseUserId],
  });
  const rows = result.rows as unknown as BrandCountRow[];
  return toMobileBrands(rows, directCounts(rows));
}
