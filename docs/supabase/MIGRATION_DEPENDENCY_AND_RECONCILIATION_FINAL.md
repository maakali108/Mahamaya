# Migration Dependency & Reconciliation — FINAL (Task C)

**Status:** `FINAL — production drift measured, not guessed`
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart`
**Production changes: NONE.** Every production fact below is a read-only
`SELECT` against `information_schema` / `pg_catalog` / `pg_proc`.
**Supersedes:** `MIGRATION_RECONCILIATION_PLAN.md` (PR #157) — that document is
kept for the audit trail; where the two disagree, **this file wins**.

---

## 0. The two facts that reframe everything

PR #157 assumed a migration ledger existed and could be reconciled. Two
measurements destroy that premise:

| fact | production `gbxhmffsbsfhdrfuwurx` | abandoned `fhrmsrumsraprvutrpeo` |
|---|---|---|
| `supabase_migrations.schema_migrations` | **absent** | present, 118 rows |
| last recorded version | — | `0122_gaya_delivery_pins` (`20261205083119`) |

**Consequence 1 — production has no history.** All 225 functions, 114 tables
and 590 policies were applied out-of-band (dashboard SQL / `psql`). There is no
record of *which* migration produced *which* object. `supabase db push` against
production would attempt the entire chain and is **forbidden**.

**Consequence 2 — the ledger is on the dead project.** The only ledger in the
account belongs to `fhrmsrumsraprvutrpeo`, an **empty** database. It stops at
`0122` even though that project's schema contains 301 functions, which proves
even *that* ledger does not describe its own database's later state.

⇒ **Reconciliation cannot be done from history. It must be done by inspecting
production's actual objects.** That is what §2 does.

---

## 1. Dependency graph, 0123 → 0133

```
0122_gaya_delivery_pins            (delivery_service_areas seeded; PIN rows)
 │
 ├─ 0123_require_business_identity_evidence
 │     └─ needs sellers table (0072); adds seller_evidence + buyer_identity checks
 ├─ 0124_correct_tax_policy_draft
 │     └─ independent; corrects a tax policy draft row
 ├─ 0125_optional_coins_redemption
 │     └─ needs orders / wallet; makes coins optional on create_order_atomic
 │
 ├─ 0126_restore_multi_seller_marketplace      ◄── SKIPPED FOREVER
 │     └─ re-creates seller marketplace tables/functions; DIRECTLY OPPOSITE
 │        to the single-seller business model
 │
 ├─ 0127_single_seller_own_inventory           ◄── SUPERSEDED by 0132
 │     ├─ re-states handle_new_user (retailer-only)
 │     ├─ removes seller_offer_id / pack_id / fulfilment from checkout
 │     └─ relies on objects 0123 created (seller_evidence)
 │
 ├─ 0128_business_admin_and_ca_roles
 │     └─ adds enum values business_admin, chartered_accountant
 │
 ├─ 0129_account_invitations_and_ca_reporting
 │     ├─ creates account_invites (expires_at/revoked_at/consumed_at/…)
 │     ├─ re-states handle_new_user with the invitation branch
 │     └─ creates CA reporting views + preparation_only flags
 │
 ├─ 0130_product_drafts                       ◄── DEFERRED (with 0086)
 │     └─ reworks catalog write path; requires 0086's compliance_scope
 │
 ├─ 0131_single_privileged_account_role
 │     └─ unique partial index: at most one business_admin/CA/super_admin
 │
 ├─ 0132_reconcile_live_single_seller_state
 │     ├─ §2 re-states handle_new_user RETAILER-ONLY  ── THE ERROR D FIX
 │     ├─ §4 single-seller pack-only guard inside create_order_atomic
 │     └─ §5 revokes create_order_atomic_v2 from anon/authenticated/PUBLIC
 │
 └─ 0133_invite_nonce_signup_proof
       └─ needs account_invites (0129); adds invite_nonce_hash, auth_user_id,
          narrows the nonce-less path to confirmed/invited rows
```

**Dependency verdict:** `0127` and `0132` both re-state `handle_new_user`.
Running `0127` then `0132` is safe (the later body wins). Running `0132` without
`0127` is **also** safe, because `0132` §1 *pre-checks* that
`handle_new_user()` exists and refuses with `0132 PREREQUISITE FAILED` rather
than proceeding. That is deliberate: it means `0132` can be applied to the
production database *as it actually is*, not to an imagined one.

---

## 2. What production actually has — the measured matrix

Feature-detected against `gbxhmffsbsfhdrfuwurx` on 2026-12-13:

| migration | detection probe | production result | classification |
|---|---|---|---|
| **0123** | `seller_evidence` table; `sellers.*evidence*` cols | **absent / 0** | **NOT APPLIED** |
| **0124** | `*tax_polic*` table | **absent** | **NOT APPLIED** |
| **0125** | `orders.*coins*` columns | **2 present** | **APPLIED** |
| **0126** | (do not detect — forbidden) | — | **SKIP FOREVER** |
| **0127** | `orders.seller_id`; `cart_items.pack_id`; `fulfilment_type`; `SELLER_OFFERS_RETIRED` in v1 body | **absent / 0 / absent / absent** | **NOT APPLIED** (live v1 is pre-0127) |
| **0128** | `user_role` enum has both new labels | **2 present** | **APPLIED** |
| **0129** | `account_invites` cols `expires_at`,`revoked_at`,`consumed_at` | **3 present** | **APPLIED** |
| **0130** | `product_drafts` table | **absent** | **DEFERRED (not applied)** |
| **0131** | `uq_profiles_single_privileged_role` | **present** | **APPLIED** |
| **0132** | retailer-only signup, no `seller_account_invites` ref | **absent ref still present** | **NOT APPLIED** |
| **0133** | `account_invites.invite_nonce_hash` | **absent** | **NOT APPLIED** |

### The single most important row — 0127 is *not* in production

`create_order_atomic`'s live body (24,659 bytes) contains **no**
`seller_offer_id`, **no** `cart_items.pack_id`, **no** `fulfilment_type`, and
**no** `SELLER_OFFERS_RETIRED` literal. Segment `as r(pack_id uuid, quantity
integer)` occurs at offset 2320. This was established in PR #157 and is
re-confirmed here by absence of `orders.seller_id`.

⇒ Production checkout is the **pre-multi-seller** body, guarded by the
**post-0128/0129** auth/reporting layer. That is a *hybrid* state matching no
single commit — exactly what "no ledger, out-of-band SQL" produces.

⇒ **`0127` must not be replayed onto production.** Its body does not match the
live one, and pasting the repo body over the live body was already ruled out in
PR #157. `0132` was written to install a **minimal, key-level guard** on the
*actual* live body instead — which is why it uses a dual-shape precondition and
searches for the literal anchor `Order creation is server-only.` exactly once.

---

## 3. Eight-way classification

| # | class | migrations | action |
|---|---|---|---|
| 1 | **Already applied, matches repo** | 0125, 0128, 0129, 0131 | none |
| 2 | **Not applied, required** | **0132** (Error D), **0133** (nonce proof) | apply in order, each gated |
| 3 | **Not applied, not required** | 0123, 0124 | leave; not on the go-live path |
| 4 | **Forbidden forever** | **0126** | never apply; contradict business model |
| 5 | **Superseded** | **0127** (by 0132) | do not apply |
| 6 | **Deferred (gated on 0086)** | 0130 | do not apply while 0086 is deferred |
| 7 | **Out-of-band / unledgered** | every production object | treat as ground truth; never `db push` |
| 8 | **Requires owner decision** | 0123/0124 (scope), 0130 (0086) | see `OWNER_APPROVAL_CHECKLIST.md` |

---

## 4. The four standing migration decisions — restated and justified

| decision | justification (measured, not assumed) |
|---|---|
| **`0126` SKIP permanently** | It restores the multi-seller marketplace. The business model is single-seller own-inventory. Production has 0 `seller_offers` and 1 active seller with **0 members** — there is nothing to restore and nothing that would consume it. |
| **`0127` replaced by `0132`** | `0127` is not in production (§2). Its body assumes `cart_items.pack_id`, which does not exist live. `0132` installs the same guarantee — *pack-only lines, no seller offers* — as a **raw-JSON-key guard** on the live body, with a dual-shape precondition so it works whether the live body is pack-only or marketplace-shaped. |
| **`0130` / `0086` DEFERRED** | `0130` product-drafts depends on `0086`'s `categories.compliance_scope`, which is **absent** in production (measured: 0 columns). Applying either needs the catalog write path redesigned first. Out of scope for this repair. |
| **No blind `0086`** | `0086` adds seller-scoped compliance enforcement. Production has no `is_active_seller_member` function (measured: `to_regprocedure` → null). Blind application would fail mid-way. |

---

## 5. Order of application (when the owner approves)

Only two migrations are on the critical path, and each has its own gate:

```
 1.  D-08 genuine backup + restore rehearsal        ── GATE: must be GREEN first
 2.  0132 §1 precondition  (read-only, refuses if handle_new_user missing)
 3.  0132 §2 handle_new_user retailer-only          ── fixes Error D
 4.  0132 §4 create_order_atomic pack-only guard    ── behaviour unchanged
 5.  0132 §5 revoke create_order_atomic_v2 grants   ── closes the §6 finding of Task B
 6.  0132 postconditions    (re-read the bodies; raise on drift)
 7.  0133 nonce proof                               ── GATE: 0132 postconditions green
 8.  0133 postconditions
 9.  Re-run the full suite against a restored clone ── GATE: all green
```

**Steps 2–8 are SQL that has never run against production.** They are rehearsed
only against a restored clone (D-08). Until D-08 is green, **no production
migration may run** — this is a hard constraint, not a preference.

---

## 6. Rollback

| change | rollback file | what it restores |
|---|---|---|
| 0132 | `supabase/rollbacks/0132_…down.sql` | previous `handle_new_user`, previous v2 grants; asserts the revert |
| 0133 | `supabase/rollbacks/0133_…down.sql` | drops `invite_nonce_hash` / `auth_user_id`; restores the prior signup body |

Both rollbacks **assert** the revert succeeded rather than assuming it. Neither
has been executed against production. See `ROLLBACK_AND_RECOVERY_FINAL.md`.

---

## 7. Verdict

| question | answer |
|---|---|
| Can reconciliation be done from the ledger? | **No** — production has none |
| Is production's schema the repo chain? | **No** — hybrid, pre-0127 checkout + post-0129 auth |
| Is `0126` safe to skip? | ✅ yes, permanently |
| Is `0127` replaced by `0132`? | ✅ yes, with measured justification |
| Is `0130`/`0086` deferred? | ✅ yes — `compliance_scope` absent |
| Blind 0086? | ⛔ forbidden |
| Required on the path | **0132 → 0133**, behind the D-08 gate |
| Production changes made | **None** |
