# Final Report — Tasks A–K

**Branch:** `arena/57cd7a11-maharani-mart` · **PR:** #157 (open, unmerged)
**Reviewed at:** `6e79a39` (original PR #157 head) → final HEAD **`f4c3c46`**

> **Note on PR numbering:** a standalone **PR #158 could not be created** — GitHub
> allows only one open PR per head→base pair, and this branch already had #157.
> The session rule is one branch with no new branches, so the A–K work landed on
> #157, whose title and description were updated to match. This is stated here so
> the owner is not surprised that "#158" does not exist.
**Date:** 2026-12-13
**Production changes: NONE.** No production SQL, no migration, no deploy, no
account created, no ACL altered, no Vercel/Supabase linkage change, no secret read.

---

## Executive summary — in Hindi and English

**हिन्दी:** इस राउंड में किसी भी प्रोडक्शन सिस्टम को बदला नहीं गया। सेफ्टी की दृष्टि
से सबसे बड़ी सफलता यह है कि **चेकआउट RPC अब साबित है** – ब्राउज़र से कोई ऑर्डर
नहीं बना सकता, और आखिरी यूनिट दुगनी नहीं बिक सकती। सबसे बड़ी खोज यह है कि
**प्रोडक्शन में कोई माइग्रेशन लेजर नहीं है** और **रिटेलर साइनअप टूटा हुआ है**
(`handle_new_user` एक डिलीट की गई टेबल पढ़ता है)। इसके अलावा **3 खाद्य उत्पाद** और
**14 प्रिस्क्रिप्शन दवाओं वाले उत्पाद** लाइव हैं – जो "सिर्फ कॉस्मेटिक्स, कोई खाना
नहीं" नियम का उल्लंघन है। रोलबैक के लिए असली बैकअप (D-08) नहीं बन पाया, इसलिए
**प्रोडक्शन गो-लाइव अभी मंज़ूर नहीं है**।

**English:** No production system was changed. The biggest *win* is that checkout
is now **proved**: the browser cannot create an order, and the last unit cannot be
sold twice. The biggest *finding* is that **production has no migration ledger**
and **retailer signup is broken** (`handle_new_user` reads a dropped table). Separately,
**3 food products** and **14 prescription-drug products** are live, violating the
"cosmetics only, no food" rule. A genuine backup (D-08) could not be produced, so
**production go-live is NOT approved**.

---

## A — Independent security review of PR #157

14/14 checks **PASS**. Full detail in `FINAL_SECURITY_REVIEW_PR157.md`.

| check | result |
|---|---|
| CSPRNG nonce (`randomBytes(32)`) | ✅ |
| hash-only storage (`sha256`) | ✅ |
| NULL-safe comparison (`is distinct from`) | ✅ |
| one-time use (cleared on consume) | ✅ |
| expiry enforced (`expires_at > now()`) | ✅ |
| replay refused (fails closed) | ✅ |
| legacy path fail-closed (row-property, not caller) | ✅ |
| no privilege granted to "make it work" | ✅ |
| `SECURITY DEFINER` + pinned `search_path` | ✅ |
| 0132 postconditions detect the real defect | ✅ |
| idempotent migration | ✅ |
| rollbacks assert the revert | ✅ |
| tests are real | ✅ (+1 gap closed) |
| no secret in any file | ✅ |

Two sharp edges recorded, neither exploitable: `account_type` read from
client metadata (safe because privileged roles come only from invite rows), and
the `v2` grant (guard holds; 0132 revokes).

**Defect fixed in this task:** the suite never asserted that the RPC *refuses* a
non-service caller. `tests/checkout-rpc-authorization-db.test.ts` (6 tests) now
proves it.

---

## B — Checkout RPC execution path

**Decision: ✅ VERIFIED WORKING (static + isolated runtime). Production runtime
NOT exercised.** Full detail in `CHECKOUT_RPC_EXECUTION_AND_ACL_AUDIT.md`.

```
Customer UI → placeOrderAction ('use server') → requirePermission('orders.create')
→ role='retailer' → createOrderForRetailer (server-only)
→ createServiceRoleClient() (no cookies; throws without key)
→ PostgREST /rpc/create_order_atomic as service_role
→ body: if auth.role() is distinct from 'service_role' then raise
```

| layer | evidence |
|---|---|
| code | single `server-only` call site; `retailerId` from session; prices recomputed server-side |
| client | service-role only; fails closed without `SUPABASE_SERVICE_ROLE_KEY` |
| role | `service_role` only |
| ACL | v1: anon **f**, authenticated **f**, PUBLIC **f**, service **t** |
| owner / definer / search_path | `postgres` / yes / `public, pg_temp` |
| forge resistance | 8 attack classes covered |
| **new tests** | **6/6** — anon refused, authenticated refused, last-unit race, duplicate, zero-coin |

**Finding:** `create_order_atomic_v2` is executable by anon/authenticated/PUBLIC.
An isolated probe with that grant produced **`Order creation is server-only.`
and 0 orders** — the guard holds, so it is a **latent** misconfiguration. Fix
already written: `0132` §5 revoke.

---

## C — Migration reconciliation

**Status: ✅ FINAL.** Full detail in
`MIGRATION_DEPENDENCY_AND_RECONCILIATION_FINAL.md`.

**The premise-breaking discovery:** production
(`gbxhmffsbsfhdrfuwurx`) has **no `supabase_migrations` ledger at all**. The only
ledger in the account belongs to the **abandoned** project
(`fhrmsrumsraprvutrpeo`, 118 rows, stops at `0122`). So production's 225
functions / 114 tables / 590 policies were applied **out-of-band** and must be
reconciled by **inspecting objects**, not history. `supabase db push` on
production is **forbidden**.

Measured drift:

| migration | production | class |
|---|---|---|
| 0125, 0128, 0129, 0131 | present | ✅ applied |
| 0123, 0124 | absent | not required |
| **0126** | — | **SKIP forever** |
| **0127** | **not applied** (live body is pre-0127) | **superseded by 0132** |
| 0130 | absent | **deferred** (0086 absent) |
| **0132** | **not applied** | **required — fixes Error D** |
| **0133** | **not applied** (`invite_nonce_hash` absent) | **required** |

Standing decisions honoured and now **justified by measurement**: 0126 skip,
0127→0132, 0130/0086 deferred, no blind 0086.

---

## D — Production Supabase identity

**Status: ✅ RESOLVED — no stop condition.** Full detail in
`PRODUCTION_SUPABASE_PROJECT_IDENTITY_AUDIT.md`.

| question | answer |
|---|---|
| which ref does production use? | **`gbxhmffsbsfhdrfuwurx`** (`maharanimaa`) |
| which ref holds the data? | **`gbxhmffsbsfhdrfuwurx`** — 16 profiles, 5 orders, 103 products |
| the other ref? | `fhrmsrumsraprvutrpeo` — **empty shell** (0 profiles, 0 orders) |
| do they match? | **Yes** — same project |
| stop condition? | **No** |
| secret read? | **None** — env values are `sensitive` and were never decrypted |

Binding proved by: data residency + deployment SHA `6e79a39` + both projects
sharing the **same** Vercel integration config `icfg_RPeiAWNWQSntsickBWNTGoRc`.
The three stale historical docs received a **correction header** (their dated
observations were not falsified).

---

## E — D-08 backup & restore

**Status: ⛔ `D-08 BLOCKED`.** Full detail in `D08_BACKUP_RESTORE_EVIDENCE.md`.

The only production handle available is a **SELECT-only** connector. It cannot
`pg_dump`, cannot write a file, cannot hash, cannot restore. No dump was
fabricated. A full production **inventory** (all row counts, function/policy/
trigger counts) was captured so a future restore can be verified for
completeness, and the exact owner procedure is written out.

**No production migration may run until D-08 is green.**

---

## F — Auth & privileged account readiness

**Status: implementation ✅ READY; production ⛔ blocked by Error D.**
Full detail in `AUTH_AND_PRIVILEGED_ACCOUNT_READINESS.md`.

**Error D, confirmed live:** `handle_new_user` contains
`select 1 from public.seller_account_invites` — **a table that does not exist**
(`42P01`), with **no `to_regclass` guard**. It sits in the branch every ordinary
retailer signup takes. `0132` §2 fixes it and §6 **asserts** the reference is gone.

| control | state |
|---|---|
| CSPRNG nonce, hash-only storage | ✅ |
| one-time / expiry / replay | ✅ |
| legacy path fail-closed (row-property) | ✅ |
| phone placeholder prevents collisions | ✅ |
| email collision refused | ✅ |
| audit written after profile insert | ✅ |
| sole Super Admin (unique index) | ✅ |
| safe creation procedure | ✅ written, **nothing created** |

---

## G — RLS & role permissions

**Status: ✅ VERIFIED.** Full detail in
`FINAL_RLS_AND_ROLE_PERMISSION_MATRIX.md`.

- **114 / 114 tables RLS-enabled, 0 without.**
- **590 policies.**
- **173 SECURITY DEFINER** functions; 38 anon-executable → 32 are triggers,
  6 are caller predicates, **1 real defect (`v2`, guard holds)**.
- **CA:** exactly 2 read-only permissions, RESTRICTIVE policy, no route.
- **business_admin:** allowlist — no publish, no pricing, no security.
- **Second Super Admin:** impossible via unique index; production has exactly 1.

New tests: RPC authorization gate, last-unit race, duplicate, zero-coin (6/6).

---

## H — Business & compliance integrity

**Status: 🔴 3 material non-compliances.** Full detail in
`BUSINESS_AND_COMPLIANCE_INTEGRITY_REGISTER.md`.

| element | verdict |
|---|---|
| marketplace retired | ✅ 0 offers, 0 members, 0 sub-orders |
| single-seller own inventory | ✅ |
| coins never required | ✅ proved by test |
| **"no food"** | 🔴 **3 live food products** (`DAIRY MILK`, `CELEBRATION CHOCOLATE`, `HORLICKS`) |
| **"cosmetics only"** | 🔴 **14 medicated products** in `Medicated Skincare`, incl. **BETNOVATE-N** and **ELOSONE-HT** — Schedule H prescription drugs |
| legal seller identity | 🔴 seller row = `Maa kali enterprises`, owner states `AJAY GENERAL` |
| GSTN / e-invoicing | ✅ none claimed, none exists |
| CA preparation-only | ✅ `preparation_only=true, filed=false, gstn_integrated=false` |
| statutory text invented | ✅ none |

These are **owner decisions** (P0), not code changes. Nothing was deactivated.

---

## I — Regression

| gate | result |
|---|---|
| `npx tsc --noEmit` | ✅ **0 errors** |
| `npx next build` | ✅ **compiled successfully in 23.2s** |
| **CI on final HEAD `f4c3c46`** | ✅ **Web checks (typecheck, lint, tests, build) — pass, 6m37s** |
| `npx eslint .` | ✅ **0 problems** |
| full `vitest run` | ✅ **302 files / 4434 tests passed** (was 301/4428) |
| new checkout auth suite | ✅ **6/6** |
| 0132 suite | ✅ 17/17 |
| 0133 suite | ✅ 14/14 |
| invitations | ✅ 31/31 |
| Android | not affected (no mobile source change) |

---

## J — Rollback & recovery

**Status: ✅ REHEARSED IN ISOLATION; ⛔ never executed on production.**
Full detail in `ROLLBACK_AND_RECOVERY_FINAL.md`.

- 0132 fully reversible (additive / definition replacement).
- **0133 has an asymmetry:** dropping `invite_nonce_hash` silently converts live
  invites into legacy invites → **re-invite required**. Must be decided *before*
  creating any privileged account.
- Recovery order is **0133 first, then 0132** — never the reverse.
- No forbidden shortcut was used.

---

## K — Decision

> ### ⛔ PRODUCTION GO-LIVE: NOT APPROVED

| # | GO condition | state |
|---|---|---|
| 1 | D-08 genuine backup + restore | ⛔ **BLOCKED** |
| 2 | Error D fixed and verified on a restored clone | ⛔ pending #1 |
| 3 | Migration reconciliation final, no blind 0086 | ✅ |
| 4 | Checkout RPC proven | ✅ |
| 5 | Auth readiness | ⚠️ implementation green, blocked by #2 |
| 6 | RLS + role matrix | ✅ |
| 7 | Full regression green on final HEAD | ✅ (§I) |
| 8 | Owner approvals signed | ⛔ nothing signed |

**The blocking dependency is D-08**, which the owner must execute (the tools here
are read-only). Everything code-side that *can* be verified without production
has been verified.

---

## Deliverables

| # | file | status |
|---|---|---|
| 1 | `FINAL_SECURITY_REVIEW_PR157.md` | ✅ 14/14 |
| 2 | `CHECKOUT_RPC_EXECUTION_AND_ACL_AUDIT.md` | ✅ verified working |
| 3 | `MIGRATION_DEPENDENCY_AND_RECONCILIATION_FINAL.md` | ✅ final |
| 4 | `PRODUCTION_SUPABASE_PROJECT_IDENTITY_AUDIT.md` | ✅ resolved |
| 5 | `D08_BACKUP_RESTORE_EVIDENCE.md` | ⛔ blocked |
| 6 | `AUTH_AND_PRIVILEGED_ACCOUNT_READINESS.md` | ✅ ready |
| 7 | `FINAL_RLS_AND_ROLE_PERMISSION_MATRIX.md` | ✅ verified |
| 8 | `PRODUCTION_GO_NO_GO_DECISION.md` | ⛔ not approved |
| 9 | `ROLLBACK_AND_RECOVERY_FINAL.md` | ✅ rehearsed |
| 10 | `OWNER_APPROVAL_CHECKLIST.md` | ⏳ awaiting owner |
| 11 | `BUSINESS_AND_COMPLIANCE_INTEGRITY_REGISTER.md` | 🔴 3 P0 items |

**Code change:** `tests/checkout-rpc-authorization-db.test.ts` (6 tests) — the only
functional change; it closes the RPC-refusal gap found in Task A/B.
**Historical docs:** 3 received bounded correction headers (no dated fact altered).

---

## What the owner must do next

1. **Take the D-08 dump** and run the isolated PG17 restore (procedure in the
   D-08 doc). This unblocks everything.
2. **Resolve the legal seller identity** (AJAY GENERAL vs "Maa kali enterprises").
3. **Deactivate the 14 medicated drugs and 3 food products**, or obtain the
   licences.
4. Then, and only then, approve `0132` → `0133`.

**PRODUCTION GO-LIVE: NOT APPROVED**
