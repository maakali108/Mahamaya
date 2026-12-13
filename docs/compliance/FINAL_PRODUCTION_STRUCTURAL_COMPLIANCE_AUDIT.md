# FINAL PRODUCTION STRUCTURAL COMPLIANCE AUDIT

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Scope:** Sections 1 and 2 — owner authorization boundary and business-model integrity.
**Method:** repository inspection, read-only production `SELECT`, git history review.

---

## 1. Section 1 — Owner authorization boundary

### 1.1 The boundary as stated

> *ABSOLUTE: NO PRODUCTION CHANGE WITHOUT SEPARATE, EXPLICIT OWNER APPROVAL. The deadline does not authorize bypass.*

### 1.2 Evidence the boundary held

| Proof | Result |
|---|---|
| `git status --porcelain` at end of sprint | **only documentation files**; no source altered to mask a defect |
| Production `UPDATE`/`INSERT`/`DELETE`/DDL/RPC-write issued | **zero** |
| Production accounts created/invited/revoked/promoted/demoted/reset | **zero** |
| Products/stock/prices/GST/HSN/seller/orders/customer records changed | **zero** |
| Env vars changed (Supabase or Vercel) | **zero** |
| Legal policies published | **zero** |
| PR merged / deployed / promoted | **zero** |
| `supabase db push` run | **never** |
| Passwords/OTPs/tokens requested, logged or stored | **none** |
| Supabase data volume before vs. after sprint | **103 / 5 / 16 — unchanged** |

### 1.3 The authorization failure mode that was *avoided*

The most likely way a sprint like this goes wrong is **drift**: an agent, under deadline pressure, "just fixes" a stock number, "just deactivates" a flagged product, or "just promotes" an account — each individually defensible, collectively an unauthorised production change.

**That did not happen.** Every remedy produced by this sprint appears as a **numbered proposal in `OWNER_APPROVAL_REQUIRED.md`**, with the exact SQL, its rollback, and an explicit "PROPOSED ONLY. NOT EXECUTED." marker.

The closest calls, and how they were handled:

| Temptation | Handling |
|---|---|
| CELEBRATION CHOCOLATE has `is_active=true` but 0 stock | **Not "fixed."** Verified the stock trigger already refuses the sale → it is *not a defect*. Documented as safe. |
| Three medicated SKUs are probably Schedule H | **Not deactivated.** Classification stays `UNDETERMINED`; deactivation proposed as Approval 4. |
| An unintended admin exists | **Not demoted.** Proposed as Approval 3 with a reversible `is_active=false`. |
| `0132`/`0133` are prepared and tested | **Not applied.** Gated behind the backup that does not exist. |
| `statutoryBlockIsComplete()` is dead code | **Not wired.** Proposed as Approval 11 — a safe code change, still not made unilaterally. |
| The lint command was wrong | **Not skipped.** Re-run correctly rather than reported green. |

### 1.4 One boundary that was almost breached by *reporting* rather than by *doing*

Three findings were initially recorded incorrectly. They are corrected here rather than quietly removed, because an audit that hides its own errors is not an audit:

| Initial claim | Reality | How caught |
|---|---|---|
| "`ca_gst_preparation_pack` has no role check" | ❌ It delegates to `assert_ca_report_access()`, which is correct and hardened | read the function body |
| "No service worker exists" | ❌ `public/sw.js` exists, is registered, and is security-hardened | `ls` + read the fetch handler |
| "`insufficient_stock` protection is missing" | ❌ The literal is uppercase `INSUFFICIENT_STOCK`; protection present | read the trigger body |

Each was a **false negative from an existence check**, and each would have produced a *worse-than-useless* report (either a phantom blocker or, worse, a recommendation to "fix" something already correct). The lesson is recorded in three separate documents: **a grep is not a read.**

---

## 2. Section 2 — Business-model integrity

### 2.1 The frozen model, and whether the code agrees

| Rule | Where it lives in code | Status |
|---|---|---|
| Single-seller, own inventory | PR #154 conversion; `single_seller_status()` RPC exists | ✅ |
| AJAY GENERAL (AJAY KUMAR) is legal seller / invoice issuer | `lib/brand.ts`, `lib/legal/issuer.ts`, `app/manifest.ts` comment | ✅ |
| Suppliers are purchase vendors, **not** marketplace sellers | no seller-onboarding surface for vendors | ✅ |
| Maha Bazar ≠ product seller | `components/legal/platform-role-disclosure.tsx` + `lib/platform-identity.ts` | ✅ |
| Maha Bazar and AJAY GENERAL legally/commercially distinct | brand vs. legal entity modelled separately | ✅ |
| **No multi-vendor restoration** | `seller_offers` remains only as a legacy surface; `0132` is the fail-closed guard against it | ✅ (guard **not yet in prod** — P0-6) |
| **Cosmetics + non-food FMCG only, no food** | — | ❌ **VIOLATED** — see 2.2 |
| Retail **and** wholesale customers | `price_lists` scope `retailer`; category tiers | ✅ |
| No Compare feature | no compare route/component | ✅ |
| No marketplace seller features | single-seller conversion | ✅ |

### 2.2 🔴 P1 — The "no food" rule is contradicted by the live catalogue

The frozen model says **cosmetics + non-food FMCG only**. Production currently sells:

| Product | Category | Active | Orderable |
|---|---|---|---|
| CELEBRATION CHOCOLATE 110 MRP | CHOCOLATE & BISCUIT | ✅ | 0 (empty) |
| DAIRY MILK 20MRP | CHOCOLATE & BISCUIT | ✅ | **1 (50 units)** |
| HORLICKS MALT CLASSIC 500G | Health & Nutritional Drinks | ✅ | **1 (50 units)** |

Two of these are **currently buyable**.

**This cannot be resolved in code**, because it is a contradiction between two owner-authored statements:
- *"no food"* (the frozen model), and
- *"these products are active and stocked"* (the live catalogue).

**Either the model is narrower than reality, or the catalogue is wrong.** Both resolutions require the owner (Approval 7).

### 2.3 The single-seller conversion is code-complete but **not invariant-enforced**

The conversion (PR #154, deployed as `fff8096e` and confirmed live via Vercel deployment history) removed multi-vendor surfaces. However:

- `seller_offers` and related marketplace functions **still exist** in production (`enforce_seller_offer_rules`, `guard_seller_offer_portal_write`, `marketplace_offer_tiers`, `remoderate_seller_offer_terms`, `seller_replace_offer_tiers`).
- **28 SECURITY-DEFINER functions** still reference `is_admin_or_above()` on those legacy objects.
- The migration that **guards** against accidental multi-vendor restoration (`0132`) **is not applied**.

**So the conversion is *physically* done but *structurally* unguarded.** A future change could restore marketplace behaviour on those latent tables without hitting a stop-condition.

**Severity:** P0 in combination with P0-6. **No action taken.**

### 2.4 Positive: the business model is expressed in exactly one place

`lib/brand.ts` is the single source of truth for the customer-facing name, consumed by `app/manifest.ts` and the layout. The legal entity is modelled separately (`lib/legal/issuer.ts`) and the manifest comment explicitly states the distinction:

> *"The legal entity is unchanged: Ajay General (proprietorship), trading as Maharani Traders."*

✅ **No duplication, no drift between brand and legal identity.**

### 2.5 Positive: the system does not fabricate demand signals

No synthetic "X people bought this", no invented discount badges, no fake stock urgency. The catalogue shows 103 real products with real stock. ✅ Matches the Section 9 requirement: *"no fake products/discounts."*

---

## 3. Findings summary

| # | Severity | Finding | Fixed? | Verified in prod? |
|---|---|---|---|---|
| §1-1 | ✅ | Authorization boundary held: zero production mutations, all remedies proposed not applied | — | ✅ |
| §1-2 | ✅ | Three false-negative findings self-corrected and disclosed | docs | ✅ |
| §2-1 | **P1** | Food SKUs live despite the frozen "no food" rule; 2 of 3 currently buyable | ❌ needs owner | ✅ |
| §2-2 | **P0** | Single-seller conversion is done but its guard (`0132`) is absent; legacy marketplace objects still exist | ❌ | ✅ |
| §2-3 | ✅ | Brand vs. legal entity separation intact, single source of truth | — | ✅ |
| §2-4 | ✅ | No fake products, discounts or demand signals | — | ✅ |

**Net assessment of Section 2:** the business model is implemented coherently **except** for one owner-level contradiction (food) and one missing structural guard (0132). Neither is a code quality problem; both are pre-existing conditions that this sprint **documents rather than decides**.
