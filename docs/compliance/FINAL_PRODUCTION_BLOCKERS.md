# FINAL PRODUCTION BLOCKERS

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Launch target:** 2026-12-14
**Purpose:** the definitive list of what stands between the current state and a safe launch.

---

## Decision headline

> **The code is ready. The production system is not.**
>
> Every code gate is green on the exact PR HEAD. The blockers are **production state, owner approvals, statutory classification and recovery capability** — none of which can be resolved by writing more code.

---

## P0 — blocking launch

### P0-1 — PR #157's fixes are not deployed

Production is serving commit **`a1efa768e60f1b94220a303569e1c7a0154425b5`** (PR #156, `main`).

```
dpl_DCN2mRk4cUs5CdZsfMvRow6fG86X   target=production   gitSource.sha=a1efa768…
```

PR #157 (`c98289a`) contains the phase-2 P0 fixes and is **open, unmerged, undeployed**. The Vercel project is git-linked to `main`, so merging is what triggers production deployment.

**Owner action:** approve the merge. This audit will **not** merge (explicitly unauthorised).

---

### P0-2 — No backup exists (D-08), on a plan with no point-in-time recovery

| D-08 requirement | Status |
|---|---|
| Artifact | ❌ none |
| SHA-256 | ❌ |
| Timestamp | ❌ |
| Retention | ❌ |
| Isolated restore proof | ❌ |

Supabase project is **Free plan, no credit card → no PITR**. A manual dump is the *only* recovery path.

**This is the single gating dependency for every production change.** While it is missing, *any* mutation has no rollback.

**Owner action:** execute `docs/supabase/D08_OWNER_BACKUP_GUIDE.md`, then **prove the restore into an isolated project and confirm 103 products / 5 orders / 16 profiles.**

---

### P0-3 — An unintended active `admin` account exists

`k…455060@…` (see Supabase dashboard; display name withheld), role `admin`, active, email-confirmed. Not in the owner's intended three-account state.

Holds **28** privileged SECURITY-DEFINER capabilities, including:
- change stock (`admin_set_product_pack_stock`)
- read cost prices (`admin_product_cost`, `admin_pack_costs`)
- grant/revoke retailer access (`admin_set_retailer_access`)
- **reverse wallet adjustments** (`reverse_manual_wallet_adjustment`)
- read GST preparation packs (`assert_ca_report_access`)

**Owner action:** confirm whether this person is a known, intended operator. If not, approve deactivation.

---

### P0-4 — Zero MFA on every privileged identity

| Account | MFA factors |
|---|---|
| `maakalienterprisesb2b@… (owner-named in brief)` (super_admin) | **0** |
| `k…455060@… (unmasked in Supabase dashboard)` (admin) | **0** |
| `ayushsahu8987@… (owner, Vercel/GitHub)` (GitHub + Vercel owner) | **0** |

**Owner action:** enrol TOTP on the super_admin and the GitHub account. **Before launch.**

---

### P0-5 — Schedule H/H1 status of three medicated products is UNDETERMINED

BETNOBATE C, BETNOBATE N, ELOSONE HT are `is_active=true` and orderable. All three are topical medicinal preparations.

The database has **no** composition, manufacturer, drug-licence or Schedule column — verified by exhaustive `information_schema` search. The only possible evidence is the pack image, which **cannot be read from this environment** (network allowlist).

**Sale of a Schedule H/H1 drug without prescription verification is prohibited**, and no prescription path exists in the product.

**Owner action:** withhold the three until the physical pack establishes the Schedule, and the CA/legal position is written.

> Commercial reality: BETNOBATE N has **20 units sitting in a live cart**. Withholding it will be felt immediately by a real customer. Decide the messaging deliberately.

---

### P0-6 — `0132` and `0133` are absent from production

- `0132` — single-seller cardinality stop-guard. Absent → the conversion invariant is unenforced.
- `0133` — invite-nonce hardening. `account_invites.invite_nonce_hash` **does not exist** → invites are not tamper-evident.

Both are prepared, tested (11/11 and 14/14 locally, rollback included) and **must not be applied until P0-2 is cleared**.

---

### P0-7 — No tax invoice can be issued, by design, and no disclosure exists

`lib/retailer/tax-invoice-readiness.ts` hard-codes `ready:false`. There is **no** `invoices`, `bills`, credit-note, IRN or e-way table. No GSTN integration.

The system is **honest** about this (CA pack says so verbatim), but **customers are not told**.

**Owner action:** either (a) publish a disclosure that invoices will be issued manually — **this is a legal policy publication and is NOT authorised by this sprint**, or (b) accept that customers receive no invoice and no GST credit.

---

## P1 — should fix before meaningful traffic

| # | Finding | Why it matters |
|---|---|---|
| P1-1 | Food SKUs (CHOCOLATE ×2, HORLICKS) active despite the frozen "no food" business model | business-model integrity |
| P1-2 | HSN NULL on all six products | GSTR-1 HSN summary unimplementable |
| P1-3 | No migration ledger | applied state unknowable from the DB |
| P1-4 | Intended Business Admin + CA accounts do not exist | owner's target state unmet |
| P1-5 | `business_admin` is excluded from `is_admin_or_above()` | creating the Business Admin would produce a blind account |
| P1-6 | Owner's own login is only a `retailer` | single-mailbox dependency on app control |
| P1-7 | `statutoryBlockIsComplete()` never enforced (dead code) | latent invoice risk if `ready` is flipped |

---

## P2 — post-launch hardening

| # | Finding |
|---|---|
| P2-1 | Rate limiter is per-instance (Vercel serverless multiplies the limit) |
| P2-2 | `Supabase Preview` CI is inert — empty shell, and skipping |
| P2-3 | Three products have literal-string "barcodes" (`"BETNOBATE C"`, etc.) |
| P2-4 | DAIRY MILK priced ₹800 against a "20MRP" name — internally inconsistent |
| P2-5 | Brand field empty on HORLICKS and all three medicated SKUs |
| P2-6 | No offline ordering (by design, should be stated) |
| P2-7 | Android tree is historical; must not be cited as evidence |

---

## P3 — cosmetic / informational

- Dark/light/system theme mechanism not confirmed end-to-end
- `COMPANY_GSTIN` passed into `homeServices()` but never rendered (dead parameter, not a leak)
- Android unit tests exist but have not run since 2026-10-25

---

## What is genuinely ready

Not everything is a blocker. Verified strengths, so the owner can weigh the decision honestly:

| Strength | Evidence |
|---|---|
| **Checkout cannot oversell** | conditional `UPDATE … WHERE stock_quantity >= v_requested` (atomic test-and-set) |
| **Checkout cannot double-submit** | `request_key` + `replayed` flag |
| **Checkout cannot deadlock** | `pg_advisory_xact_lock` taken in stable product-id order |
| **Inactive products cannot be sold** | `PACK_UNAVAILABLE` in RPC **and** `is_active` re-check in the stock trigger |
| **CA reports are correctly gated** | `assert_ca_report_access()` — CA or admin only, `anon` denied, `search_path` pinned |
| **Invoice maths fails safe** | GST-inclusive, `unsplit` when GSTINs invalid |
| **Legal issuer refuses placeholders** | *"a placeholder is never a value"* |
| **PWA service worker leaks nothing** | `/api/*` and Supabase network-only; navigations never cached |
| **OTP endpoint is hardened** | `shouldCreateUser:false`, opaque errors, `^\d{6,8}$`, account-state gate |
| **The system tells the truth about GST** | no fake filings, no invented compliance |
| **Code gates fully green** | tsc 0, eslint 0, 305/4458 tests, build 0, CI green on exact SHA |

---

## The honest bottom line

Seven P0 items stand between today and launch. **None of them is a code defect.** Four of the seven (backup, MFA, unintended admin, product classification) are **owner actions**, not engineering. One (deploy) is a **merge approval**. Two (0132/0133) are **gated on the backup**.

**A launch tomorrow is possible only if the owner clears the four owner-action items today.** The engineering work is done.
