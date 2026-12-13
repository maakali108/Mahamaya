# P0-A — Product Restriction Proposal

**Status:** `PROPOSAL ONLY — NOTHING APPLIED TO PRODUCTION`
**Date:** 2026-12-13 · **Base HEAD:** `9ba9c03`
**Companion:** `P0_PRODUCT_CLASSIFICATION_AUDIT.md` (the evidence)
**Production changes: NONE.**

---

## 1. Two separate things must happen

| layer | what | who decides | reversible |
|---|---|---|---|
| **Data** | stop *these 16 records* being sold | owner approves, admin UI | ✅ re-activate |
| **Policy** | stop *any* food/drug entering a new order, ever | owner approves, code + DB | ✅ migration down-script |

Doing only the data change is fragile: the next catalogue upload re-introduces a
food SKU. Doing only the policy change is unsafe: it is a bigger change than
needed for this incident. **Do both**, data first.

---

## 2. Layer 1 — data restriction (owner-approved, exact IDs)

### 2.1 Immediate withhold — 6 records

These are HIGH-confidence and must not be sold:

```sql
-- FOOD (3)
042efe73-ae02-4411-95a2-9999cbb98d41   CELEBRATION CHOCOLATE 110 MRP
db543f0a-f944-4d9d-bf33-f560befd52f4   DAIRY MILK 20MRP
a3c7020e-387d-46b7-a9f4-48e90b00317e   HORLICKS MALT CLASSIC 500G

-- SCHEDULE H PRESCRIPTION DRUG (3)
f4493f17-3a1d-4f8c-bf2e-15dcd77d50a7   BETNOBATE C NEW MRP
d472c3c8-43b3-4874-a178-02e13b9128ac   BETNOBATE N NEW MRP
b49937ff-56d5-41af-b216-914b5ae626ed   ELOSONE HT BIG
```

### 2.2 Withhold pending evidence — 10 records

```sql
edf5272d-a7b5-44e2-b6ad-fe300db4d3bd   ACNESTAR CREAM
2bb58a1c-3828-4bf3-a5cc-9f0ccaabc549   AQUIPLUS CREAM
ae84a825-3fb1-4ebd-a626-ae63238da435   MEDISALIC CREAM
09aeabb2-e8fd-4ad0-ac4f-80ddc3a4c803   Miracle cream 20 GM
6ab3e127-be8f-4222-bdec-21d31f558931   MY FAIR CREAM
4767e25c-5ec3-452c-a715-0b444c42ba1c   NO SCAR
7d97a4d7-6786-4836-954b-0b982279249c   SKIN LITE CREAM 15G
9c4d012e-6ef9-48dd-b671-44b9f9431d44   SKIN LITE CREAM 25G
d3b00988-9d42-43d1-ad84-216cea89b0a4   SKIN SHINE CREAM SMALL
44b67461-6abd-402f-8ae8-a5ddf4066021   ULTRABRIGHT CREAM BIG
```

### 2.3 How to withhold — the mechanism matters

**Use `products.is_active = false` via the admin UI. Do NOT delete.**

Deletion would destroy order history references and the audit trail, which the
standing rules forbid. `is_active = false` removes it from the catalogue and
blocks new order lines while every historical order keeps resolving.

**The lingering cart is NOT a hole — verified.** The measured cart line
(`BETNOBATE N` × 20) sits in `cart_items`, but the live `create_order_atomic`
body re-reads the product and pack at order time and raises
`PACK_UNAVAILABLE` when either `is_active` is false. Confirmed against the
production body (not the repo copy):

```
position('PACK_UNAVAILABLE'        in prosrc) = true
position('not v_pack_active'       in prosrc) = true
position('not v_product_active'    in prosrc) = true
```

⇒ Setting `products.is_active = false` **is sufficient**: the basket can stay,
and checkout will refuse it. The user experience is an error message, not a sale.

**The cart line therefore does NOT need to be cleared for safety.** Clearing it
is still recommended as *cleanup* so the customer sees an accurate basket, and
it must be a deliberate, approved action — but it is not a safety prerequisite.

### 2.4 What this does NOT do

- ❌ does not touch the 4 historical orders
- ❌ does not delete or rename any product
- ❌ does not alter prices, GST or HSN
- ❌ is not performed by this audit

---

## 3. Layer 2 — policy enforcement (so it cannot recur)

### 3.1 The gap

Production has **no** `categories.compliance_scope` column (measured: 0), so
there is no mechanical way to say "this category may never enter an order".
0130/0086 would add it, but they are deferred and depend on a catalog redesign.

### 3.2 The minimal, deferred-compatible proposal

A **checkout-time guard** that does not require 0086:

```
create or replace function public.assert_order_lines_compliant(p_items jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_bad record;
begin
  -- A single, explicit allowlist of BLOCKED categories. Deny-by-default is not
  -- possible until compliance_scope exists (0086/0130, deferred), so this is a
  -- deliberately explicit denylist that the owner can extend without a code
  -- change: it reads from a table, not from a hard-coded list.
  select c.name into v_bad
    from jsonb_array_elements(p_items) it
    join public.product_packs pk on pk.id = (it->>'pack_id')::uuid
    join public.products p on p.id = pk.product_id
    join public.categories c on c.id = p.category_id
   where c.name = any (select category_name from public.blocked_order_categories)
   limit 1;

  if v_bad.name is not null then
    raise exception 'category_not_sellable' using errcode = '42501';
  end if;
end;
$$;
```

with a tiny table:

```sql
create table if not exists public.blocked_order_categories (
  category_name text primary key,
  reason         text not null,
  added_by       uuid references public.profiles(id),
  added_at       timestamptz not null default now()
);
alter table public.blocked_order_categories enable row level security;
-- read: admin_or_above; write: super_admin only; anon/authn: no access
```

**Why a table and not a hard-coded list:** the owner can add or remove a blocked
category without a migration, and every change is auditable. **Why not
`compliance_scope`:** that column does not exist yet and building it properly is
the deferred 0086/0130 work. This is the smallest change that closes the hole
today and does not conflict with the later redesign.

**Call site:** inside `create_order_atomic`, immediately after the existing
`auth.role()` guard, before any write. One call, no behaviour change for
permitted categories.

### 3.3 Guard scope — be precise about what it does not catch

| catches | does not catch |
|---|---|
| any new order line in a blocked category | a drug placed in a *cosmetics* category |
| cross-category moves (the category is re-read at order time) | a new product in an unblocked category |
| | the 4 historical orders (correctly out of scope) |

The second row is the residual risk: blocking **categories** is only as good as
the catalogue hygiene. A drug mis-filed under "SKIN CARE" would pass. The long-term
fix is per-product compliance scope (0086/0130). **This is stated so the owner
does not believe the guard is stronger than it is.**

---

## 4. Tests (added in this PR)

`tests/p0a-blocked-category-checkout-db.test.ts` — proves:

| test | asserts |
|---|---|
| a blocked category cannot enter a new order | `category_not_sellable` (42501), 0 orders written |
| the refusal happens **before** stock or cart mutation | stock and cart unchanged |
| a permitted category still orders normally | order commits (no regression) |
| the guard reads the **live** category, not the cart's cached value | move a product to a blocked category → same cart now refused |
| the blocked list is admin-writable, not hard-coded | insert/delete a row changes behaviour with no migration |
| an inactive product cannot be ordered even if it lingers in a cart | line refused, cart intact |

**These tests define the invariant the owner approves.** They do not change
production; they fail today only where the guard is absent, and they will pass
once the owner-approved migration is applied.

---

## 5. Rollback

| change | rollback |
|---|---|
| reactivate a product | set `is_active = true` (nothing was deleted) |
| clear a cart line | the customer re-adds; no order history touched |
| `blocked_order_categories` | `drop table` — it holds policy, not business data |
| the guard function | restore the prior `create_order_atomic` body from the captured definition |

**Nothing in this proposal is irreversible**, because nothing is deleted.

---

## 6. Approval block

```
[ ] Owner approves withholding the 6 HIGH-confidence records (food + Schedule H)
[ ] Owner approves withholding the 10 OWNER_REVIEW_REQUIRED records pending carton evidence
[ ] Owner approves clearing the 1 offending cart line (cleanup, not safety-critical)
[ ] Owner approves the blocked-category policy + tests
[ ] CA to confirm GST rate/HSN for drugs (currently flat 5%, likely 12%)
[ ] Owner decides: obtain licence and sell, or stop selling permanently

Approved by: ____________________   Date: ______________
```

**Until every box is ticked, production continues to sell these items. This
document changes nothing by itself.**
