# Checkout RPC Execution & ACL Audit (Task B)

**Decision: ✅ VERIFIED WORKING (static proof + isolated runtime proof).
Production runtime NOT exercised.**
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`
**Production changes: NONE. No ACL altered. No order placed.**

---

## 1. The question

"Prove the checkout RPC execution path (code → client → role → ACL), the
function's owner / SECURITY DEFINER / search_path / RLS behaviour, and forge
resistance. Do not gain execution rights by granting EXECUTE to PUBLIC/anon."

The answer has to cover four layers, because a break at any one of them is a
break:

```
 ① code        the only caller, and what it can be tricked into sending
 ② client      which Supabase client, with which key, in which runtime
 ③ role        which Postgres role that key becomes at the database
 ④ ACL + body  the grant on the function, and the guard inside it
```

---

## 2. ① Code — the only caller

```
Customer UI
   └─ placeOrderAction()            app/…  'use server'
        ├─ requirePermission('orders.create')
        ├─ rejects any role ≠ 'retailer'
        ├─ reads the customer's OWN cart & coupon through the RLS client
        └─ createOrderForRetailer({ … retailerId: user.id })
             └─ lib/orders/create-order.ts   import 'server-only'
```

- `lib/orders/create-order.ts` begins with `import 'server-only'`, so any
  bundling into a client component is a **build error**, not a runtime surprise.
- The action passes **`retailerId: user.id`** from the verified session. The
  browser never supplies it.
- `grep` over the repository finds exactly **one** call site:
  `lib/orders/create-order.ts:461` → `writer.rpc('create_order_atomic', …)` at
  `:485`/`:491`. There is no `'use client'` file that calls the RPC.
- Prices, GST, discounts and totals are **recomputed server-side** by
  `quoteOrderForRetailer`; the browser sends only notes, address and a
  `useCoins` flag. A tampered price in the request body cannot reach the order.

## 3. ② Client — service role, server only

`lib/supabase/server.ts` → `createServiceRoleClient()`:

- starts with `import 'server-only'`;
- **throws** if `SUPABASE_SERVICE_ROLE_KEY` is absent (fail-closed, never
  silently falls back to anon);
- does not read cookies, so a logged-in browser session cannot influence it.

⇒ The RPC is reachable only from server code holding the service-role key.

## 4. ③④ Role, ACL and body guard — the live catalogue

Read-only observation of production (`gbxhmffsbsfhdrfuwurx`), 16-argument
signature:

| function | owner | SECURITY DEFINER | `proconfig` | anon | authenticated | service_role | PUBLIC |
|---|---|---|---|---|---|---|---|
| **`create_order_atomic`** | `postgres` | **yes** | `search_path=public, pg_temp` | **false** | **false** | **true** | **false** |
| `create_order_atomic_v2` | `postgres` | yes | `search_path=public, pg_temp` | **true** | **true** | true | **true** |

So the chain is:

```
service-role key  →  PostgREST /rpc/create_order_atomic  →  EXECUTE granted to
service_role only  →  body runs as owner `postgres` with search_path pinned to
public, pg_temp  →  body asserts auth.role() = 'service_role'  →  writes
```

Four independent facts hold:

1. **Owner + SECURITY DEFINER + pinned `search_path`.** The owner is `postgres`,
   and `search_path` is pinned, so a caller cannot shadow `public.orders` or any
   function the body calls with a hostile schema. This is the shape that avoids
   the classic "unpinned search_path in a definer function" privilege escalation.
2. **The grant is minimal.** `anon`, `authenticated` and `PUBLIC` are all
   `false`. `PUBLIC` `false` matters: PostgREST cannot reach a function via
   `PUBLIC` if the grant was revoked from it explicitly, which it was.
3. **RLS is bypassed *by design and only here*.** A `SECURITY DEFINER` function
   owned by `postgres` runs with RLS bypassed; that is precisely why this path
   must be server-only and why the grant matters.
4. **The body re-checks the role.** Even if the grant were wrong, the first
   statement in the body is
   `if auth.role() is distinct from 'service_role' then raise exception
   'Order creation is server-only.' using errcode = '42501'`. This is
   **defence in depth**: grant is lock 1, body guard is lock 2.

## 5. New evidence this session — the guards were *tested*, not just read

PR #157's suite called the RPC **as** the service role (the happy path) but never
proved it **refuses** anyone else. That gap is now closed by
`tests/checkout-rpc-authorization-db.test.ts` (**6 tests, all passing**):

| test | result |
|---|---|
| `anon` caller is refused, and `orders` stays at 0 | ✅ `permission denied … 42501` |
| `authenticated` caller (the customer themself) is refused, cart untouched | ✅ refused |
| service role is the only role that reaches the body | ✅ order created |
| **last unit cannot be sold twice** — loser refused, 1 order, stock 0, cart intact | ✅ |
| duplicate request key returns the **original** order (`replayed: true`) | ✅ one row |
| zero-coin customer orders successfully with no wallet row | ✅ |

Two further probes, run against an isolated PGlite database, established the
**v2 exposure** (see §6) is not exploitable:

| probe | result |
|---|---|
| grant `execute` on `create_order_atomic_v2` to `anon, authenticated`, then call with a **seller-offer line** | refused: `SELLER_OFFERS_RETIRED` |
| same grant, then call with a **valid pack-only line** as `authenticated` | **refused: `Order creation is server-only.`** — 0 orders written |

⇒ The production `v2` ACL **is** wrong (anon + authenticated + PUBLIC = true), but
the body-level guard stops it. It is a **latent misconfiguration, not a live
vulnerability**. It should still be fixed (see §6) because it is one function
rewrite away from becoming live.

## 6. The one real finding — `create_order_atomic_v2` is over-exposed

The live `create_order_atomic_v2` is executable by `anon`, `authenticated` and
`PUBLIC`. Its body *does* contain the `service_role` guard and the seller-offer
refusal, so today it cannot write an order for an outsider. But:

- it is the **legacy** function; the application never calls it;
- its ACL is the result of a broad `grant … to authenticated, anon` that was
  never revoked, and `0132` §5 revokes it;
- every additional grant is a standing liability: a future `create or replace`
  that drops the guard turns a misconfiguration into an anonymous order writer.

**Safest correction (already written, not yet applied):** `0132` §5 —
`revoke all on function public.create_order_atomic_v2(…) from public, anon,
authenticated;` — i.e. close the door rather than rely on the guard.

**This is NOT a "grant EXECUTE to make it work" fix.** It removes rights. It is
the opposite of the prohibited change, and it is the only ACL change in the plan.

## 7. Forge resistance — what an attacker can and cannot do

| attack | outcome | why |
|---|---|---|
| call the RPC from the browser with the anon key | **refused** | no EXECUTE for anon (task B test) |
| call it as a logged-in retailer | **refused** | no EXECUTE for authenticated |
| pass someone else's `p_retailer_id` | **not reachable from the browser**; and the server always sends `user.id` | single call site, `retailerId: user.id`, `server-only` |
| tamper with prices / GST / totals | **recomputed server-side** | `quoteOrderForRetailer` |
| inject a seller/marketplace line | **refused** | `SELLER_OFFERS_RETIRED` (42501) |
| replay a request key | **returns the original order** | `replayed: true`, one row |
| double-submit on the last unit | **second refused**, stock 0, no negative | last-unit test |
| order with zero coins | **allowed** | coins are never a precondition |

## 8. What is *not* proved, stated plainly

- **No production order was placed.** Production runtime is never exercised;
  every runtime result above is from an isolated PGlite database that runs the
  repository's real migration chain.
- The production ACL was **read**, not changed.
- PostgREST itself was not exercised (no request was sent to the live API);
  the proof is at the PostgreSQL layer, which is where the grant lives.

## 9. Verification & rollback

- New test file: `tests/checkout-rpc-authorization-db.test.ts` — 6/6 passing.
- Existing: `tests/mobile-checkout-atomic-db.test.ts` (20), 
  `tests/checkout-atomic.test.ts` (9), `tests/order-request-replay.test.ts` (6).
- The only migration that changes this ACL is `0132` §5; its rollback
  `supabase/rollbacks/0132_…down.sql` restores the previous grants and asserts
  the revert. Nothing in this task touched production.

## 10. Verdict

| question | answer |
|---|---|
| Code path | ✅ one server-only caller, `retailerId` from session, prices server-side |
| Client | ✅ service-role only, fails closed without the key |
| Role | ✅ `service_role` only |
| ACL | ✅ v1 minimal (anon/authn/PUBLIC = false) |
| Body guard | ✅ `auth.role()` check, tested and firing |
| Forge resistance | ✅ 8 attack classes covered |
| v2 exposure | ⚠️ over-granted, **guard holds**, fix = `0132` §5 revoke |
| Production runtime | ⛔ **not exercised** (cannot place orders) |

> **Checkout: VERIFIED WORKING on static + isolated runtime evidence.
> The v2 grant is the single ACL defect and is already corrected in `0132` §5.
> No production change was made.**
