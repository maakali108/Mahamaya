# FINAL SUPABASE SCHEMA AND MIGRATION AUDIT

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Scope:** Section 3.
**Method:** read-only `SELECT` against production via Supabase MCP; repository migration inspection.

---

## 1. Identity of the two projects (re-verified independently)

| | **Production** | **Shell** |
|---|---|---|
| Supabase name | `maharanimaa` | `Maharani-mart` |
| Project ref | **`gbxhmffsbsfhdrfuwurx`** | `fhrmsrumsraprvutrpeo` |
| Region | ap-south-1 | ap-south-1 |
| PostgreSQL | **17.6.1** | 17.11.0 |
| `public.products` | **103** | **0** |
| `public.orders` | **5** | **0** |
| `public.profiles` | **16** | **0** |

**Conclusion: `gbxhmffsbsfhdrfuwurx` is production. `fhrmsrumsraprvutrpeo` is an empty shell.**

The shell is not a staging copy and not a backup. It is **completely empty** (0/0/0). It is used only by the `Supabase Preview` CI check.

---

## 2. The `Supabase Preview` check provides zero schema assurance (P2)

`gh pr checks 157` reports:

```
Supabase Preview    skipping    0    https://supabase.com/dashboard/project/fhrmsrumsraprvutrpeo/branches
```

Two independent reasons this check cannot validate anything:

1. It is **skipped**, so it does not run.
2. Even if it ran, it targets `fhrmsrumsraprvutrpeo` — a project with **zero rows and no production schema**. A green result there would say nothing about production.

**Do not treat `Supabase Preview: skipping` as a risk signal in either direction.** It is inert. The real schema assurance comes from the `tests/*-db.test.ts` suites, which run against a local PGlite instance replaying the migrations.

---

## 3. There is no migration ledger (P0 operational finding)

A search for any migration-tracking table returns **nothing**:

| Table looked for | Result |
|---|---|
| `supabase_migrations.schema_migrations` | **absent** |
| any `*_migrations*` table in `public` | **absent** |

**Consequence:** the applied-migration state of production **cannot be read from the database**. It is known only by the forensic reconstruction recorded in `docs/supabase/` and re-verified this sprint. There is **no** automated guard that would detect "production is missing a migration that the code requires."

This is why the D-1…D-8 owner decisions are framed migration-by-migration rather than as a single "are we up to date?" question.

---

## 4. Known migration state (reconstructed, re-verified this sprint)

| Migration | Purpose | In production? | Evidence |
|---|---|---|---|
| `0082` | v1 `create_order_atomic` RPC | **yes** | live body inspected; advisory locks, `request_key`, `PACK_UNAVAILABLE` present |
| `0110` | (cost/stock admin) | **yes** | `admin_product_cost`, `admin_set_product_pack_stock` present |
| `0125` | — | **yes** | prior forensic pass |
| `0126` | ⛔ **never applied** | **no** | destructive; must not be applied |
| `0127` | pack-only refusal | **no** | refusal is nonetheless present in the live 0082 body (pre-`seller_offer_id` check) |
| `0128` | Business Admin + CA roles | **yes** | `assert_ca_report_access`, `is_chartered_accountant` present |
| `0129` | Account Overview RPC | **yes** | prior forensic pass; PR #156 merged the honest-fallback fix |
| `0130` | deferred | **no** | deferred by owner decision |
| `0131` | — | **yes** | prior forensic pass |
| `0132` | single-seller cardinality stop-check | **NO — required, absent** | **P0** |
| `0133` | invite-nonce hardening | **NO — required, absent** | **P0** |

### 0132 — required but absent (P0)

`tests/0132-*.test.ts` passes locally (including the two long-running cases: *"runs with seller offers present, reports them, and removes no offer row"* and *"stops when the single-seller cardinality index is absent"*). The migration is a **fail-closed stop condition**: it refuses to proceed if seller-offer rows exist. This is the guard that makes the single-seller conversion safe.

**Because it is not in production, that guard is not protecting production today.** Its absence is not currently causing harm (production has 1 seller and no marketplace offers), but it means the converted schema has no enforced invariant.

### 0133 — required but absent (P0)

`tests/invite-nonce-0133-db.test.ts` (14 tests) passes, including *"restores the pre-0133 body and re-opens the invite-insert failure"* (i.e. the test proves the pre-0133 state **is** broken and 0133 is the fix).

The finding: `account_invites.invite_nonce_hash` **does not exist** in production. The invite flow therefore cannot bind a nonce to an invitation in a tamper-evident way.

**Interactive verification:** `seller_account_invites` is also absent (`42P01`), which is consistent — the seller-invite table was never created, so its nonce column cannot exist either. **These are two separate gaps that happen to share a root cause** (the 0133 family was never applied).

---

## 5. Repository-vs-production schema compatibility

The repo contains `supabase/migrations/` with `0082`, `0110`, `0126`⛔, `0127`, `0130`(deferred), `0132`, `0133`. Production contains a **superset** of the older ones and a **subset** of the newer ones.

**The critical rule, restated because it is easy to violate:** *repository migrations are not the production schema.* Production was built partly out-of-band; several tables referenced in memory (`invoices`, `bills`, `buyer_identity_records`, `tax_policy_drafts`, `preview_order_coins`, `seller_account_invites`) **do not exist**, while others (`return_requests`, `return_request_events`, `order_item_legacy_stock_returns`) do.

### Verified present (this sprint)
`profiles` (id, role, full_name, phone, avatar_url, is_active, created_at, updated_at), `products`, `product_packs` (incl. `mrp`), `product_images`, `product_pack_images`, `orders`, `order_items`, `stock_movements`, `price_lists`, `cart_items`, `audit_logs` (uses `changed_by`, **not** `actor_id`), `auth.users`, `auth.identities` (**no** `identity_data`), `auth.mfa_factors`.

### Verified absent
`invoices`, `bills`, `buyer_identity_records`, `tax_policy_drafts`, `preview_order_coins`, `seller_account_invites`, `supabase_migrations`, and **every** GSTN / e-invoice / IRN / e-way / credit-note table.

### Column-shape corrections discovered (avoid these in future queries)
- `profiles` has **`is_active`**, not `status`. *(A query this sprint used `p.status` and got `42703`; corrected by reading `information_schema`.)*
- `products` has **no** ingredients / manufacturer / description column.
- `cart_items` has **no** `created_at`.
- `audit_logs` has **no** `actor_id` (use `changed_by`).

---

## 6. Migration ordering and conflict analysis

If 0132/0133 are ever applied, the order and preconditions are:

| Step | Migration | Precondition | Precondition met today? |
|---|---|---|---|
| 1 | `0132` | **No seller-offer rows may exist** (the migration stops if any do) | ⚠️ requires a `SELECT count(*)` on the seller-offer table immediately before applying |
| 2 | `0133` | `account_invites` table present | ⚠️ must be confirmed — 0133 alters it |
| — | `0126` | **never** | ⛔ do not apply |
| — | `0127` | superseded by live 0082 body behaviour | not required |
| — | `0130` | deferred by owner | do not apply |

**No ordering conflict exists between 0132 and 0133** — they touch disjoint objects (cardinality index vs invite nonce). They could be applied in either order, but 0132→0133 is the tested order.

**The conflict that *does* exist is 0133 vs. the absent `seller_account_invites`.** 0133 hardens the *retailer* invite table (`account_invites`), which **is** present. The seller invite table is a separate, unbuilt feature. Do not conflate them when writing the apply script.

---

## 7. Dependency map (what breaks if a migration is applied out of order)

```
products ──┬── product_packs ──┬── product_images        (FK product_id)
           │                   └── product_pack_images   (FK product_pack_id)
           ├── price_lists
           └── cart_items
                    │
orders ─────────────┴── order_items ──[TRIGGER]──► product_packs.stock_quantity
   │                        │
   │                        └──[TRIGGER] deduct_simple_pack_stock_for_order_item
   ├── stock_movements ──[TRIGGER apply_stock_movement]──► product_packs
   ├── audit_logs (changed_by)
   └── return_requests ── return_request_events
                                └── order_item_legacy_stock_returns
profiles ── auth.users
   └── role ∈ {super_admin, admin, business_admin?, chartered_accountant?, staff, salesman, retailer}
```

**23 triggers** exist on `orders` alone, including status-transition enforcement, snapshot immutability, self-checkout delivery-area enforcement, and stock release/restore on cancellation. **Any DDL touching `orders` must account for all of them.**

---

## 8. Rollback readiness

`supabase/rollbacks/` exists and contains reverse scripts. The `0133` test suite explicitly proves rollback:

> *"rollback > restores the pre-0133 body and re-opens the invite-insert failure"* — 2453 ms, passing.

That is unusually strong evidence: the rollback is **tested**, and the test asserts that rolling back **reintroduces a known failure** — i.e. it demonstrably returns the system to its prior state rather than to some third state.

**For 0132 there is no equivalent destructive-rollback proof**, because 0132 is itself a stop-guard; its rollback is a no-op removal of the guard.

---

## 9. Backup status — **STILL BLOCKED** (P0)

The owner decision **D-08** requires a real backup before any migration.

**No backup artifact has been produced this sprint.** The Supabase connector is `execute_query` (SELECT-only). It cannot run `pg_dump`, cannot copy to storage, and cannot create a branch. Therefore:

| D-08 requirement | Status |
|---|---|
| Artifact file | ❌ **none** |
| SHA-256 checksum | ❌ n/a |
| Timestamp | ❌ n/a |
| Retention period | ❌ not stated |
| **Isolated restore proof** | ❌ **not performed** |

**No backup claim is made anywhere in these reports.** The owner is directed to `docs/supabase/D08_OWNER_BACKUP_GUIDE.md` for the manual procedure. Until an artifact + checksum + timestamp + retention + an isolated restore **all** exist, applying 0132/0133 is not authorised.

> **Free-tier constraint:** the Supabase project is on the **Free plan**, with no credit card. Free-plan projects have **no point-in-time recovery**. A manual dump is the *only* recovery path. This raises D-08 from "nice to have" to "the single gating dependency for any production migration."

---

## 10. Safe maintenance-window plan (proposal — requires approval, not executed)

1. **T-24h:** owner runs `pg_dump` per `D08_OWNER_BACKUP_GUIDE.md`; records SHA-256, timestamp, retention.
2. **T-24h:** restore that dump into an isolated project; run `select count(*)` on products/orders/profiles; confirm 103/5/16. **This is the step that makes it a backup rather than a file.**
3. **T-1h:** `SELECT count(*)` on the seller-offer table → must be **0** for 0132.
4. **T-0:** apply `0132` → verify the guard is present → apply `0133` → verify `invite_nonce_hash` exists.
5. **T+5min:** re-run the full web suite against a replayed schema; confirm 305/4458.
6. **T+15min:** smoke-test §11 checklist.
7. **Abort criteria:** any count mismatch, any failed suite, any 5xx in the smoke test → roll back 0133 (tested), remove 0132 guard, restore from the step-1 dump if anything else moved.

**Nothing in this plan has been executed.** No maintenance window has been opened. No production DDL has been issued. `supabase db push` has **not** been run and must not be.

---

## 11. Findings summary

| # | Severity | Finding | Production impact | Fixed in code? | Verified in prod? |
|---|---|---|---|---|---|
| S1 | **P0** | No backup artifact exists (D-08) | No recovery path on Free plan (no PITR) | no | n/a |
| S2 | **P0** | `0132` absent | single-seller invariant unenforced | prepared, not applied | **verified absent** |
| S3 | **P0** | `0133` absent | invite nonce not tamper-evident | prepared, not applied | **verified absent** |
| S4 | P1 | No migration ledger | applied-state unknowable from DB | no | **verified absent** |
| S5 | P2 | `Supabase Preview` inert | false sense of schema assurance | no (CI config) | **verified skipping + empty** |
| S6 | P2 | Shell project empty 0/0/0 | none (it is unused) | n/a | **verified** |
| S7 | P3 | Column-shape drift vs memory (`is_active` not `status`) | query errors, no data risk | docs corrected | **verified** |

**No production mutation was performed in producing this audit.**
