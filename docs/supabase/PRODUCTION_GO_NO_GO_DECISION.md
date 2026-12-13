# Production Go / No-Go Decision (Task K)

**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`
**Decision: ⛔ `PRODUCTION GO-LIVE: NOT APPROVED`**

This is the single-page verdict. The evidence is in the nine companion documents.

---

## 1. The eight GO conditions

| # | condition | state | evidence |
|---|---|---|---|
| **1** | **D-08 genuine backup + restore rehearsal** | ⛔ **BLOCKED** | `D08_BACKUP_RESTORE_EVIDENCE.md` — no dump artifact obtainable with the tools available |
| **2** | **Error D fixed and verified on a restored clone** | ⛔ pending #1 | `0132` §2 is written, rehearsed on schema only; the postconditions have never run against production data |
| **3** | **Migration reconciliation finalised, no blind 0086** | ✅ **GREEN** | `MIGRATION_DEPENDENCY_AND_RECONCILIATION_FINAL.md` — production drift measured, not guessed |
| **4** | **Checkout RPC path proven** | ✅ **GREEN** (static + isolated) | `CHECKOUT_RPC_EXECUTION_AND_ACL_AUDIT.md` — 6/6 new auth tests, v2 probed |
| **5** | **Auth/privileged-account readiness** | ⚠️ implementation green, **production blocked by #2** | `AUTH_AND_PRIVILEGED_ACCOUNT_READINESS.md` |
| **6** | **RLS + role matrix verified** | ✅ **GREEN** | `FINAL_RLS_AND_ROLE_PERMISSION_MATRIX.md` — 114/114 tables, CA/BA contained |
| **7** | **Full regression green on final HEAD** | ⏳ to be re-run at final SHA | Task I |
| **8** | **Owner evidence pack + explicit approvals** | ⛔ pending | `OWNER_APPROVAL_CHECKLIST.md` — nothing signed |

**Four green, one partial, three red.** Go-live requires **all eight**.

---

## 2. Why it is not approved — in plain language

1. **There is no backup.** A repair that cannot be rolled back is not a safe
   repair. The tools available can *read* production and cannot *dump* it. Until
   the owner takes a real dump and restores it into an isolated PostgreSQL 17,
   nobody knows that a restore would work.

2. **Production is a hybrid that matches no commit.** It has **no migration
   ledger**, its checkout function is the pre-0127 body, and its auth layer is
   post-0129. The `0132`/`0133` SQL has never run against *that* database. It is
   written to be safe (preconditions, dual-shape, exact-once anchors,
   self-asserting postconditions) but "safe by construction" is not "verified".

3. **Retailer signup is genuinely broken.** `handle_new_user` reads a table
   (`seller_account_invites`) that was dropped. The fix exists and is reviewed,
   but it is not applied — applying it is exactly what #1 gates.

---

## 3. What IS safe to say yes to today

| safe now | why |
|---|---|
| PR #158 can be opened and left unmerged | docs + one new test; no production effect |
| the owner can take the D-08 dump | the only action that unblocks everything |
| the two identity decisions (C-1, D-1) can be made | they need no code |
| the abandoned project can stay untouched | deleting it now would destroy the only ledger |

## 4. What must NOT happen

- ❌ run `supabase db push` on production (no ledger → full-chain replay)
- ❌ run 0126 (marketplace) at any time
- ❌ replay 0127 over the live body
- ❌ apply 0130/0086 blindly
- ❌ grant `v2` to anyone
- ❌ create a second Super Admin
- ❌ merge or deploy on the strength of this document

---

## 5. The path to APPROVED

```
 [owner] take D-08 dump ─────────────► sha256 + encrypted + retained
 [owner] restore into isolated PG17 ─► all §4 counts match ── GATE 1,2
 [owner] approve 0132 ───────────────► apply to a RESTORED CLONE first
              └─ postconditions green? ─► then production, with the down-script ready
 [owner] approve 0133 ───────────────► after 0132 postconditions
 [agent] full suite + tsc + eslint + build on final HEAD ── GATE 7
 [owner] sign OWNER_APPROVAL_CHECKLIST §F ──────────────── GATE 8
 ───────────────────────────────────────► PRODUCTION GO-LIVE: APPROVED
```

## 6. Final line

> **PRODUCTION GO-LIVE: NOT APPROVED**

Reason: GO conditions **1, 2, 5, 8** are unmet. The blocking dependency is the
**D-08 backup and restore rehearsal**, which cannot be produced with the
read-only tools available to this session and must be executed by the owner.

No production change was made in producing this decision.
