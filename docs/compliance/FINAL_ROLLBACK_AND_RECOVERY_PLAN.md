# FINAL ROLLBACK AND RECOVERY PLAN

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Scope:** Sections 3, 11, 12.
**Status:** all procedures are **prepared, not executed.**

> **The governing constraint:** this plan is written for a Supabase **Free plan with no credit card, therefore no point-in-time recovery.** Every recovery path below depends on a *manual dump*. If the dump does not exist, most of this plan is fiction. **Approval 1 is the precondition for the whole document.**

---

## 1. Recovery inventory — what actually exists

| Layer | Recovery mechanism | Verified? | Time to restore |
|---|---|---|---|
| **Application code** | Vercel deployment promote (previous `dpl_*`) | ✅ `dpl_DCN2mRk4cUs5CdZsfMvRow6fG86X` is a live rollback candidate | seconds |
| **Database** | manual `pg_dump` | ❌ **artifact does not exist** | hours (and currently impossible) |
| **PITR** | ❌ not available (Free plan) | ✅ confirmed | n/a — **does not exist** |
| **Migration 0133** | tested rollback script | ✅ *"restores the pre-0133 body and re-opens the invite-insert failure"* (passing) | minutes |
| **Migration 0132** | drop the guard | ✅ trivial (it is a stop-condition, not a data change) | minutes |
| **Deleted products/orders** | soft-delete only (`is_active`) | ✅ schema uses `is_active`, not hard delete | instant |
| **Deleted auth users** | ❌ only via backup | ❌ | hours + data loss |
| **Storage objects (product images)** | ❌ not covered by `pg_dump` | ❌ **see §6** | unknown |

---

## 2. Rollback by scenario

### R1 — Bad deploy (code regression in production)

```
1. Vercel → Project maharanitraders → Deployments
2. Find dpl_DCN2mRk4cUs5CdZsfMvRow6fG86X  (sha a1efa768, isRollbackCandidate: true)
3. → "Promote to Production"
4. Verify: /api/health returns 200; retailer login works
```
**Time:** ~30s. **Data loss:** none. **Reversible:** yes (re-promote forward).

This is the **only fully-automated, proven recovery path in the system.** It should be rehearsed before launch.

### R2 — Migration `0133` goes wrong

`supabase/rollbacks/` contains a tested reverse script. The test suite **proves** it:

> `tests/invite-nonce-0133-db.test.ts` → *"rollback > restores the pre-0133 body and re-opens the invite-insert failure"* — 2453 ms, **passing**.

**Why this test is unusually trustworthy:** it asserts that rolling back **reintroduces a known failure**. A rollback that merely "didn't error" could have silently done nothing; this one demonstrably returns the system to its *prior broken state*, which is the definition of correct rollback.

**Time:** minutes. **Data loss:** none (adds/removes a nullable column + function body).

### R3 — Migration `0132` goes wrong

`0132` is a **stop-guard**: it refuses to proceed if seller-offer rows exist. Its failure mode is *refusing to apply*, which is safe. Rollback = drop the guard.

**Time:** seconds. **Data loss:** none.

### R4 — Someone applies `0126` ⛔ (catastrophic)

`0126` is marked **destructive and never-applied** in every prior audit. If it is ever applied:

**There is no in-database undo.** Recovery requires the D-08 dump. **This is exactly why D-08 is P0.**

**Preventive control:** do not give any automated process a path to run migrations. `supabase db push` is **forbidden** for this project and must remain forbidden.

### R5 — Stock corruption (wrong `stock_quantity`)

**Not backed by a ledger you can replay.** `stock_movements` exists with `trg_stock_movements_immutable` (blocks UPDATE/DELETE) and `apply_stock_movement` (BEFORE INSERT). So movements are append-only and audit-able, but the ledger is an *application* ledger, not a bitemporal one.

**Recovery:** reconstruct by replaying `stock_movements` from a known-good point. **This has not been tested and should not be assumed to work.** Recorded as an **untested recovery path** (P1).

### R6 — Orders wrongly cancelled (stock was restored)

`trg_release_stock_on_order_cancel` + `trg_restore_simple_stock_on_cancel` fire on `status='cancelled'`. A wrongly-cancelled order **has already restored its stock.**

**Recovery:** un-cancel (status transition back) — but `trg_enforce_order_status_transitions` may forbid the reverse transition. **Untested.** Do not assume.

### R7 — Accidental account deletion

❌ **No recovery without the dump.** Auth users are not soft-deleted. There is no `deleted_at` on `auth.users`.

**This is why Approval 3 proposes `is_active = false`, not `DELETE`.** Deactivation is reversible; deletion is not.

---

## 3. Pre-launch rehearsal (recommended, cheap, high value)

Do these **before** launch day, not during it:

| Rehearsal | How | Success criterion |
|---|---|---|
| R1 deploy rollback | promote `a1efa768` deployment in a preview scope, then promote `c98289a` back | site serves correctly after each |
| D-08 restore | restore the dump into an isolated project | 103 / 5 / 16 |
| **Dry-run of the smoke test** | §`FINAL_LAUNCH_DAY_CHECKLIST.md` against the preview deployment | every step passes |

**A rollback you have never performed is a hypothesis, not a plan.**

---

## 4. Incident decision tree

```
Something is wrong in production
            │
            ├─ Is the site down / 5xx / blank?
            │      └─► R1: promote previous deployment. 30s. Do this FIRST,
            │            ask questions after.
            │
            ├─ Is data wrong (stock, orders, prices)?
            │      ├─ Is it a single record? → fix forward, log in audit_logs.
            │      └─ Is it broad? → STOP. Do not touch the DB.
            │                         Escalate to D-08 restore decision.
            │
            ├─ Was a migration just applied?
            │      ├─ 0133 → R2 (tested).
            │      ├─ 0132 → R3.
            │      └─ anything else → STOP immediately. D-08.
            │
            └─ Security concern (unauthorised access)?
                   ├─ Deactivate the profile (is_active=false) — reversible.
                   ├─ Rotate SUPABASE_SERVICE_ROLE_KEY in Vercel.
                   ├─ Force sign-out (revoke sessions).
                   └─ Then investigate via audit_logs.
```

**The single most important line in this tree:** *"STOP. Do not touch the DB."* Most amateur incidents are made worse by a second, panicked mutation.

---

## 5. Who can execute what

| Action | Requires | Cannot be done by |
|---|---|---|
| Promote previous deploy | Vercel UI access (owner) | agent |
| Restore dump | Supabase dashboard / psql (owner) | agent (SELECT-only connector) |
| Apply migration | owner, manually, one at a time | agent |
| Deactivate a profile | owner-approved SQL | agent without approval |
| Rotate service key | Vercel + Supabase dashboards (owner) | agent |

**This agent cannot perform any recovery action.** Its connector is read-only. That is by design and is correct for an audit role — but it means **the owner is the sole recovery operator.** The owner should therefore *personally rehearse* R1 and the D-08 restore.

---

## 6. Gap: storage objects are not covered by `pg_dump`

`pg_dump` captures the **database**, including `product_images.image_url`. It does **not** capture the **files** in Supabase Storage (`product-images` bucket).

If the bucket is lost, the database will hold URLs pointing at nothing. 7 image rows exist for the six flagged products; 103 products exist overall.

**Recommended (owner action):** the D-08 backup should also snapshot the `product-images` bucket. `docs/supabase/D08_OWNER_BACKUP_GUIDE.md` should be checked for whether it covers storage — **this audit could not confirm it does.**

**Severity:** P1. Losing images degrades the catalogue but does not corrupt financial records.

---

## 7. What is *not* recoverable, stated plainly

| Item | Why not recoverable |
|---|---|
| Data changed between the last dump and the incident | **no PITR** — everything since the dump is gone |
| Hard-deleted auth users | no soft delete, no PITR |
| Applied destructive migration (`0126`) | no undo, dump-only |
| Storage objects | outside `pg_dump` (unless separately snapshotted) |

**The RPO is "whenever the last manual dump was taken."** If the owner takes a dump today and never again, the RPO on launch day is one day. **That is a business decision the owner must make consciously**, not a technical detail to discover during an incident.

---

## 8. Summary

| Severity | Item |
|---|---|
| **P0** | No dump exists → RPO undefined, most scenarios unrecoverable |
| **P0** | No PITR on Free plan → every incident is a full-restore decision |
| P1 | Storage bucket not covered by `pg_dump` |
| P1 | Stock-ledger replay untested |
| P1 | Un-cancel transition untested |
| ✅ | Deploy rollback proven and fast (30s) |
| ✅ | 0133 rollback tested and assertively proven |
| ✅ | Soft-delete (`is_active`) used instead of destructive delete |
| ✅ | `audit_logs` + immutable `stock_movements` give a forensic trail |
