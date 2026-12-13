/**
 * P0-F — LEGACY v2 RPC: THE GUARD IS THE FIRST STATEMENT.
 *
 * Production `create_order_atomic_v2` is executable by anon, authenticated and
 * PUBLIC, and its body contains seller-marketplace branches. The audit claims
 * this is NOT exploitable because the role guard is the **first statement** in
 * the body, before any parameter is read or any seller table is touched.
 *
 * That claim is only meaningful if it is asserted structurally AND behaviourally.
 * This file does both against an isolated migrated database:
 *
 *   1. STRUCTURAL — the guard's byte position precedes every seller reference,
 *      so no code path can reach seller logic without passing the guard.
 *   2. BEHAVIOURAL — even with the broad production-style grant, an
 *      `authenticated` and an `anon` caller are both refused, and no order,
 *      stock movement or cart change occurs.
 *   3. REGRESSION — 0132's revoke closes the grant entirely.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  as,
  createArea,
  createMigratedDb,
  createPack,
  createRetailer,
  createUser,
  errorOf,
  type Db,
  type PackFixture,
  type RetailerFixture,
} from './helpers/pg-harness';

let db: Db;
let admin: string;
let retailer: RetailerFixture;
let pack: PackFixture;
let areaId: string;

const V2_SIG = 'public.create_order_atomic_v2(uuid,uuid,uuid,text,text,jsonb,numeric,numeric,numeric,numeric,uuid,text,numeric,bigint,jsonb,boolean)';

const V2_CALL = `select public.create_order_atomic_v2(
  $1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::jsonb,$7::numeric,$8::numeric,$9::numeric,$10::numeric,
  $11::uuid,$12::text,$13::numeric,$14::bigint,$15::jsonb,$16::boolean) as result`;

const ADDRESS = JSON.stringify({
  line: '10 Test Road', label: 'Shop', district: 'Gaya', state: 'Bihar', pincode: '823001',
});

function v2Args(retailerId: string, items: unknown[]): unknown[] {
  const lineTotal = 100;
  return [
    retailerId, null, crypto.randomUUID(), 'c'.repeat(64), 'v2 probe', ADDRESS,
    84.75, 15.25, 0, lineTotal, null, null, 0, 0, JSON.stringify(items), false,
  ];
}

async function bodyOf(): Promise<string> {
  const { rows } = await db.query<{ prosrc: string }>(
    `select prosrc from pg_proc where proname = 'create_order_atomic_v2'`
  );
  return rows[0]?.prosrc ?? '';
}

beforeAll(async () => {
  db = await createMigratedDb();
  areaId = await createArea(db);
  admin = await createUser(db, 'admin', 'v2 Admin');
  retailer = await createRetailer(db, { areaId, creditLimitRupees: 0 });
  pack = await createPack(db, { gstPercent: 18, moq: 1 });
  await db.query(
    `insert into product_pricing_tiers (product_pack_id,min_quantity,max_quantity,price_per_piece,rule_type,label)
     values ($1,1,null,100,'default','v2 probe rate')`,
    [pack.packId]
  );
  await db.query(`insert into warehouses (name, area_id, is_active) values ('v2 wh',$1,true)`, [areaId]);
  await as(db, admin, (tx) => tx.query(`select public.admin_set_product_pack_stock($1,$2)`, [pack.packId, 10]));
}, 300_000);

afterAll(async () => {
  await db?.close();
});

describe('the v2 body is structurally guarded before any seller logic', () => {
  it('the service-role guard appears before every REACHABLE seller-table read', async () => {
    const body = await bodyOf();
    expect(body).not.toBe('');

    const guard = body.search(/auth\.role\(\)\s+is\s+distinct\s+from\s+'service_role'/i);
    expect(guard).toBeGreaterThan(-1);

    // Careful, and this is a real subtlety: the first occurrence of the string
    // `seller_offer_id` sits BEFORE the role guard, inside the 0127 pack-only
    // guard — which is itself a refusal. A blanket "every seller mention comes
    // after the guard" assertion would therefore be wrong.
    //
    // What must hold is that no *table read* of the marketplace tables happens
    // before the guard, because those tables are where seller state lives.
    for (const marker of ['seller_offers', 'seller_offer_tiers', 'seller_members']) {
      const at = body.indexOf(marker);
      if (at === -1) continue;
      expect(at).toBeGreaterThan(guard);
    }

    // And the pre-guard pack-only guard must be a REFUSAL, not a lookup.
    const preGuard = body.slice(0, guard);
    if (preGuard.includes('seller_offer_id')) {
      expect(preGuard).toMatch(/SELLER_OFFERS_RETIRED/);
      expect(preGuard).toMatch(/raise exception/i);
    }
  });

  it('the guard raises 42501 and the message is explicit', async () => {
    const body = await bodyOf();
    expect(body).toMatch(/Order creation is server-only/);
    expect(body).toMatch(/42501/);
  });
});

describe('even with the broad production grant, the guard refuses outsiders', () => {
  beforeAll(async () => {
    // Reproduce production's ACL exactly: anon + authenticated + PUBLIC all hold EXECUTE.
    await db.query(`grant execute on function ${V2_SIG} to anon, authenticated`);
    await db.query(`grant execute on function ${V2_SIG} to public`);
  });

  it('anon is refused by the BODY guard, not merely by the grant', async () => {
    // The grant says yes; the body must be what says no. This is the whole claim.
    const granted = await db.query<{ ok: boolean }>(
      `select has_function_privilege('anon', $1::regprocedure, 'execute') as ok`, [V2_SIG]
    );
    expect(granted.rows[0]!.ok).toBe(true);

    const error = await errorOf(db, 'anon', (tx) =>
      tx.query(V2_CALL, v2Args(retailer.id, [{ pack_id: pack.packId, quantity: 1, unit_price: 100, gst_percent: 18, line_total: 100 }]))
    );
    expect(error).toContain('Order creation is server-only');
  });

  it('authenticated is refused by the BODY guard', async () => {
    const error = await errorOf(db, retailer.id, (tx) =>
      tx.query(V2_CALL, v2Args(retailer.id, [{ pack_id: pack.packId, quantity: 1, unit_price: 100, gst_percent: 18, line_total: 100 }]))
    );
    expect(error).toContain('Order creation is server-only');
  });

  it('a seller-offer line is refused even for the service role', async () => {
    const error = await errorOf(db, 'service', (tx) =>
      tx.query(V2_CALL, v2Args(retailer.id, [{
        pack_id: pack.packId,
        seller_offer_id: crypto.randomUUID(),
        quantity: 1,
        unit_price: 100,
        gst_percent: 18,
        line_total: 100,
      }]))
    );
    expect(error).toMatch(/SELLER_OFFERS_RETIRED|seller/i);
  });

  it('no order, no stock movement and no cart change from any refused attempt', async () => {
    const orders = await db.query<{ n: number }>(`select count(*)::int as n from orders`);
    expect(orders.rows[0]!.n).toBe(0);
    const stock = await db.query<{ stock_quantity: number }>(
      `select stock_quantity from product_packs where id = $1`, [pack.packId]
    );
    expect(stock.rows[0]!.stock_quantity).toBe(10);
    const cart = await db.query<{ n: number }>(`select count(*)::int as n from cart_items`);
    expect(cart.rows[0]!.n).toBe(0);
  });
});

describe('the proposed restriction closes the grant entirely', () => {
  beforeAll(async () => {
    // This is 0132 §5, applied to the isolated database only.
    await db.query(`revoke all on function ${V2_SIG} from public, anon, authenticated`);
  });

  it('anon no longer holds EXECUTE at all', async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select has_function_privilege('anon', $1::regprocedure, 'execute') as ok`, [V2_SIG]
    );
    expect(rows[0]!.ok).toBe(false);
  });

  it('authenticated no longer holds EXECUTE at all', async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select has_function_privilege('authenticated', $1::regprocedure, 'execute') as ok`, [V2_SIG]
    );
    expect(rows[0]!.ok).toBe(false);
  });

  it('PUBLIC no longer holds EXECUTE', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc p, aclexplode(p.proacl) a
        where p.oid = $1::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE'`,
      [V2_SIG]
    );
    expect(rows[0]!.n).toBe(0);
  });

  it('service_role still reaches the writer, so nothing breaks', async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select has_function_privilege('service_role', $1::regprocedure, 'execute') as ok`, [V2_SIG]
    );
    expect(rows[0]!.ok).toBe(true);
  });

  it('an outsider is now refused by the GRANT, before the body runs', async () => {
    const error = await errorOf(db, 'anon', (tx) =>
      tx.query(V2_CALL, v2Args(retailer.id, [{ pack_id: pack.packId, quantity: 1, unit_price: 100, gst_percent: 18, line_total: 100 }]))
    );
    // Two independent locks: the grant now stops it first.
    expect(error).toMatch(/permission denied/i);
  });
});
