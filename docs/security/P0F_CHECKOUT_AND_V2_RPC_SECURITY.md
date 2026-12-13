# P0-F — Checkout & Legacy v2 RPC Security

**Status:** `✅ v2 IS NOT EXPLOITABLE — grant over-broad, guard holds; 0132 closes it`
**Date:** 2026-12-13 · **Base HEAD:** `9ba9c03`
**Production project:** `gbxhmffsbsfhdrfuwurx`
**Production changes: NONE. No grant was altered.**
**Tests added:** `tests/p0f-v2-rpc-guard-db.test.ts` — **11/11 passing**

---

## 1. Every call site — there is exactly one

`grep -rn "create_order_atomic_v2" --include=*.ts --include=*.tsx` over the whole
repository (excluding `node_modules`) returns **24 hits, and not one is a call**:

| location | kind |
|---|---|
| `lib/orders/create-order.ts:459` | **comment** — "still exists … no longer called by the application" |
| `lib/retailer/category-pricing.ts:15` | comment — documents the shared pricing semantics |
| `tests/*` (21 hits) | test fixtures that inspect or invoke it deliberately |
| `tests/category-pricing-unit.test.ts:117` | asserts the string occurs exactly twice in docs |

The **only** runtime call site in the application is:

```
lib/orders/create-order.ts:485 / :491
  writer.rpc('create_order_atomic', …)      ◄── v1, service role, server-only
```

`createServiceRoleClient()` is the writer (`lib/supabase/server.ts`, `server-only`,
throws without the key). **No legacy application route depends on v2.**

⇒ **v2 is dead code with a live grant.** That is the entire finding.

---

## 2. The actual grants (measured)

```
create_order_atomic_v2(uuid,uuid,uuid,text,text,jsonb,numeric,numeric,numeric,
                       numeric,uuid,text,numeric,bigint,jsonb,boolean)
   anon            → EXECUTE  ✅ granted   ⚠️
   authenticated   → EXECUTE  ✅ granted   ⚠️
   service_role    → EXECUTE  ✅ granted   (intended)
   PUBLIC          → EXECUTE  ✅ granted   ⚠️
```

Compare v1, which is correct:

```
create_order_atomic     anon=f  authenticated=f  service_role=t  PUBLIC=f
```

**One function, one over-broad grant.** Not a general pattern — v1 is right.

---

## 3. The body — SECURITY DEFINER and search_path

| property | measured |
|---|---|
| `prosecdef` | **true** |
| owner | `postgres` |
| `proconfig` | `search_path=public, pg_temp` |
| body size | **36,758 bytes** |
| overloads | **1** |
| references `seller_offers` | **yes** (a table read at byte 9,104) |
| references `seller_offer_id` | **yes** (at byte 2,375) |
| has `SELLER_OFFERS_RETIRED` literal | **no** (that is the 0127-on-v2 guard, see §4) |

`SECURITY DEFINER` + owner `postgres` means the body runs with **RLS bypassed**.
That is why the grant and the guard both matter, and why an over-broad grant here
is materially worse than on an ordinary function.

`search_path` being pinned to `public, pg_temp` prevents the classic definer
escalation (a caller shadowing `public.orders` from a writable schema). That
control is present and correct.

---

## 4. Seller injection and impersonation — why it fails

### 4.1 The subtlety that must not be stated carelessly

A naive check — "the guard must appear before every seller mention" — **is false**
and would produce a wrong assurance. Measured byte offsets in the installed body:

```
byte  2,375   seller_offer_id   ◄── the 0127 PACK-ONLY GUARD (a refusal)
byte  2,613   auth.role() guard ◄── the service-role gate
byte  9,104   seller_offers     ◄── the first actual marketplace TABLE READ
```

The pre-guard `seller_offer_id` occurrence is **not** a lookup — it is this, and it
is itself a defence:

```plpgsql
-- PACK-ONLY GUARD (0127 on v2)
-- Under the single-seller own-inventory model there are no third-party sellers,
-- so no checkout request may reference a seller offer.
if exists (
  select 1 from jsonb_to_recordset(p_order_items) as r(seller_offer_id uuid)
   where r.seller_offer_id is not null
) then
  raise exception 'SELLER_OFFERS_RETIRED: the …' using errcode = '42501';
end if;
```

So the honest structural claim is:

> **No marketplace table is read before the service-role guard; the only
> pre-guard mention of a seller field is a refusal that raises.**

That is what `tests/p0f-v2-rpc-guard-db.test.ts` asserts — and it asserts the
*ordering* plus the *refusal semantics*, not just string positions.

### 4.2 Behavioural proof (the part that actually matters)

The test grants `EXECUTE` to `anon`, `authenticated` and `PUBLIC` — reproducing
production exactly — then calls it:

| caller | payload | result |
|---|---|---|
| `anon` | valid pack line | **`Order creation is server-only.`** (42501) |
| `authenticated` (the retailer themself) | valid pack line | **`Order creation is server-only.`** (42501) |
| `service_role` | line with `seller_offer_id` | **refused** — seller offers retired |

and after all three refused attempts:

```
orders         = 0   (before and after)
pack stock     = 10  (unchanged)
cart items     = 0   (unchanged)
```

**No order, no stock movement, no cart change.** The guard is the first
executable statement, so no parameter validation, no seller lookup and no write
can occur for a non-service caller.

### 4.3 Impersonation

`auth.role()` reads the JWT role that PostgREST sets from the **signed** token. A
browser cannot forge it without the JWT secret. Declaring
`Authorization: Bearer <anon key>` yields `anon`; a user session yields
`authenticated`. Neither equals `service_role`. **This is not spoofable at the
PostgREST layer.**

⇒ **Defence in depth holds**: grant is lock 1, body guard is lock 2, and today
**only lock 2 is engaged** for v2 — which is precisely why lock 1 must be restored.

---

## 5. The restriction — already written, needs no new migration

`0132` §5, verbatim from the repository:

```sql
revoke all on function public.create_order_atomic_v2(
  uuid,uuid,uuid,text,text,jsonb,numeric,numeric,numeric,numeric,
  uuid,text,numeric,bigint,jsonb,boolean
) from public, anon, authenticated;
```

It matches production's **exact** 16-argument signature, so it will bind. It is
wrapped in `do $v2_lockdown$ … $end` with a `to_regprocedure` guard, so it is safe
if the function is absent.

**And it proves itself.** `0132` §6 postconditions:

```sql
if has_function_privilege('anon', v_v2, 'execute') then
  raise exception '0132 POSTCONDITION FAILED: anon can still execute create_order_atomic_v2.';
end if;
-- and the same for PUBLIC via aclexplode(p.proacl) where grantee = 0
```

⇒ `0132` already covers this finding completely. **No additional migration is
needed**, which is why none was written.

### Rollback

`supabase/rollbacks/0132_…down.sql` restores the previous grants. Note the
limitation recorded in `ROLLBACK_AND_RECOVERY_FINAL.md`: it restores *the repo's
idea* of the previous grants, and production's actual grant was applied
out-of-band — so the dump (D-08) is the true rollback, not the down-script.

---

## 6. Verified by test

`tests/p0f-v2-rpc-guard-db.test.ts` (11/11):

| # | assertion |
|---|---|
| 1 | guard precedes every **table read** of the marketplace tables |
| 2 | the pre-guard `seller_offer_id` mention is a **refusal**, not a lookup |
| 3 | guard raises 42501 with an explicit message |
| 4 | `anon` holds EXECUTE **and is still refused by the body** |
| 5 | `authenticated` is refused by the body |
| 6 | a seller-offer line is refused for the service role |
| 7 | zero orders / stock / cart change after all refusals |
| 8 | after the 0132 revoke, `anon` holds **no** EXECUTE |
| 9 | after the revoke, `authenticated` holds no EXECUTE |
| 10 | after the revoke, PUBLIC holds no EXECUTE |
| 11 | `service_role` still reaches the writer (no breakage) + outsider refused by the grant |

**11/11 passing.**

---

## 7. Verdict

| question | answer |
|---|---|
| direct call sites of v2 | **none** — v1 only |
| any legacy route needs v2 | **no** |
| SECURITY DEFINER | yes, owner `postgres`, `search_path` pinned ✅ |
| actual grants | anon + authenticated + **PUBLIC** ⚠️ |
| exploitable today | **NO** — guard is first statement, proved behaviourally |
| seller injection | refused (pack-only guard before the role guard) |
| impersonation | not possible (`auth.role()` from signed JWT) |
| needs a new migration | **no — 0132 §5 already revokes it, with postconditions** |
| executed | **NO** |
| production change | **NONE** |

> **v2 is a latent misconfiguration, not a live vulnerability. 0132 §5 closes it,
> verifies the closure, and requires no change to the plan.**
