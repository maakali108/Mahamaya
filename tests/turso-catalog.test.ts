import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  client: null as unknown,
  verify: vi.fn(),
}));

vi.mock('@/lib/turso/core-client', () => ({
  getCoreTursoClient: () => h.client,
}));
vi.mock('@/lib/turso/supabase-auth', () => ({
  createSupabaseCoreAuthVerifier: () => h.verify,
}));

import { GET as categoriesGET } from '@/app/api/turso/v1/catalog/categories/route';
import { GET as brandsGET } from '@/app/api/turso/v1/catalog/brands/route';
import { loadTursoCatalogCategories } from '@/lib/turso/catalog';
import { createPendingRetailer } from '@/lib/turso/registration';

const coreMigration = await readFile(
  new URL('../turso/migrations/0001_core_identity.sql', import.meta.url),
  'utf8',
);
const catalogMigration = await readFile(
  new URL('../turso/migrations/0002_catalog_taxonomy.sql', import.meta.url),
  'utf8',
);

const RETAILER = '10000000-0000-4000-8000-000000000003';
const OTHER_RETAILER = '10000000-0000-4000-8000-000000000004';
const ADMIN = '10000000-0000-4000-8000-000000000002';
const PENDING = '10000000-0000-4000-8000-000000000005';
const AREA = '20000000-0000-4000-8000-000000000001';
const PARENT = '30000000-0000-4000-8000-000000000001';
const CHILD = '30000000-0000-4000-8000-000000000002';
const INACTIVE_CATEGORY = '30000000-0000-4000-8000-000000000003';
const BRAND = '40000000-0000-4000-8000-000000000001';
const INACTIVE_BRAND = '40000000-0000-4000-8000-000000000002';
const PRODUCT_ACTIVE = '50000000-0000-4000-8000-000000000001';
const PRODUCT_INACTIVE = '50000000-0000-4000-8000-000000000002';
const PRODUCT_CHILD = '50000000-0000-4000-8000-000000000003';

let client: Client;
let temporaryDirectory: string;

beforeEach(async () => {
  temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'mahamaya-catalog-'));
  client = createClient({ url: `file:${path.join(temporaryDirectory, 'test.db')}` });
  await client.execute('PRAGMA foreign_keys = ON');
  await client.executeMultiple(coreMigration);
  await client.executeMultiple(catalogMigration);
  h.client = client;
  h.verify.mockReset();
  h.verify.mockImplementation(async (token: string) => {
    const ids: Record<string, string> = {
      'retailer-token': RETAILER,
      'other-token': OTHER_RETAILER,
      'admin-token': ADMIN,
      'pending-token': PENDING,
    };
    const id = ids[token];
    return id ? { id, email: `${id}@example.test` } : null;
  });

  await client.executeMultiple(`
    INSERT INTO areas (id, name) VALUES ('${AREA}', 'Gaya');
    INSERT INTO profiles
      (supabase_user_id, email, phone, full_name, role, is_active)
    VALUES
      ('${RETAILER}', 'retailer@example.test', NULL, 'Retailer', 'RETAILER', 1),
      ('${OTHER_RETAILER}', 'other@example.test', NULL, 'Other', 'RETAILER', 1),
      ('${ADMIN}', 'admin@example.test', NULL, 'Admin', 'ADMIN', 1),
      ('${PENDING}', 'pending@example.test', NULL, 'Pending', 'RETAILER', 1);
    INSERT INTO retailer_profiles
      (supabase_user_id, shop_name, owner_name, state, district, city_village,
       pin_code, full_address, status, area_id)
    VALUES
      ('${RETAILER}', 'Shop', 'Owner', 'Bihar', 'Gaya', 'Gaya', '823001', 'Address', 'ACTIVE', '${AREA}'),
      ('${OTHER_RETAILER}', 'Other shop', 'Owner', 'Bihar', 'Gaya', 'Gaya', '823001', 'Address', 'ACTIVE', '${AREA}'),
      ('${PENDING}', 'Pending shop', 'Owner', 'Bihar', 'Gaya', 'Gaya', '823001', 'Address', 'PENDING', '${AREA}');
    INSERT INTO brands (id, name, is_active, is_featured, display_order)
    VALUES
      ('${BRAND}', 'Active brand', 1, 1, 2),
      ('${INACTIVE_BRAND}', 'Inactive brand', 0, 0, 1);
    INSERT INTO categories (id, name, parent_id, is_active, sort_order)
    VALUES
      ('${PARENT}', 'Parent', NULL, 1, 1),
      ('${CHILD}', 'Child', '${PARENT}', 1, 2),
      ('${INACTIVE_CATEGORY}', 'Inactive category', NULL, 0, 3);
    INSERT INTO products
      (id, name, unit, base_price_paise, category_id, brand_id, is_active)
    VALUES
      ('${PRODUCT_ACTIVE}', 'Active product', 'pcs', 12500, '${PARENT}', '${BRAND}', 1),
      ('${PRODUCT_INACTIVE}', 'Inactive product', 'pcs', 9900, '${PARENT}', '${BRAND}', 0),
      ('${PRODUCT_CHILD}', 'Child product', 'pcs', 7500, '${CHILD}', '${BRAND}', 1);
  `);
});

afterEach(async () => {
  client.close();
  await rm(temporaryDirectory, { recursive: true, force: true });
});

function request(token?: string, query = ''): Request {
  return new Request(`https://api.test/api/turso/v1/catalog/test${query}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

interface CatalogResponseBody {
  data?: {
    categories?: Array<{ id: string; name: string; productCount: number }>;
    brands?: Array<{
      id: string;
      name: string;
      productCount: number;
      isFeatured: boolean;
      displayOrder: number;
    }>;
  };
  error?: { code: string };
}

async function call(
  handler: (request: Request) => Promise<Response>,
  req: Request,
): Promise<{ status: number; body: CatalogResponseBody }> {
  const response = await handler(req);
  return { status: response.status, body: await response.json() };
}

describe('isolated Turso catalog APIs', () => {
  it('requires verified Auth identity and an active retailer', async () => {
    expect((await call(categoriesGET, request())).status).toBe(401);
    expect((await call(categoriesGET, request('bad-token'))).status).toBe(401);
    expect((await call(categoriesGET, request('admin-token'))).status).toBe(403);
    const pending = await call(categoriesGET, request('pending-token'));
    expect(pending.status).toBe(403);
    expect(pending.body.error!.code).toBe('retailer_pending_approval');
  });

  it('returns active categories with parent/child active-product rollups', async () => {
    const result = await call(categoriesGET, request('retailer-token'));
    expect(result.status).toBe(200);
    expect(result.body.data!.categories).toHaveLength(1);
    expect(result.body.data!.categories![0]).toMatchObject({
      id: PARENT,
      name: 'Parent',
      productCount: 2,
    });
    expect(result.body.data!.categories![0]!.id).not.toBe(CHILD);
  });

  it('returns active brands with exact counts and no inactive rows', async () => {
    const result = await call(brandsGET, request('retailer-token'));
    expect(result.status).toBe(200);
    expect(result.body.data!.brands).toHaveLength(1);
    expect(result.body.data!.brands![0]).toMatchObject({
      id: BRAND,
      name: 'Active brand',
      productCount: 2,
      isFeatured: true,
      displayOrder: 2,
    });
  });

  it('ignores client-supplied retailer/role parameters and reloads access state', async () => {
    const withInjectedQuery = await call(
      categoriesGET,
      request('retailer-token', '?retailerId=other&role=SUPER_ADMIN'),
    );
    expect(withInjectedQuery.status).toBe(200);
    expect(withInjectedQuery.body.data!.categories![0]!.id).toBe(PARENT);

    await client.execute({
      sql: 'UPDATE profiles SET is_active = 0 WHERE supabase_user_id = ?',
      args: [RETAILER],
    });
    const deactivated = await call(categoriesGET, request('retailer-token'));
    expect(deactivated.status).toBe(403);
    expect(deactivated.body.data).toBeUndefined();
  });

  it('denies direct repository reads for an inactive retailer', async () => {
    await client.execute({
      sql: "UPDATE retailer_profiles SET status = 'SUSPENDED' WHERE supabase_user_id = ?",
      args: [RETAILER],
    });
    expect(await loadTursoCatalogCategories(client, RETAILER)).toEqual([]);
    expect(await loadTursoCatalogCategories(client, OTHER_RETAILER)).toHaveLength(1);
  });
});

describe('catalog migration constraints and registration area', () => {
  it('enforces foreign keys and trimmed case-insensitive category uniqueness', async () => {
    await expect(
      client.execute({
        sql: 'INSERT INTO categories (id, name) VALUES (?, ?)',
        args: ['30000000-0000-4000-8000-000000000099', '  parent  '],
      }),
    ).rejects.toThrow();
    await expect(
      client.execute({
        sql: 'INSERT INTO products (id, name, unit, base_price_paise, category_id) VALUES (?, ?, ?, ?, ?)',
        args: ['50000000-0000-4000-8000-000000000099', 'Bad', 'pcs', 100, 'missing-category'],
      }),
    ).rejects.toThrow();
    expect((await client.execute('PRAGMA foreign_key_check')).rows).toEqual([]);
  });

  it('enforces UUID-shaped IDs and integer-paise storage', async () => {
    await expect(
      client.execute({
        sql: 'INSERT INTO areas (id, name) VALUES (?, ?)',
        args: ['not-a-uuid', 'Invalid'],
      }),
    ).rejects.toThrow();
    await expect(
      client.execute({
        sql: 'INSERT INTO products (id, name, unit, base_price_paise) VALUES (?, ?, ?, ?)',
        args: ['50000000-0000-4000-8000-000000000999', 'Fractional', 'pcs', 1.5],
      }),
    ).rejects.toThrow();
  });

  it('rejects an unknown area without leaving a profile or retailer row', async () => {
    const input = {
      fullName: 'Test Owner',
      shopName: 'Test Shop',
      areaId: '20000000-0000-4000-8000-000000000999',
      phone: '9876543210',
      email: 'new@example.test',
      password: 'not-stored',
      state: 'Bihar',
      district: 'Gaya',
      cityVillage: 'Gaya',
      pinCode: '823001',
      fullAddress: '12 Test Road',
    };
    await expect(createPendingRetailer(client, 'new-auth-user', input)).rejects.toThrow('INVALID_AREA');
    expect((await client.execute('SELECT COUNT(*) AS count FROM profiles')).rows[0]?.count).toBe(4);
    expect((await client.execute('SELECT COUNT(*) AS count FROM retailer_profiles')).rows[0]?.count).toBe(3);
  });
});
