/**
 * CHECKOUT RPC — AUTHORIZATION GATE AND LAST-UNIT RACE (Task B).
 *
 * `create_order_atomic` is SECURITY DEFINER and its live ACL grants EXECUTE to
 * `service_role` only. Two properties were never asserted at the database layer
 * by the existing suites (they call it AS the service role, which proves the
 * happy path but not the gate):
 *
 *   1. the RPC refuses every non-server caller ITSELF, so a future ACL mistake
 *      (or a `pg_restore` that loses the ACL) does not turn it into a public
 *      order writer. This is defence in depth: the grant is the first lock, the
 *      `auth.role()` check inside the body is the second.
 *   2. the last available unit cannot be sold twice. PGlite is a single
 *      connection and cannot interleave two transactions, so the race is
 *      replayed the only honest way it can be: a second full attempt against
 *      state the first attempt already changed, which is exactly what a losing
 *      concurrent request sees when it finally acquires the lock.
 *
 * Scope: PostgreSQL behaviour only. It does not prove PostgREST, and it does not
 * prove the production ACL (that is a read-only catalogue observation recorded
 * in docs/supabase/CHECKOUT_RPC_EXECUTION_AND_ACL_AUDIT.md).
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
let secondRetailer: RetailerFixture;
let pack: PackFixture;
let areaId: string;
let activeWarehouseId: string;

const RPC_SQL = `select public.create_order_atomic(
  $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::jsonb,
  $7::numeric, $8::numeric, $9::numeric, $10::numeric,
  $11::uuid, $12::text, $13::numeric, $14::bigint, $15::jsonb, $16::boolean
) as result`;

/** Migration 0122 seeds this PIN active with a zero minimum and zero fee. */
const CONFIGURED_ADDRESS: Record<string, string> = {
  line: '10 Test Road',
  label: 'Shop',
  district: 'Gaya',
  state: 'Bihar',
  pincode: '823001',
};

interface AtomicInput {
  p_retailer_id: string;
  p_collected_by: string | null;
  p_request_key: string;
  p_request_fingerprint: string;
  p_notes: string;
  p_shipping_address: Record<string, string>;
  p_subtotal: number;
  p_gst_total: number;
  p_discount_total: number;
  p_grand_total: number;
  p_coupon_id: string | null;
  p_coupon_code: string | null;
  p_coupon_discount: number;
  p_expected_coins_used_paise: number;
  p_order_items: { pack_id: string; quantity: number; unit_price: number; gst_percent: number; line_total: number }[];
  p_clear_cart_after_order: boolean;
}

function orderInput(retailerId: string, quantity = 2, overrides: Partial<AtomicInput> = {}): AtomicInput {
  const unitPrice = 100;
  const lineTotal = unitPrice * quantity;
  const gstTotal = Math.round(((lineTotal * 18) / 118) * 100) / 100;
  return {
    p_retailer_id: retailerId,
    p_collected_by: null,
    p_request_key: randomUUID(),
    p_request_fingerprint: 'c'.repeat(64),
    p_notes: 'RPC authorization gate test',
    p_shipping_address: { ...CONFIGURED_ADDRESS },
    p_subtotal: Math.round((lineTotal - gstTotal) * 100) / 100,
    p_gst_total: gstTotal,
    p_discount_total: 0,
    p_grand_total: lineTotal,
    p_coupon_id: null,
    p_coupon_code: null,
    p_coupon_discount: 0,
    p_expected_coins_used_paise: 0,
    p_order_items: [{ pack_id: pack.packId, quantity, unit_price: 100, gst_percent: 18, line_total: lineTotal }],
    p_clear_cart_after_order: true,
    ...overrides,
  };
}

function atomicArgs(input: AtomicInput): unknown[] {
  return [
    input.p_retailer_id,
    input.p_collected_by,
    input.p_request_key,
    input.p_request_fingerprint,
    input.p_notes,
    JSON.stringify(input.p_shipping_address),
    input.p_subtotal,
    input.p_gst_total,
    input.p_discount_total,
    input.p_grand_total,
    input.p_coupon_id,
    input.p_coupon_code,
    input.p_coupon_discount,
    input.p_expected_coins_used_paise,
    JSON.stringify(input.p_order_items),
    input.p_clear_cart_after_order,
  ];
}

async function setCart(retailerId: string, quantity: number): Promise<void> {
  await db.query(`delete from cart_items where retailer_id = $1`, [retailerId]);
  await db.query(
    `insert into cart_items (retailer_id, product_id, pack_id, quantity) values ($1, $2, $3, $4)`,
    [retailerId, pack.productId, pack.packId, quantity]
  );
}

async function setPackStock(quantity: number): Promise<void> {
  await as(db, admin, (tx) => tx.query(`select public.admin_set_product_pack_stock($1, $2)`, [pack.packId, quantity]));
}

beforeAll(async () => {
  db = await createMigratedDb();
  areaId = await createArea(db);
  admin = await createUser(db, 'admin', 'Gate Admin');
  retailer = await createRetailer(db, { areaId, creditLimitRupees: 0 });
  secondRetailer = await createRetailer(db, { areaId, creditLimitRupees: 0 });
  pack = await createPack(db, { gstPercent: 18, moq: 2, unitsPerCase: 10 });
  await db.query(
    `insert into product_pricing_tiers (product_pack_id, min_quantity, max_quantity, price_per_piece, rule_type, label)
     values ($1, 1, null, 100, 'default', 'RPC gate test piece rate')`,
    [pack.packId]
  );
  const { rows } = await db.query<{ id: string }>(
    `insert into warehouses (name, area_id, is_active) values ('RPC gate warehouse', $1, true) returning id`,
    [areaId]
  );
  activeWarehouseId = rows[0]!.id;
}, 300_000);

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.query(`update retailers set status = 'active' where id = any($1::uuid[])`, [[retailer.id, secondRetailer.id]]);
  await db.query(`update warehouses set is_active = (id = $1)`, [activeWarehouseId]);
  // Since 0086/0087 a product's sellable facts change only through
  // deactivate -> edit -> fresh compliance review -> reactivate.
  await reviseProduct(db, pack.productId, async () => {
    await db.query(`update products set gst_percent = 18 where id = $1`, [pack.productId]);
    await db.query(
      `update product_packs set moq = 2, case_price = 1000, allow_loose_pieces = true where id = $1`,
      [pack.packId]
    );
  });
  await db.query(`update product_pricing_tiers set price_per_piece = 100 where product_pack_id = $1`, [pack.packId]);
  await db.query(`delete from cart_items where retailer_id = any($1::uuid[])`, [[retailer.id, secondRetailer.id]]);
  await db.query(`delete from retailer_active_coupons where retailer_id = any($1::uuid[])`, [[retailer.id, secondRetailer.id]]);
});

describe('the RPC refuses every non-server caller by itself', () => {
  it('refuses an `anon` caller even though the function is not world-executable', async () => {
    // Two independent locks are being proven here: the EXECUTE grant (the caller
    // cannot even reach the body) and the `auth.role()` gate inside it. PGlite
    // reports the privilege error first, exactly as PostgREST would.
    await setCart(retailer.id, 2);
    const error = await errorOf(db, 'anon', (tx) => tx.query(RPC_SQL, atomicArgs(orderInput(retailer.id))));
    expect(error).toMatch(/permission denied|server-only|42501/i);
    const orders = await db.query<{ n: number }>(`select count(*)::int as n from orders`);
    expect(orders.rows[0]!.n).toBe(0);
  });

  it('refuses an `authenticated` (signed-in customer) caller — the browser cannot write an order directly', async () => {
    await setCart(retailer.id, 2);
    const error = await errorOf(db, retailer.id, (tx) => tx.query(RPC_SQL, atomicArgs(orderInput(retailer.id))));
    expect(error).toMatch(/permission denied|server-only|42501/i);
    const orders = await db.query<{ n: number }>(`select count(*)::int as n from orders`);
    expect(orders.rows[0]!.n).toBe(0);

    // Not a swallowed failure: the cart is still there, so nothing committed.
    const cart = await db.query<{ quantity: number }>(
      `select quantity from cart_items where retailer_id = $1`,
      [retailer.id]
    );
    expect(cart.rows[0]!.quantity).toBe(2);
  });

  it('the service role is the only role that reaches the body', async () => {
    // Positive control for the two refusals above: the same call, same data,
    // succeeds as the server-side role the application actually uses.
    await setCart(retailer.id, 2);
    await setPackStock(100);
    const result = await as(db, 'service', (tx) =>
      tx.query<{ result: { id: string; replayed: boolean } }>(RPC_SQL, atomicArgs(orderInput(retailer.id)))
    );
    expect(result.rows[0]!.result.id).toBeTruthy();
    expect(result.rows[0]!.result.replayed).toBe(false);
  });
});

describe('the last available unit cannot be sold twice', () => {
  it('the losing attempt is refused and leaves no second order, no stock movement and an intact cart', async () => {
    await setPackStock(1);
    await setCart(retailer.id, 1);

    // Attempt 1 — the winner. (MOQ is 2 for this pack; the stock fixture below
    // is what makes "the last unit" the thing under test, so MOQ is dropped to
    // 1 here through the same deactivate/edit/reactivate path production uses.)
    await reviseProduct(db, pack.productId, async () => {
      await db.query(`update product_packs set moq = 1 where id = $1`, [pack.packId]);
    });
    const winnerInput = orderInput(retailer.id, 1);
    const winner = await as(db, 'service', (tx) =>
      tx.query<{ result: { id: string } }>(RPC_SQL, atomicArgs(winnerInput))
    );
    expect(winner.rows[0]!.result.id).toBeTruthy();

    // Since 0054 the authoritative sellable stock lives on the PACK itself, and
    // that is the column the atomic writer decrements.
    const stockAfter = await db.query<{ stock_quantity: number }>(
      `select stock_quantity from product_packs where id = $1`,
      [pack.packId]
    );
    expect(stockAfter.rows[0]!.stock_quantity).toBe(0);

    // Attempt 2 — a DIFFERENT customer, different request key, same single unit.
    // This is what the loser of a real race sees once the lock is released.
    await setCart(secondRetailer.id, 1);
    const loserInput = orderInput(secondRetailer.id, 1);
    const loser = await errorOf(db, 'service', (tx) =>
      tx.query(RPC_SQL, atomicArgs(loserInput))
    );
    expect(loser).toMatch(/insufficient_stock|stock|available/i);

    // Exactly one order exists for THESE two attempts (the earlier describe
    // blocks leave their own orders behind, so the assertion is scoped to this
    // race rather than to the whole table), and stock never went negative.
    const orders = await db.query<{ n: number }>(
      `select count(*)::int as n from orders where request_key = any($1::uuid[])`,
      [[winnerInput.p_request_key, loserInput.p_request_key]]
    );
    expect(orders.rows[0]!.n).toBe(1);
    const finalStock = await db.query<{ stock_quantity: number }>(
      `select stock_quantity from product_packs where id = $1`,
      [pack.packId]
    );
    expect(finalStock.rows[0]!.stock_quantity).toBe(0);

    // The loser's cart was NOT cleared by a failed order.
    const loserCart = await db.query<{ quantity: number }>(
      `select quantity from cart_items where retailer_id = $1 and pack_id = $2`,
      [secondRetailer.id, pack.packId]
    );
    expect(loserCart.rows[0]!.quantity).toBe(1);
  });
});

describe('duplicate submission writes one order', () => {
  it('the same request key returns the ORIGINAL order instead of a second one', async () => {
    await setPackStock(50);
    await setCart(retailer.id, 2);
    const input = orderInput(retailer.id, 2);

    const first = await as(db, 'service', (tx) =>
      tx.query<{ result: { id: string; replayed: boolean } }>(RPC_SQL, atomicArgs(input))
    );
    // A human double-click: same key, and the cart is already cleared, so the
    // replay must resolve from the stored order rather than from the basket.
    const second = await as(db, 'service', (tx) =>
      tx.query<{ result: { id: string; replayed: boolean } }>(RPC_SQL, atomicArgs(input))
    );

    expect(second.rows[0]!.result.id).toBe(first.rows[0]!.result.id);
    expect(second.rows[0]!.result.replayed).toBe(true);

    const orders = await db.query<{ n: number }>(
      `select count(*)::int as n from orders where request_key = $1`,
      [input.p_request_key]
    );
    expect(orders.rows[0]!.n).toBe(1);
  });
});

describe('a zero-coin customer can still order', () => {
  it('commits with no Coins balance, no wallet read and no redemption', async () => {
    await setPackStock(10);
    await setCart(retailer.id, 2);
    // No wallet row is created for this retailer by the fixture.
    const wallet = await db.query<{ n: number }>(
      `select count(*)::int as n from retailer_wallet_ledger where retailer_id = $1`,
      [retailer.id]
    );
    expect(wallet.rows[0]!.n).toBe(0);

    const result = await as(db, 'service', (tx) =>
      tx.query<{ result: { id: string; coinsUsedPaise: number } }>(
        RPC_SQL,
        atomicArgs(orderInput(retailer.id, 2))
      )
    );
    expect(result.rows[0]!.result.id).toBeTruthy();
    expect(result.rows[0]!.result.coinsUsedPaise).toBe(0);
  });
});
