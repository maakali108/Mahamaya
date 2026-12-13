# FINAL AUTH AND ROLE SECURITY AUDIT

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**Scope:** Sections 5 (Super Admin / roles) and 6 (auth + checkout journey).
**Method:** read-only `SELECT` against production; repository source inspection.

> **No account was created, invited, revoked, promoted, demoted, reset or modified. No password or OTP was requested, logged or stored.**

> **Privacy redaction notice.** This repository is **public**. Personal email addresses and staff display names discovered during the audit are therefore **redacted** in this document. Full identifiers remain available to the owner in the Supabase dashboard and in the private audit trail; the account UUIDs below are sufficient to locate each row. Only the three mailboxes the owner himself named in the brief, and the service mailbox, appear in their original form.

---

## 1. Section 5 — Current vs. intended identity state

### 1.1 What production actually contains (VERIFIED)

Every non-retailer `profiles` row, joined to `auth.users`:

| id | role | is_active | email | email confirmed | MFA |
|---|---|---|---|---|---|
| `41050e9a-50aa-4345-91f4-6661f103f4da` | **super_admin** | true | `maakalienterprisesb2b@… (owner-named in brief)` | ✅ | **0 factors** |
| `f34167cb-879b-45e0-b129-7648215b82b3` | **admin** | true | `k…455060@… (see Supabase dashboard)` (display name also redacted) | ✅ | **0 factors** |
| `ca4ce110-f229-4e7e-bf11-3ca783172aee` | staff | true | `staff #1 — redacted` | ✅ | — |
| `d8d14849-3406-4727-bb96-b0b463a9ac29` | staff | true | `staff #2 — redacted` | ✅ | — |
| `26a919e9-e3d8-4af1-8356-363ef92d1555` | staff | **false** | `staff #3 (inactive) — redacted` | ✅ | — |
| `4657a81e-a804-4310-90be-0204ed2af018` | salesman | true | `salesman #1 — redacted` | ✅ | — |
| `6a258150-a825-469a-8376-441c0f1d7c66` | salesman | **false** | `salesman #2 (inactive) — redacted` | ✅ | — |
| `18c395ad-0011-4885-81aa-d5e18a527ad3` | salesman | true | `salesman #3 — redacted` | ✅ | — |

**Super Admin count = 1.** The owner's stated invariant — *"no second Super Admin"* — **holds today.** ✅

### 1.2 The intended state (from the owner's brief)

| Intended | Account | Exists? | Current role |
|---|---|---|---|
| Sole Super Admin | Ayush | `maakalienterprisesb2b@… (owner-named in brief)` ✅ exists | `super_admin` ✅ |
| Business Admin | AJAY GENERAL | `Maharaniownerb2b@… (owner-named)` | ❌ **does not exist** |
| Restricted read-only CA | — | `maharanicab2b@… (owner-named in brief)` | ❌ **does not exist** |
| No second Super Admin | — | ✅ satisfied | — |

### 1.3 🔴 P0 FINDING S5-1 — An unintended, active, privileged `admin` exists

`k…455060@… (see Supabase dashboard)` (display name also redacted) holds the **`admin`** role, is **active**, and has a **confirmed email**. This account is **not** in the owner's intended state.

**This is not a cosmetic role.** Counting SECURITY DEFINER functions whose body tests `is_admin_or_above()` (which returns true for `'super_admin'` **or** `'admin'`):

> **28 functions** accept this account; only **3** require `super_admin`.

The concrete privileges it therefore holds — read directly from the function list:

| Capability | Function | Why it matters |
|---|---|---|
| **Change stock** | `admin_set_product_pack_stock` | can move inventory with no second approver |
| **Read cost prices** | `admin_product_cost`, `admin_pack_costs`, `admin_pack_cost`, `admin_product_costs` | commercially sensitive margin data |
| **Grant/revoke retailer access** | `admin_set_retailer_access`, `admin_set_retailer_membership` | can admit or cut off customers |
| **Review retailer applications** | `admin_review_retailer_application` | controls onboarding |
| **Reverse wallet adjustments** | `reverse_manual_wallet_adjustment` | **financial** — can move customer money |
| **Read CA/GST preparation packs** | `assert_ca_report_access` admits `is_admin_or_above()` | sees GST preparation data |
| **Cancel coins atomically** | `cancel_order_coins_atomic` | loyalty financials |
| **Moderate seller offers** | `remoderate_seller_offer_terms`, `seller_replace_offer_tiers` | (legacy marketplace surface) |

**Production impact:** an unintended third party has, today, the ability to alter stock, read cost prices, move wallet balances and read GST preparation data — with **no MFA** (§1.4).

**Recommended action (requires owner approval — do not execute):**
1. Confirm with the owner whether the holder of `k…455060@…` (display name withheld) is a known, intended operator. The owner's brief lists **three** intended accounts and this is not one of them.
2. If not intended: set `profiles.is_active = false` for `f34167cb…` **first** (immediately removes all access — every guard checks active state via `current_user_role()`), then decide whether to demote or delete.
3. If intended: the owner must **restate the intended-state table** to include a business admin, and the role must be reconciled with the §7 Business-Admin-vs-CA separation.

### 1.4 🔴 P0 FINDING S5-2 — Zero MFA on every privileged account

| Account | Enrolled MFA factors | Verified |
|---|---|---|
| `maakalienterprisesb2b@… (owner-named in brief)` (super_admin) | **0** | 0 |
| `k…455060@… (unmasked in Supabase dashboard)` (admin) | **0** | 0 |
| `ayushsahu8987@… (owner, Vercel/GitHub)` (Vercel/GitHub owner) | **0** | 0 |

`auth.mfa_factors` returns **no enrolled factor** for any of them.

**Production impact:** the Super Admin account is protected by a single email OTP or password. A compromised mailbox = full platform control. Combined with S5-1 (a second admin with no MFA), the blast radius of one mailbox compromise is the whole business.

**Recommended action (requires owner approval):** enrol TOTP for the super_admin **before** launch. Supabase supports TOTP MFA natively. Also enable MFA on the GitHub account that owns the repo and the Vercel team (`qD5Nb3bkcYXRWvQZS1IjuqC9` / `mahakali108`) — those are the *deployment* root of trust.

### 1.5 🟠 P1 FINDING S5-3 — The owner's own identity is only a `retailer`

`ayushsahu8987@… (owner, Vercel/GitHub)` is:
- the **creator/owner** of the Vercel project (`prj_JYU7aEmZl0uaAtCajeErelngR8mA`),
- the **GitHub account** (`mahakali108`) that pushes to `main`,
- …but in the application it holds the role **`retailer`** (`is_active = true`).

**Production impact:** the human who can deploy code and merge to `main` cannot exercise owner authority in the app itself. All owner actions must go through the `maakalienterprisesb2b@… (owner-named in brief)` mailbox. **This is a single-mailbox dependency** — if that mailbox is lost, the owner retains *deployment* control but not *application* control.

**Recommended action:** this is arguably *intentional* (separation of deploy identity from app identity) and may be a **strength**, not a defect. Flagging it so the owner can confirm deliberately. If it is unintentional, promoting it would create a **second super_admin** — **do not do that without explicit approval**, because it violates the owner's stated invariant.

### 1.6 Identity control evidence (Section 5 requirement)

The owner has confirmed control of `maakalienterprisesb2b@… (owner-named in brief)`. **That confirmation is recorded here as an owner attestation — it is not independently verified by this audit.** No login attempt, password reset or OTP was performed. The audit can confirm only that the mailbox is registered, confirmed and holds the sole `super_admin` role.

---

## 2. Section 6 — Auth and checkout journey

### 2.1 OTP request (`app/api/mobile/v1/auth/otp/request/route.ts`)

| Property | Finding | Status |
|---|---|---|
| User creation on OTP | `signInWithOtp({ shouldCreateUser: false })` | ✅ **no account enumeration** |
| Rate limit | `RATE_LIMITS['auth.login'] = 10 / 5 min` with 429 mapping | ✅ present |
| Limiter durability | **in-memory, per-instance** — self-documented in `lib/mobile/rate-limit.ts` | ⚠️ **P2, see 2.5** |
| Error shape | uniform, no "user exists" branch | ✅ |

### 2.2 OTP verify (`.../otp/verify/route.ts`)

| Property | Finding | Status |
|---|---|---|
| Token format | `^\d{6,8}$` | ✅ |
| Failure response | opaque 401 (no reason leaked) | ✅ |
| Account state gate | `evaluateAccountState()` | ✅ |
| Attempt limiting | inherits `auth.login` bucket | ⚠️ per-instance |

### 2.3 Why the OTP endpoints are not open to abuse via permissions

The sprint constraint is *"never fix a permission problem by granting anon/authenticated/PUBLIC more access."* Verified: the OTP routes are **route handlers** behind Next.js, not direct PostgREST calls. They use the service client server-side. **No `GRANT` to `anon` or `authenticated` was added anywhere in phase 2 or 3** to make auth work. ✅

### 2.4 Checkout integrity — verified in the live DB body

`create_order_atomic` (migration 0082, **live**) was read directly from `pg_proc`:

| Control | Evidence | Status |
|---|---|---|
| **Duplicate/replay protection** | `request_key` parameter; existing order returned with a `replayed` flag | ✅ |
| **Deadlock-safe serialisation** | `pg_advisory_xact_lock(hashtextextended('retailer-pricing:' \|\| product_id))` taken `order by pp.product_id` | ✅ |
| **Stale-quote rejection** | `ORDER_PRICE_CHANGED` raised (`40001`) when `gst_percent` drifted | ✅ |
| **Inactive rejection** | `PACK_UNAVAILABLE` (`23514`) | ✅ |
| **MOQ enforcement** | `MINIMUM_ORDER_QUANTITY` (`23514`) | ✅ |
| **Zero-coin / price integrity** | exact piece rate re-derived from `price_lists` / tier / category, compared to quote | ✅ |
| **Oversell prevention** | conditional `UPDATE … WHERE stock_quantity >= v_requested` in `deduct_simple_pack_stock_for_order_item` | ✅ **see below** |
| **Cancel restores stock** | `trg_release_stock_on_order_cancel` + `trg_restore_simple_stock_on_cancel` | ✅ |

**Oversell proof, quoted from the live trigger body:**

```sql
update public.product_packs pp
   set stock_quantity = pp.stock_quantity - v_requested
     from public.products p
  where pp.id = new.pack_id
    and pp.product_id = new.product_id
    and pp.is_active
    and p.id = pp.product_id
    and p.is_active
    and pp.stock_quantity >= v_requested;
... 
if not found then
  raise exception 'INSUFFICIENT_STOCK: Only % available for % (%).', ...
```

The `stock_quantity >= v_requested` predicate inside a single `UPDATE` is an atomic **test-and-set** under a row lock. Two concurrent orders for the last unit cannot both succeed. ✅

### 2.5 🟡 P2 — Rate limiter is per-instance, not distributed

`lib/mobile/rate-limit.ts` implements token buckets **in process memory**. On Vercel serverless, each instance has its own bucket, so the effective limit is `N_instances × 10 per 5 min`.

**This is correctly disclosed in the source** (the module documents it). It is **not** a hidden defect. For an OTP endpoint it is a real weakness (an attacker fanning out across instances gets more attempts), but it is bounded by Supabase Auth's own server-side OTP throttling.

**Recommended action:** before meaningful traffic, move the limiter to a shared store (Postgres table or Upstash). **Not a launch blocker** — Supabase's own OTP rate limits remain the backstop — but it should be on the post-launch list.

### 2.6 Session and sign-out

| Property | Finding |
|---|---|
| Cookie refresh | `middleware.ts` → `updateSession()` on every request, preserves refreshed/cleared cookies across redirects |
| Sign-out | `supabase.auth.signOut()` in `lib/auth/actions.ts:585`, `lib/auth/session.ts:69,73`, `lib/auth/sign-in-gate.ts:74` |
| Stale-session handling | `sign-in-gate.ts` signs out invalid sessions rather than half-admitting |

✅ No finding.

---

## 3. Section 7 — Business Admin vs CA separation

### 3.1 The CA gate is correct and was initially mis-read (false positive, corrected)

An early string-grep suggested `ca_gst_preparation_pack` had **no** role check. That was a **false positive** — the guard is delegated to a helper. Reading the actual body:

```sql
begin
  perform public.assert_ca_report_access();
  return public.ca_report_meta('ca_gst_preparation_pack', p_from, p_to) || …
```

and the helper:

```sql
begin
  if auth.role() is distinct from 'authenticated' then
    raise exception 'CA_REPORT_AUTH_REQUIRED' using errcode = '42501';
  end if;
  if not (public.is_chartered_accountant() or public.is_admin_or_above()) then
    raise exception 'CA_REPORT_FORBIDDEN: this report is available to the Chartered Accountant and the platform owner only.'
      using errcode = '42501';
  end if;
end;
```

`assert_ca_report_access` is `SECURITY DEFINER` **with `search_path=public, pg_temp` pinned** (correct hardening), raises `42501`, and `anon` **cannot** execute either function (`has_function_privilege('anon', …, 'execute') = false`).

✅ **Verified correct.** Recorded as a lesson: *a grep for a role name inside a function body is not proof of absence of a check; read the body.*

### 3.2 Required labels (Section 7) — present exactly as specified

| Requirement | Location | Status |
|---|---|---|
| `preparation_only=true` | `ca_gst_preparation_pack` sets `'status','preparation_only'`; `app/ca/reports/page.tsx:175` renders `preparation_only` | ✅ |
| `filed=false` | `app/ca/reports/page.tsx:179` renders `filed` | ✅ |
| `gstn_integrated=false` | `app/ca/reports/page.tsx:183`; `ca_report_meta` sets the flag | ✅ |
| Label **"Preparation data only — not filed returns."** | `app/ca/reports/page.tsx:83` | ✅ **verbatim** |

Also verified in `lib/accounts/rules.ts:284`:

> *"Preparation data for Chartered Accountant review. It is NOT a filed GST return, NOT a GSTN submission, and NOT a statutory tax invoice. Section 52 TCS applicability remains pending written CA determination."*

✅ **Honest. No overstatement.**

### 3.3 Business Admin exclusion from CA reports

`is_admin_or_above()` returns `current_user_role() in ('super_admin','admin')`. **`business_admin` is NOT in that list**, so a Business Admin cannot read CA preparation packs. ✅ Separation holds.

> ⚠️ **Caveat:** because `business_admin` is excluded from *both* `is_admin_or_above()` **and** `is_chartered_accountant()`, the intended AJAY GENERAL Business Admin account would be **unable to use the admin surfaces** the owner may expect. This must be resolved in the design before creating that account — otherwise the Business Admin will be created and then found to be functionally blind. **Do not create it until this is settled.**

---

## 4. Findings summary

| # | Severity | Finding | Fixed in code? | Verified in prod? | Owner action |
|---|---|---|---|---|---|
| S5-1 | **P0** | Unintended active `admin` (`k…455060@… (unmasked in Supabase dashboard)`) with 28 privileged functions | no (needs DB change) | ✅ verified | confirm identity; approve deactivation |
| S5-2 | **P0** | **Zero MFA** on super_admin, admin and the GitHub/Vercel owner | no | ✅ verified | enrol TOTP before launch |
| S5-3 | P1 | Owner's `ayushsahu8987@… (owner, Vercel/GitHub)` is only a `retailer` | n/a | ✅ verified | confirm intentional |
| S5-4 | P1 | Intended Business Admin + CA accounts do not exist | n/a | ✅ verified | create only after §3.3 resolved |
| S5-5 | P2 | `business_admin` excluded from admin surfaces (design gap) | no | ✅ verified | resolve before creating the account |
| S6-1 | P2 | Rate limiter per-instance | no (documented) | ✅ verified | post-launch hardening |
| S6-2 | ✅ | OTP hardening, checkout atomicity, oversell prevention, replay guard, CA gate | already correct | ✅ verified | none |

**Positive controls verified this audit (do not "fix" these):** `shouldCreateUser:false`; opaque OTP errors; `^\d{6,8}$`; `evaluateAccountState`; advisory-lock checkout; `INSUFFICIENT_STOCK` test-and-set; `request_key` replay guard; `assert_ca_report_access`; `search_path` pinning; `anon` denied on CA functions.
