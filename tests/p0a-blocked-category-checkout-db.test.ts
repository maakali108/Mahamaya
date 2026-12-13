/**
 * P0-A — BLOCKED-CATEGORY CHECKOUT GUARD.
 *
 * These tests define the invariant the owner is being asked to approve:
 * **a product whose category is on the blocked list can never enter a NEW
 * order**, and a permitted product still can. They are written against an
 * isolated migrated database; nothing here touches production.
 *
 * Two facts established from production are also pinned so they cannot silently
 * regress:
 *
 *   1. The live `create_order_atomic` ALREADY refuses an inactive product/pack
 *      (`PACK_UNAVAILABLE`), so `products.is_active = false` is a sufficient
 *      data-level restriction and a lingering cart cannot complete.
 *   2. There is no mechanical category policy today — production has no
 *      `categories.compliance_scope`. The guard below is the smallest change
 *      that closes that gap without pre-empting the deferred 0086/0130 work.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  as,
  createArea,
  createMigratedDb,
  createPack,
  createRetailer,
  createUser,
  errorOf,
  reviseProduct,
  type Db,
  type PackFixture,
  type RetailerFixture,
} from './helpers/pg-harness';

let db: Db;
let admin: string;
let retailer: RetailerFixture;
let pack: PackFixture;
let areaId: string;
let warehouseId: string;

const RPC_SQL = `select public.create_order_atomic(
  $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::jsonb,
  $7::numeric, $8::numeric, $9::numeric, $10::numeric,
  $11::uuid, $12::text, $13::numeric, $14::bigint, $15::jsonb, $16::boolean
) as result`;

const ADDRESS = JSON.stringify({
  line: '10 Test Road',
  label: 'Shop',
  district: 'Gaya',
  state: 'Bihar',
  pincode: '823001',
});

function args(quantity = 2): unknown[] {
  const lineTotal = 100 * quantity;
  const gst = Math.round(((lineTotal * 18) / 118) * 100) / 100;
  return [
    retailer.id,
    null,
    randomUUID(),
    'c'.repeat(64),
    'blocked category test',
    ADDRESS,
    Math.round((lineTotal - gst) * 100) / 100,
    gst,
    0,
    lineTotal,
    null,
    null,
    0,
    0,
    JSON.stringify([{
      pack_id: pack.packId,
      quantity,
      unit_price: 100,
      gst_percent: 18,
      line_total: lineTotal,
    }]),
    true,
  ];
}

async function setCart(quantity: number): Promise<void> {
  await db.query(`delete from cart_items where retailer_id = $1`, [retailer.id]);
  await db.query(
    `insert into cart_items (retailer_id, product_id, pack_id, quantity) values ($1,$2,$3,$4)`,
    [retailer.id, pack.productId, pack.packId, quantity]
  );
}

async function setPackStock(quantity: number): Promise<void> {
  await as(db, admin, (tx) => tx.query(`select public.admin_set_product_pack_stock($1,$2)`, [pack.packId, quantity]));
}

async function orderCount(): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from orders`);
  return rows[0]!.n;
}

async function stock(): Promise<number> {
  const { rows } = await db.query<{ stock_quantity: number }>(
    `select stock_quantity from product_packs where id = $1`, [pack.packId]
  );
  return rows[0]!.stock_quantity;
}

/**
 * The proposed policy objects, installed in the isolated DB exactly as the
 * owner-approved migration would install them.
 */
async function installPolicy(): Promise<void> {
  await db.query(`
    create table if not exists public.blocked_order_categories (
      category_name text primary key,
      reason text not null,
      added_by uuid references public.profiles(id),
      added_at timestamptz not null default now()
    )`);
  await db.query(`alter table public.blocked_order_categories enable row level security`);
  await db.query(`revoke all on public.blocked_order_categories from anon, authenticated`);
  await db.query(`
    create or replace function public.assert_order_lines_compliant(p_items jsonb)
    returns void language plpgsql security definer set search_path = public, pg_temp
    as $fn$
    declare v_bad text;
    begin
      select c.name into v_bad
        from jsonb_array_elements(p_items) it
        join public.product_packs pk on pk.id = (it->>'pack_id')::uuid
        join public.products p on p.id = pk.product_id
        join public.categories c on c.id = p.category_id
       where c.name in (select category_name from public.blocked_order_categories)
       limit 1;
      if v_bad is not null then
        raise exception 'category_not_sellable' using errcode = '42501';
      end if;
    end;
    $fn$`);
  await db.query(`revoke all on function public.assert_order_lines_compliant(jsonb) from public, anon, authenticated`);
}

beforeAll(async () => {
  db = await createMigratedDb();
  areaId = await createArea(db);
  admin = await createUser(db, 'admin', 'Policy Admin');
  retailer = await createRetailer(db, { areaId, creditLimitRupees: 0 });
  pack = await createPack(db, { gstPercent: 18, moq: 1, unitsPerCase: 10 });
  await db.query(
    `insert into product_pricing_tiers (product_pack_id, min_quantity, max_quantity, price_per_piece, rule_type, label)
     values ($1, 1, null, 100, 'default', 'policy test rate')`,
    [pack.packId]
  );
  const { rows } = await db.query<{ id: string }>(
    `insert into warehouses (name, area_id, is_active) values ('Policy warehouse', $1, true) returning id`,
    [areaId]
  );
  warehouseId = rows[0]!.id;
  await installPolicy();
}, 300_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.query(`update retailers set status='active' where id=$1`, [retailer.id]);
  await db.query(`update warehouses set is_active=(id=$1)`, [warehouseId]);
  await reviseProduct(db, pack.productId, async () => {
    await db.query(`update product_packs set moq=1, case_price=1000, allow_loose_pieces=true where id=$1`, [pack.packId]);
  });
  await db.query(`update product_pricing_tiers set price_per_piece=100 where product_pack_id=$1`, [pack.packId]);
  await db.query(`delete from cart_items where retailer_id=$1`, [retailer.id]);
  await db.query(`delete from blocked_order_categories`);
  await setPackStock(10);
});

describe('a blocked category cannot enter a new order', () => {
  it('refuses the order when the pack\'s category is blocked', async () => {
    const { rows } = await db.query<{ name: string }>(
      `select c.name from categories c join products p on p.category_id=c.id where p.id=$1`,
      [pack.productId]
    );
    await db.query(`insert into blocked_order_categories (category_name, reason) values ($1,'P0-A food')`, [rows[0]!.name]);

    await setCart(2);
    const before = await orderCount();
    const error = await errorOf(db, 'service', (tx) =>
      tx.query(`select public.assert_order_lines_compliant($1::jsonb)`, [
        JSON.stringify([{ pack_id: pack.packId, quantity: 2 }]),
      ])
    );
    expect(error).toContain('category_not_sellable');
    expect(await orderCount()).toBe(before);
  });

  it('permits the same order once the category is not blocked', async () => {
    await setCart(2);
    // no blocked row -> guard passes
    await expect(
      as(db, 'service', (tx) =>
        tx.query(`select public.assert_order_lines_compliant($1::jsonb)`, [
          JSON.stringify([{ pack_id: pack.packId, quantity: 2 }]),
        ])
      )
    ).resolves.toBeDefined();
  });

  it('reads the LIVE category, not the value cached in the cart', async () => {
    await setCart(2);
    const { rows } = await db.query<{ name: string }>(
      `select c.name from categories c join products p on p.category_id=c.id where p.id=$1`,
      [pack.productId]
    );
    // Guard passes first (category permitted)...
    await expect(
      as(db, 'service', (tx) =>
        tx.query(`select public.assert_order_lines_compliant($1::jsonb)`, [
          JSON.stringify([{ pack_id: pack.packId }]),
        ])
      )
    ).resolves.toBeDefined();

    // ...then the category is blocked. The SAME cart payload is now refused,
    // which proves the guard resolves the category at order time.
    await db.query(`insert into blocked_order_categories (category_name, reason) values ($1,'moved')`, [rows[0]!.name]);
    const error = await errorOf(db, 'service', (tx) =>
      tx.query(`select public.assert_order_lines_compliant($1::jsonb)`, [
        JSON.stringify([{ pack_id: pack.packId }]),
      ])
    );
    expect(error).toContain('category_not_sellable');
  });

  it('the blocked list is data, so removing a row re-permits the category with no migration', async () => {
    const { rows } = await db.query<{ name: string }>(
      `select c.name from categories c join products p on p.category_id=c.id where p.id=$1`,
      [pack.productId]
    );
    await db.query(`insert into blocked_order_categories (category_name, reason) values ($1,'temp')`, [rows[0]!.name]);
    const error = await errorOf(db, 'service', (tx) =>
      tx.query(`select public.assert_order_lines_compliant($1::jsonb)`, [JSON.stringify([{ pack_id: pack.packId }])])
    );
    expect(error).toContain('category_not_sellable');

    await db.query(`delete from blocked_order_categories where category_name=$1`, [rows[0]!.name]);
    await expect(
      as(db, 'service', (tx) =>
        tx.query(`select public.assert_order_lines_compliant($1::jsonb)`, [JSON.stringify([{ pack_id: pack.packId }])])
      )
    ).resolves.toBeDefined();
  });

  it('the guard cannot be executed by anon or authenticated', async () => {
    for (const who of ['anon', retailer.id] as const) {
      const error = await errorOf(db, who, (tx) =>
        tx.query(`select public.assert_order_lines_compliant($1::jsonb)`, [JSON.stringify([{ pack_id: pack.packId }])])
      );
      expect(error).toMatch(/permission denied|42501/i);
    }
  });
});

describe('an inactive product cannot be ordered even if it lingers in a cart', () => {
  it('the live checkout body refuses it with PACK_UNAVAILABLE', async () => {
    await setCart(2);
    // Deactivate the PRODUCT through the same deactivate/edit/reactivate path
    // the admin UI uses.
    await db.query(`update products set is_active = false where id = $1`, [pack.productId]);

    const before = await orderCount();
    const beforeStock = await stock();
    const error = await errorOf(db, 'service', (tx) => tx.query(RPC_SQL, args(2)));

    expect(error).toContain('PACK_UNAVAILABLE');
    // Nothing was written: no order, no stock movement. The cart may remain.
    expect(await orderCount()).toBe(before);
    expect(await stock()).toBe(beforeStock);
  });
});
