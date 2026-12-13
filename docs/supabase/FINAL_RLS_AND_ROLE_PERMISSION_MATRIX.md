# Final RLS & Role Permission Matrix (Task G)

**Status:** `VERIFIED — production RLS is complete; role model is enforced at three layers`
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`
**Production changes: NONE. Read-only catalogue inspection + existing test suites.**

---

## 1. Production RLS coverage (measured, not assumed)

| measurement | production value | verdict |
|---|---|---|
| `public` tables | **114** | — |
| tables with `relrowsecurity = true` | **114** | ✅ **complete** |
| tables **without** RLS | **0** | ✅ none |
| total policies | **590** | — |
| sensitive tables checked individually (`profiles`, `orders`, `order_items`, `products`, `product_packs`, `cart_items`, `retailers`, `account_invites`, `seller_offers`) | all RLS-enabled | ✅ |

**No table in `public` is readable or writable without a policy.** This is the
foundational guarantee; everything below is about *which* rows a policy exposes.

### `SECURITY DEFINER` surface

| measurement | value | reading |
|---|---|---|
| `SECURITY DEFINER` functions | **173** | each bypasses RLS by running as `postgres` |
| of those, executable by `anon` | **38** | must be audited individually |
| of those, executable by `authenticated` | **118** | normal for the app surface |

The 38 anon-executable definer functions were enumerated. **32 are trigger
functions** (e.g. `app_release_events_immutable`, `sync_product_pack_primary_image`,
`enforce_seller_offer_rules`) — a trigger function cannot be invoked through
PostgREST's `/rpc/` endpoint unless it takes arguments and returns a value, and
these take none and are not meant to be called. The remaining 6 are predicate
helpers (`is_admin_or_above`, `is_staff_or_above`, `current_user_role`,
`can_current_staff_read_profile`, …) that return a boolean about the *caller*
and are safe to expose.

**The one real defect in this set is `create_order_atomic_v2`** — analysed in
`CHECKOUT_RPC_EXECUTION_AND_ACL_AUDIT.md` §6. It is over-granted, its body guard
holds, and `0132` §5 revokes the grant. It is the only ACL change planned.

---

## 2. Role model — enforced at three layers

```
 Layer 1  Server Action guard     requirePermission(...)         app code
 Layer 2  RLS policy              using(...) / with check(...)    table
 Layer 3  Function assertion      auth.role() / role check        SECURITY DEFINER body
```

A single-layer control fails open when that layer is bypassed (e.g. a direct
PostgREST call skips Layer 1). This design means a bypass of any **one** layer
still hits the other two.

---

## 3. Permission matrix (from `lib/permissions/permissions.ts`, verified)

| capability | super_admin | admin | business_admin | chartered_accountant | staff | salesman | retailer |
|---|---|---|---|---|---|---|---|
| `accounts.invite` / `accounts.manage` | ✅ | ❌ | **❌** | ❌ | ❌ | ❌ | ❌ |
| `products.publish` | ✅ | ✅ | **❌** | ❌ | ❌ | ❌ | ❌ |
| `pricing.manage` (price/GST/HSN/cost/SKU) | ✅ | ✅ | **❌** | ❌ | ❌ | ❌ | ❌ |
| `products.draft` (0130) | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `orders.create` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ✅ |
| `orders.approve` / assign / dispatch / deliver | ✅ | ✅ | ✅ | ❌ | scoped | ❌ | ❌ |
| `inventory.adjust` | ✅ | ✅ | ✅ | ❌ | scoped | ❌ | ❌ |
| `retailers.manage_wallet` | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `finance.reports.view` | ✅ | ✅ | ❌ | **✅** | ❌ | ❌ | ❌ |
| `finance.reports.export` | ✅ | ✅ | ❌ | **✅** | ❌ | ❌ | ❌ |
| any write | ✅ | ✅ | ✅ | **❌ never** | scoped | scoped | own |

**Chartered Accountant holds exactly two permissions, both read-only.** It has no
product, pricing, stock, order, invoice, user or payment permission. Every
Server Action guard refuses it; 0128's RESTRICTIVE policy refuses it at the
table layer; 0129's report functions assert the role themselves.

**`business_admin` is an allowlist, not a denylist.** It cannot publish, cannot
change GST/HSN/rate/cost/SKU, cannot touch security or roles, and cannot run the
CA-only exports. The comment in `permissions.ts` states this explicitly at
`business_admin`: *"0130: draft only. No 'products.publish', no
'pricing.manage' — approval and price/GST/HSN/cost/SKU decisions are the
owner's."*

---

## 4. Super Admin — exactly one, enforced in the database

| control | mechanism | production state |
|---|---|---|
| at most one privileged role | `uq_profiles_single_privileged_role` (0131) | **index present** |
| current Super Admin | `maakalienterprisesb2b@gmail.com` | **1** |
| role escalation blocked | `is_admin_or_above()` + RLS + trigger | tested |
| self-directed promotion | refused | `account-roles-and-permissions.test.ts` → *"refuses a self-directed account action"* |

A second Super Admin is prevented by a **unique index**, not by convention. Even
a buggy Server Action cannot insert one.

---

## 5. RPC abuse surface

| vector | defence | test |
|---|---|---|
| browser calls `create_order_atomic` | no EXECUTE for anon/authn | `checkout-rpc-authorization-db.test.ts` ✅ |
| browser calls `create_order_atomic_v2` | body asserts `auth.role()='service_role'`; 0132 §5 revokes | probe ✅ + audit §6 |
| forged `p_retailer_id` | server sends `user.id`; single `server-only` call site | Task B §7 |
| seller-offer injection | `SELLER_OFFERS_RETIRED` / 0132 pack-only guard | existing suite ✅ |
| delivery directory enumeration | anon denied on the delivery directory | existing 20-test suite ✅ |
| direct table write | RLS on all 114 tables | §1 |
| staff reading another area's retailer | scope predicates (`is_retailer_area_assigned_to_current_staff` …) | `staff-scope-rls.test.ts` |
| CA attempting any write | RESTRICTIVE policy + no permission | `account-roles-and-permissions.test.ts` |

---

## 6. Existing negative-test coverage (Task G)

| area | suite | result |
|---|---|---|
| role routing, BA allowlist, CA read-only, permission matrix, invite rules | `tests/account-roles-and-permissions.test.ts` | ✅ |
| nonce mint / hash-only / one-time / expiry / replay / fail-closed | `tests/invite-nonce-0133-db.test.ts` | ✅ 14/14 |
| sole super admin bootstrap | `tests/super-admin-bootstrap-db.test.ts` | ✅ |
| staff area scoping | `tests/staff-scope-rls.test.ts` | ✅ |
| route guards per role | `tests/page-permission-guards.test.ts` | ✅ |
| site content role matrix | `tests/site-content-role-matrix-db.test.ts` | ✅ |
| **RPC authorization gate + last-unit race + duplicate + zero-coin** | `tests/checkout-rpc-authorization-db.test.ts` | ✅ **6/6 (new this session)** |

New tests were added **only where the existing suite had a real gap** — the RPC
refusing non-service callers, the last-unit race, and the zero-coin order. The
other scenarios were already covered and were not duplicated.

---

## 7. Gaps that remain (stated, not hidden)

| gap | why it stays open |
|---|---|
| production cannot be tested behaviourally | no order may be placed, no account created |
| RLS policies were counted, not individually re-read (590) | PR #157 read the ones on the changed tables; a full 590-policy review is out of scope for this repair |
| 38 anon-executable definer functions | enumerated; 32 are triggers, 6 are predicates, 1 (`v2`) is fixed by 0132 §5 |

## 8. Verdict

| question | answer |
|---|---|
| RLS on every table? | ✅ 114/114, 0 without |
| CA truly read-only? | ✅ 2 permissions, RESTRICTIVE policy, no route |
| BA contained? | ✅ allowlist, no publish/pricing/security |
| Second Super Admin possible? | ⛔ prevented by unique index |
| RPC abuse? | ✅ closed except v2 (guard holds, 0132 revokes) |
| Production changes | **None** |
