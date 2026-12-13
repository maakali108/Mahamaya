# P0-G — Feature-Based Schema Reconciliation Matrix (0123–0133)

**Status:** `FINAL — measured object-by-object against production`
**Date:** 2026-12-13 · **Base HEAD:** `9ba9c03`
**Production project:** `gbxhmffsbsfhdrfuwurx` · **No migration ledger**
**Production changes: NONE. `supabase db push` is forbidden and was not used.**

---

## 0. The method, and why it is the only valid one

Production has **no `supabase_migrations.schema_migrations` table** (measured). Its
ledger belongs to the abandoned project `fhrmsrumsraprvutrpeo`, which stops at
`0122` and describes *that* database, not this one.

⇒ Reconciliation **cannot** be derived from history. Every row below is a
**feature-detection query** run against production's actual catalogues
(`information_schema`, `pg_proc`, `pg_enum`, `pg_indexes`, `pg_class`).

**No `supabase db push`. No replay. No assumptions from repo filenames.**

---

## 1. The matrix

Legend: **✅ present & matching** · **❌ absent** · **⚠️ present but different** ·
**⛔ must never apply**

| # | migration | live objects found | missing | different | data impact | pre | post | rollback limit |
|---|---|---|---|---|---|---|---|---|
| **0123** | require_business_identity_evidence | — | `seller_evidence`, `sellers.*evidence*` cols (**0**) | — | none | needs `sellers` (✅) | adds evidence columns | not applied; no rollback needed |
| **0124** | correct_tax_policy_draft | — | `*tax_polic*` tables (**0**) | — | none | needs tax-policy tables from an earlier migration | corrects a draft row | n/a |
| **0125** | optional_coins_redemption | `orders` coins columns (**2 found**) ✅ | — | — | coins optional | needs `orders` + wallet | coins not a precondition | reversible |
| **0126** | restore_multi_seller_marketplace | — | — | — | — | — | — | **⛔ NEVER — contradicts single-seller model** |
| **0127** | single_seller_own_inventory | — | `orders.seller_id` (**0**), `cart_items.pack_id` (**0**), `fulfilment_type` (**0**) | live v1 body is **pre-0127** | would rewrite checkout | assumes 0123 objects | retailer-only signup | **superseded by 0132** |
| **0128** | business_admin_and_ca_roles | `user_role` has both labels ✅ (8 values total) | — | — | none | — | — | reversible |
| **0129** | account_invitations_and_ca_reporting | `account_invites` with `expires_at`/`revoked_at`/`consumed_at` (**3**) ✅ | — | no `invite_nonce_hash` (that is 0133) | none | — | — | reversible |
| **0130** | product_drafts | — | `product_drafts` (**absent**) | — | would change catalog write path | needs `categories.compliance_scope` (**absent**) | — | **DEFERRED** |
| **0131** | single_privileged_account_role | `uq_profiles_single_privileged_role` ✅ | — | — | enforces 1 each | needs `profiles` | 1 super_admin | reversible |
| **0132** | reconcile_live_single_seller_state | — | **not applied** | — | fixes Error D; revokes v2 | `handle_new_user` exists ✅ | retailer-only, no `seller_account_invites`, v2 revoked | ↔ 0132 down-script |
| **0133** | invite_nonce_signup_proof | — | `account_invites.invite_nonce_hash` (**absent**), `auth_user_id` | — | adds nonce proof | needs `account_invites` ✅ | nonce-bound signup | ⚠️ re-invite required |

---

## 2. The one that matters most — 0127 is NOT in production

`create_order_atomic` in production is **24,659 bytes** and:

| marker | present in production v1 body? |
|---|---|
| `seller_offer_id` | **no** |
| `cart_items.pack_id` | **no** |
| `fulfilment_type` | **no** |
| `SELLER_OFFERS_RETIRED` | **no** |
| `as r(pack_id uuid, quantity integer)` | **yes, at offset 2320** |
| `PACK_UNAVAILABLE` | **yes** |
| `not v_pack_active` / `not v_product_active` | **yes** |

⇒ Production is the **pre-multi-seller** checkout body, guarded by the
**post-0128/0129** auth layer. It matches **no single commit** — exactly what
out-of-band SQL produces.

**Consequence:** `0127` must never be replayed over production. Pasting the repo
body over the live body was already ruled out in PR #157. `0132` was written
precisely for this: a **minimal, key-level guard** on the *actual* live body, with
a dual-shape precondition and an exact-once anchor.

---

## 3. Why 0123/0124 appear not applied while 0128/0129 are

This is the signature of a **partial out-of-band application**: someone applied
the auth/role/invitation work (0125, 0128, 0129, 0131) but not the seller-evidence
work (0123), nor the tax-policy draft (0124), nor drafts (0130).

It is internally consistent with the business pivot: the seller marketplace was
being retired while the new admin roles were being introduced. The evidence-based
migrations for *seller onboarding* became irrelevant the moment single-seller was
decided.

⇒ **0123 and 0124 are not on the critical path** and are left un-applied rather
than half-applied.

---

## 4. Preconditions verified for the two required migrations

### 0132 preconditions

| precondition | production state |
|---|---|
| `public.handle_new_user()` exists | ✅ (`to_regprocedure` present, body 4,021 bytes) |
| `create_order_atomic` 16-arg exists | ✅ |
| `create_order_atomic_v2` 16-arg exists | ✅ (one overload) |
| exact-once anchor `Order creation is server-only.` | ✅ (counted) |
| `sellers` single-active index | ✅ `uq_sellers_single_active` |

### 0133 preconditions

| precondition | production state |
|---|---|
| `account_invites` exists | ✅ |
| has `consumed_at`, `revoked_at`, `expires_at` | ✅ |
| `pgcrypto` / `sha256()` available | ✅ (Supabase default) |
| `auth_user_id` column | ❌ absent — 0133 adds it |

---

## 5. Postconditions each migration must self-verify

| migration | postcondition | how it is checked |
|---|---|---|
| 0132 | `handle_new_user` no longer mentions `seller_account_invites` | `pg_get_functiondef` + `position()` |
| 0132 | non-retailer self-signup still refused | body inspection |
| 0132 | 0129 invitation branch retained | body inspection |
| 0132 | v2 not executable by `anon` or `PUBLIC` | `has_function_privilege` + `aclexplode` |
| 0133 | `invite_nonce_hash` column exists | `information_schema` |
| 0133 | nonce-less path still requires confirmed/invited row | body inspection |

**All of these live inside the migrations as `raise exception` guards**, so a
migration that half-succeeds **aborts** rather than reporting success.

---

## 6. Rollback limitations (per migration)

| migration | rollback | limitation |
|---|---|---|
| 0125 | drop coins usage | historical coins redemptions would lose their column — **do not roll back** |
| 0128 | cannot drop an enum value | enum labels stay; harmless |
| 0129 | drop invite table | would destroy 2 live invites |
| 0131 | drop unique index | re-opens the second-Super-Admin hole |
| **0132** | restore prior bodies + v2 grants | cannot restore the **out-of-band drift** that was never in a migration |
| **0133** | drop `invite_nonce_hash` | **destroys nonce values → every live invite becomes legacy → re-invite required** |

The two bolded rows are the real constraints. `0132`'s limitation is that a down
script restores *the repo's idea* of the prior state, which may not be production's
prior state. That is why **D-08** matters: the dump, not the down-script, is the
true rollback.

---

## 7. Application order (gated)

```
 0. D-08 GREEN (dump + sha256 + isolated PG17 restore + counts)     ← HARD GATE
 1. 0132 §1 preconditions      (refuses if handle_new_user missing)
 2. 0132 §2 handle_new_user    (fatal Error D fixed)
 3. 0132 §4 pack-only guard
 4. 0132 §5 revoke v2 from public/anon/authenticated
 5. 0132 §6 postconditions     (raise on any drift)
 6. 0133 columns + nonce body
 7. 0133 postconditions
 8. re-run full suite against a clone restored from step 0
```

**Never `db push`. Never replay 0126/0127/0130. Never blind 0086.**

---

## 8. Eight-way classification (final)

| # | class | migrations |
|---|---|---|
| 1 | applied & matching | 0125, 0128, 0129, 0131 |
| 2 | required & absent | **0132, 0133** |
| 3 | absent, not required | 0123, 0124 |
| 4 | forbidden forever | **0126** |
| 5 | superseded | **0127** (by 0132) |
| 6 | deferred | 0130, 0086 |
| 7 | unledgered production objects | all 225 functions / 114 tables / 590 policies |
| 8 | owner decision | 0123/0124 scope, 0130/0086 future |

## 9. Verdict

| question | answer |
|---|---|
| can history explain production? | **no — no ledger** |
| is production the repo chain? | **no — hybrid, pre-0127 checkout** |
| what is required | **0132 → 0133**, behind D-08 |
| blind replay | **forbidden** |
| production change made | **NONE** |
