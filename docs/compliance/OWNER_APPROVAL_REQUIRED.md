# OWNER APPROVAL REQUIRED

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Launch target:** 2026-12-14

> **Nothing in this document has been executed.**
> Every item below is a **proposed action awaiting the owner's separate, explicit, written approval.** The standing rule for this sprint is absolute: *no production change without separate explicit owner approval — the deadline does not authorise bypass.*

---

## How to use this document

Each item has: **what will happen**, **why**, **the exact command/action**, **rollback**, and **what happens if you decline**. Approve by replying with the item number(s). You may approve some and refuse others.

---

# TIER 1 — Act today, or launch cannot proceed

## APPROVAL 1 — Run and verify a production backup (D-08)

**Why:** Supabase Free plan has **no point-in-time recovery**. A manual dump is the only recovery path. Without it, every subsequent change is irreversible.

**Proposed action (owner performs; agent cannot — the connector is SELECT-only):**
1. Follow `docs/supabase/D08_OWNER_BACKUP_GUIDE.md` to dump `gbxhmffsbsfhdrfuwurx`.
2. Record: artifact filename, **SHA-256**, timestamp, retention period.
3. **Restore into an isolated project** and verify `products=103`, `orders=5`, `profiles=16`.

**Rollback:** none needed (read-only export).

**If you decline:** no production migration may be applied, and P0-6 cannot be cleared.

---

## APPROVAL 2 — Enrol MFA on privileged accounts

**Why:** super_admin, the unintended admin and your GitHub/Vercel owner account all have **0 MFA factors**. One compromised mailbox = full platform control.

**Proposed action (owner performs, in the Supabase dashboard and on GitHub):**
1. Supabase → Authentication → Users → `maakalienterprisesb2b@… (owner-named in brief)` → enrol TOTP.
2. GitHub → Settings → Password and authentication → enable 2FA for `mahakali108`.
3. Vercel → Account → enable 2FA.
4. Store recovery codes offline.

**Rollback:** remove the factor in the same dashboard.

**If you decline:** launch proceeds with single-factor control of the business.

---

## APPROVAL 3 — Confirm or deactivate the unintended admin

**Why:** `k…455060@…` (see Supabase dashboard; display name withheld) holds `admin`, is active, and can change stock, read cost prices, move wallet balances and read GST preparation data.

**Proposed action — Option A (deactivate, reversible):**
```sql
-- PROPOSED ONLY. NOT EXECUTED. Requires approval.
update public.profiles
   set is_active = false, updated_at = now()
 where id = 'f34167cb-879b-45e0-b129-7648215b82b3'
   and role = 'admin';
```
**Rollback:** `set is_active = true` — same predicate.

**Proposed action — Option B (do nothing):** reply "the current admin is an intended operator" and I will record it in the intended-state table.

**If you decline to decide:** the account keeps full admin capability into launch.

---

## APPROVAL 4 — Withhold the three medicated SKUs

**Why:** Schedule H/H1 status is **undetermined** for BETNOBATE C, BETNOBATE N, ELOSONE HT. The DB has no composition/licence/Schedule column and the pack images are unreachable from this environment.

**Proposed action:**
```sql
-- PROPOSED ONLY. NOT EXECUTED.
update public.products set is_active = false
 where id in ('f4493f17-3a1d-4f8c-bf2e-15dcd77d50a7',
              'd472c3c8-43b3-4874-a178-02e13b9128ac',
              'b49937ff-56d5-41af-b216-914b5ae626ed');
```
The stock trigger **re-checks `is_active`**, so deactivation blocks sale immediately — no cart or order cleanup needed.

**Rollback:** `set is_active = true`.

**Consequence:** BETNOBATE N has **20 units in a live cart**. That customer will hit `PACK_UNAVAILABLE`. Decide the message.

**If you decline:** three topical medicinal products sell without established statutory classification.

---

## APPROVAL 5 — Approve the merge of PR #157

**Why:** production runs `a1efa768` (PR #156). PR #157 (`c98289a`) contains the phase-2 P0 fixes and is green on CI.

**Proposed action:** you merge PR #157 into `main`. Vercel auto-deploys `main`.

**This agent will not merge** — merging is explicitly unauthorised for this session.

**Rollback:** Vercel → Deployments → promote the previous production deployment `dpl_DCN2mRk4cUs5CdZsfMvRow6fG86X` (marked `isRollbackCandidate: true`).

**If you decline:** production keeps the pre-fix code.

---

# TIER 2 — Needed before the items that follow, not before launch

## APPROVAL 6 — Apply `0132` then `0133`

**Prerequisite:** Approval 1 complete (backup verified by isolated restore).

**Proposed action:**
1. `select count(*)` on the seller-offer table → **must be 0** (0132 stops otherwise).
2. Apply `0132` → verify the guard exists.
3. Apply `0133` → verify `account_invites.invite_nonce_hash` exists.
4. Re-run the web suite → expect 305/4458.

**Explicitly forbidden:** `supabase db push`. Applications are manual and one-at-a-time.

**Rollback:** `0133` rollback is **tested** (*"restores the pre-0133 body and re-opens the invite-insert failure"*). `0132` rollback = drop the guard.

**If you decline:** the single-seller invariant stays unenforced and invites stay non-tamper-evident.

---

## APPROVAL 7 — Resolve the food-exclusion contradiction

**Why:** the frozen model says *"cosmetics + non-food FMCG only, no food"*, but three food/beverage SKUs are active and orderable.

**Proposed action — choose one:**
- **(a)** deactivate the three food SKUs (`042efe73…`, `db543f0a…`, `a3c7020e…`), or
- **(b)** restate the business model in writing to permit food.

**If you decline:** the catalogue contradicts its own governing rule.

---

## APPROVAL 8 — Publish a customer-facing invoice disclosure

**Why:** customers will receive no tax invoice. If they are not told before paying, that is a consumer-protection and GST exposure.

**Proposed action:** publish a short, truthful notice (e.g. on the checkout and order-confirmation screens and in the policies) stating that a GST invoice is issued manually / not currently issued.

**Status:** this is a **legal policy publication** — explicitly **out of scope** for this sprint. It needs your written wording, and probably the CA's.

**If you decline:** customers discover the gap after payment.

---

# TIER 3 — Design decisions to settle before creating accounts

## APPROVAL 9 — Business Admin and CA accounts

**Why:** `Maharaniownerb2b@… (owner-named)` and `maharanicab2b@… (owner-named in brief)` **do not exist**. The brief says *"do not create the Business Admin or CA accounts"* — so this is a design approval, not an execution one.

**Unresolved design question (must answer first):** `is_admin_or_above()` returns true only for `super_admin`/`admin`; `business_admin` is **excluded**. A Business Admin created today would be **unable to use admin surfaces**. Decide the intended privilege set before creating anything.

**Proposed action:** none yet. Reply with the intended capability list for each role.

---

## APPROVAL 10 — HSN + CA determinations

**Proposed action:** commission from the CA:
- HSN for all six flagged SKUs (currently NULL)
- the GST-rate basis (rate is stored as 5.00, justification absent)
- Section 52 TCS applicability (currently *"PENDING a written CA determination"* in the live function)
- place-of-supply rules for IGST vs CGST/SGST
- Schedule classification of the three medicated SKUs

---

## APPROVAL 11 — Optional: wire `statutoryBlockIsComplete()`

**Why:** it is described in a comment as a gate but is **never called**. Moot while `ready:false`, but latent.

**Proposed action (code-only, safe):** add a test asserting no invoice route can render unless `statutoryBlockIsComplete()` is true.

**If you decline:** no functional change today.

---

## APPROVAL 12 — Data-quality cleanups

**Proposed action (each separately approvable):**
- replace the three literal-string barcodes with real EAN/GTIN or NULL
- review DAIRY MILK's ₹800 price against its "20MRP" name
- populate the empty `brand` field on 4 SKUs

**If you decline:** cosmetic/operational noise persists.

---

# What this agent will NOT do, under any circumstance, without a new explicit instruction

| Forbidden | Status |
|---|---|
| Merge PR #157 | **not done** |
| Deploy or promote to production | **not done** |
| Any production SQL mutation / DDL / DML / RPC write / seed | **not done** |
| Change Supabase or Vercel env vars | **not done** |
| Change any product, stock, price, GST, HSN, seller or order record | **not done** |
| Create / invite / revoke / promote / demote / reset any account | **not done** |
| Change Super Admin / Business Admin / CA permissions | **not done** |
| Publish legal policies, invoices, GST settings or compliance declarations | **not done** |
| `supabase db push` | **not done** |
| Request or store any password, OTP or token | **not done** |

Proof of non-mutation: `git status --porcelain` is **empty** apart from these documentation files; no write statement was issued against production this sprint.

---

# Recommended order for today

1. **Approval 1** (backup + verified restore) — everything else depends on it.
2. **Approval 2** (MFA) — fastest, highest value, twenty minutes.
3. **Approval 3** (unintended admin) — one question to answer.
4. **Approval 4** (withhold medicated trio) — protects you legally.
5. **Approval 5** (merge) — ships the fixes.
6. Approvals 6–8 — before real traffic.
7. Approvals 9–12 — post-launch.

**If only 1, 2, 4 and 5 are done today, tomorrow's launch is defensible. If none are done, it is not.**
