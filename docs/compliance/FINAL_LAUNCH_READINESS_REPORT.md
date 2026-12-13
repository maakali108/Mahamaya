# FINAL LAUNCH READINESS REPORT

**Maha Bazar by Maharani** · repo `mahakali108/Maharani-mart` · PR **#157**
**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Report date:** 2026-12-13
**Launch target:** 2026-12-14
**Production URL:** `https://maharanitraders.vercel.app`

---

## 1. FINAL DECISION

# ⚠️ B — CONDITIONALLY READY. SPECIFIC BLOCKERS REMAIN.

**Not A.** CI being green is *not* sufficient grounds for "ready", and this report does not use it as such.

**The split is the whole story:**

| Dimension | Verdict |
|---|---|
| **Code readiness** | ✅ **READY** — every gate green on the exact PR HEAD |
| **Test readiness** | ✅ **READY** — 305 files / 4458 tests, no skips, no weakened assertions |
| **Production state** | ❌ **NOT READY** — fixes undeployed; 0132/0133 absent; no backup |
| **Security posture** | ❌ **NOT READY** — zero MFA; an unintended active admin |
| **Legal / CA readiness** | ❌ **NOT READY** — Schedule H undetermined; no invoice capability; no disclosure |
| **Operational readiness** | ⚠️ **PARTIAL** — deploy rollback proven; DB recovery impossible |
| **Owner approvals** | ❌ **OUTSTANDING** — 12 items in `OWNER_APPROVAL_REQUIRED.md` |

**Why B and not C:** the engineering is genuinely finished and high quality. Seven P0 items remain, and **not one of them is a code defect** — four are owner actions, one is a merge approval, two are gated on the backup. That is the definition of *conditionally* ready, not *not* ready.

**Why B and not A:** a system with **no recoverable backup**, **no MFA on the super admin**, an **unintended admin who can move wallet money**, and **three unclassified medicinal products live for sale** is not ready to take a customer's money tomorrow, regardless of how green the pipeline is.

---

## 2. Exact evidence of what was verified

### 2.1 Commit and CI identity (Section 10, 12)

| Item | Value |
|---|---|
| Branch | `arena/57cd7a11-maharani-mart` |
| **PR HEAD SHA** | **`c98289a80bfba9219029c166058db146c4c590f4`** |
| Full SHA verified by | `git rev-parse HEAD` **and** `gh pr view 157 --json headRefOid` — **they match** |
| Base | `main` |
| PR state | `OPEN`, `MERGEABLE` |
| Worktree | **clean** (`git status --porcelain` empty) |
| CI on this exact SHA | **success** (`gh run list` → `Web CI` `conclusion: success` on `c98289a`) |

`gh pr checks 157`:

| Check | Result | Duration |
|---|---|---|
| Web checks (typecheck, lint, tests, build) | **pass** | 5m 34s |
| Vercel | **pass** | — |
| Vercel Preview Comments | **pass** | — |
| Supabase Preview | skipping | — *(inert: empty shell project)* |
| Native Android Debug APK | **not triggered** | — *(manual-only by design)* |

### 2.2 Local gates re-run on the same SHA (2026-12-13)

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | **exit 0** |
| Lint | `npx eslint . --max-warnings=0` | **exit 0** |
| Tests | `npx vitest run` | **305 files / 4458 tests passed**, EXIT 0, 660.13 s |
| Build | `npx next build` | **exit 0** |

**No test was skipped. No assertion was weakened. No test was suppressed to obtain green.**

*Method note:* an initial lint attempt used `npx next lint`, which errored with *"Invalid project directory … /lint"* — a **Next 15 CLI change**, not a lint failure. It was re-run correctly via `eslint`. Reported here rather than silently dropped, because an unrun check must never be presented as a pass.

### 2.3 Production identity

| | Value |
|---|---|
| Supabase project | `maharanimaa` = **`gbxhmffsbsfhdrfuwurx`** (ap-south-1, PG 17.6.1) |
| Shell project | `fhrmsrumsraprvutrpeo` — **empty (0 products / 0 orders / 0 profiles)** |
| Vercel project | `maharanitraders` = `prj_JYU7aEmZl0uaAtCajeErelngR8mA`, team `mahakali108s-projects`, **hobby** |
| **Production deployment** | `dpl_DCN2mRk4cUs5CdZsfMvRow6fG86X` → **`a1efa768`** (PR #156) |
| PR #157 deployed? | ❌ **NO** |
| Data | **103 products / 5 orders / 16 profiles** |
| Roles | **1 super_admin**, 1 admin, 3 staff, 3 salesman |

---

## 3. All findings, by severity

### P0 — blocking

| ID | Finding | Evidence | Fixed in code? | Verified in prod? | Owner action |
|---|---|---|---|---|---|
| P0-1 | **PR #157 not deployed**; production runs `a1efa768` | Vercel `gitSource.sha` | n/a | ✅ | Approval 5 |
| P0-2 | **No backup** (D-08); Free plan ⇒ **no PITR** | no artifact exists | n/a | ✅ | Approval 1 |
| P0-3 | **Unintended active `admin`** `k…455060@… (unmasked in Supabase dashboard)` with **28** privileged functions incl. wallet reversal | `profiles` + `pg_proc` | ❌ needs DB change | ✅ | Approval 3 |
| P0-4 | **Zero MFA** on super_admin, admin, GitHub/Vercel owner | `auth.mfa_factors` = 0 | n/a | ✅ | Approval 2 |
| P0-5 | **Schedule H/H1 undetermined** for BETNOBATE C/N, ELOSONE HT — all live | no composition/licence/Schedule column exists | ❌ | ✅ | Approval 4 |
| P0-6 | **`0132` and `0133` absent** | `invite_nonce_hash` missing; no ledger | prepared, unapplied | ✅ | Approval 6 |
| P0-7 | **No invoice capability** (`ready:false`) **and no customer disclosure** | `tax-invoice-readiness.ts` | intentionally fail-closed | ✅ | Approval 8 |

### P1 — should fix before meaningful traffic

| ID | Finding |
|---|---|
| P1-1 | Food SKUs (2× chocolate, Horlicks) active despite the frozen *"no food"* model |
| P1-2 | **HSN NULL on all six** flagged products → GSTR-1 HSN summary unimplementable |
| P1-3 | No migration ledger — applied state unknowable from the DB |
| P1-4 | Intended Business-Admin and CA accounts **do not exist** |
| P1-5 | `business_admin` excluded from `is_admin_or_above()` — creating it yields a **blind** account |
| P1-6 | Owner's own login is only a `retailer` — single-mailbox dependency for app control |
| P1-7 | `statutoryBlockIsComplete()` **defined but never called** (dead code) |
| P1-8 | Storage bucket not covered by `pg_dump` |

### P2 — post-launch hardening

Rate limiter is per-instance · `Supabase Preview` CI is inert · three literal-string "barcodes" · ₹800 price vs "20MRP" name · empty `brand` on 4 SKUs · no offline ordering (by design) · Android tree historical and untested.

### P2 — the repository is PUBLIC, and audit documents are committed to it

`gh api repos/mahakali108/Maharani-mart` → `"private": false, "visibility": "public"`.

Any operational document committed here is **world-readable**, including this report. That creates two hazards:

1. **PII.** Staff/salesman emails and display names discovered during the audit would have been published. **Redacted before commit** — this document set now contains only the three mailboxes the owner named in the brief, the service mailbox, and account UUIDs.
2. **Targeting.** A public list saying *"the super admin has no MFA"* and *"this account can move wallet balances"* is a roadmap for an attacker.

**Recommended (owner action, not performed):** either make the repository private, or keep security-operational documents out of version control entirely. Until then, **the audit's more sensitive detail is deliberately summarised here rather than reproduced in full.**

### P3 — informational

Dark/light/system theme not confirmed end-to-end · `COMPANY_GSTIN` passed but never rendered (dead parameter, **not** a leak) · `daemon`/`eslint` CLI drift.

---

## 4. Verified strengths — do not "fix" these

An honest report must also say what is *good*, or the blockers look like total failure. These were each tested by reading the implementation, not by trusting a name:

| Control | Evidence |
|---|---|
| **Oversell impossible** | conditional `UPDATE … WHERE stock_quantity >= v_requested` — atomic test-and-set under a row lock |
| **Double-submit impossible** | `request_key` + `replayed` flag in `create_order_atomic` |
| **Deadlock-safe** | `pg_advisory_xact_lock` taken in stable `order by product_id` |
| **Inactive cannot sell** | `PACK_UNAVAILABLE` in the RPC **and** `is_active` re-checked inside the stock trigger |
| **Quote staleness caught** | `ORDER_PRICE_CHANGED` (40001) on GST drift |
| **CA reports correctly gated** | `assert_ca_report_access()` — CA or admin only, `anon` denied, `search_path` pinned |
| **CA labels exact** | `preparation_only` / `filed=false` / `gstn_integrated=false` + *"Preparation data only — not filed returns."* |
| **Invoice maths fail-safe** | GST-inclusive extraction; `unsplit` when GSTINs invalid |
| **Issuer refuses placeholders** | *"a placeholder is never a value"* |
| **Service worker leaks nothing** | `/api/*` + Supabase network-only; navigations never cached; `_next/data` explicitly refused |
| **OTP hardened** | `shouldCreateUser:false`, opaque 401, `^\d{6,8}$`, `evaluateAccountState` |
| **Cancel restores stock** | two dedicated triggers |
| **Audit trail** | `audit_logs` + immutable `stock_movements` |

**The system also tells the truth about its own gaps** — the CA pack literally says *"This system has no invoice series and issues no tax invoice."* That instinct is a genuine asset.

---

## 5. Production smoke-test plan (Section 11)

Full procedure in `FINAL_LAUNCH_DAY_CHECKLIST.md` §6. Summary: 13 read-only checks. **No real order, no real OTP, no stock change, no customer data** — per constraint.

The three that are genuinely security gates:
- **6.8** unauthenticated `/retailer` must redirect, not serve
- **6.9** invoice page must still say *"Tax invoice unavailable"*
- **6.10** `/ca/reports` must deny `anon`

If any of those fails post-deploy → **roll back in 30 s** (promote previous deployment), then investigate.

---

## 6. Rollback and recovery (Section 3)

Full detail in `FINAL_ROLLBACK_AND_RECOVERY_PLAN.md`.

| Scenario | Path | Time | Proven? |
|---|---|---|---|
| Bad deploy | promote `dpl_DCN2mRk4cUs5CdZsfMvRow6fG86X` | 30 s | ✅ (listed as rollback candidate) |
| 0133 wrong | tested rollback script | min | ✅ **test asserts it re-breaks the old state** |
| 0132 wrong | drop guard | s | ✅ |
| Anything else | D-08 dump | hours | ❌ **no dump exists** |
| PITR | **does not exist** (Free plan) | — | — |

---

## 7. Section-by-section status

| § | Area | Status | Key output |
|---|---|---|---|
| 1 | Owner authorization boundary | ✅ respected | 0 unauthorised mutations; `git status` empty |
| 2 | Business model | ✅ unchanged | food-exclusion contradiction flagged (P1-1), not "fixed" |
| 3 | Supabase/DB | ⚠️ audited | identity confirmed; 0132/0133 absent; **D-08 blocked** |
| 4 | Six products | ✅ evidence only | `FINAL_PRODUCT_EVIDENCE_REPORT.md`; **zero changes** |
| 5 | Super Admin | ❌ blockers | unintended admin + zero MFA + missing intended accounts |
| 6 | Auth + checkout | ✅ strong | oversell/replay/lock all verified correct |
| 7 | Business Admin vs CA | ⚠️ | labels exact; `business_admin` design gap P1-5 |
| 8 | GST/invoice/legal | ❌ blockers | no invoice capability; Schedule undetermined; CA work enumerated |
| 9 | Web/Android/PWA | ✅ web; Android N/A | service worker verified secure; Android historical |
| 10 | Checks on final HEAD | ✅ **all green** | 305 files / 4458 tests, tsc 0, eslint 0, build 0 |
| 11 | Smoke-test plan | ✅ prepared | 13 checks, read-only |
| 12 | PR management | ✅ | #157 kept, no merge, no duplicate, CI verified on exact SHA |
| 13 | 10 deliverables | ✅ | all written |
| 14 | Final decision | ✅ | **B** |

---

## 8. What must happen today for a launch tomorrow

**Minimum viable gate (4 items):**

1. **Approval 1** — backup + *verified isolated restore*. Gates everything else.
2. **Approval 2** — MFA on super_admin + GitHub. ~20 minutes.
3. **Approval 4** — withhold the three medicated SKUs. One SQL, reversible.
4. **Approval 5** — merge PR #157 so the P0 fixes actually deploy.

**Then before real traffic:** Approval 3 (admin), 6 (0132/0133), 7 (food rule), 8 (invoice disclosure).

If 1, 2, 4 and 5 are done today, **tomorrow's launch is defensible**. If none are, **it is not** — and the reason would not be the code.

---

## 9. Honest limitations of this audit

Stated rather than hidden:

| Limitation | Consequence |
|---|---|
| **No network egress** beyond an allowlist | Could not read the 7 product label images → Schedule classification stays **undetermined** |
| **Supabase connector is SELECT-only** | Could not produce a backup; **could not test a restore** |
| **No device/emulator** | Android not built; JVM tests **not run this sprint** |
| **No production write, by instruction** | Every remedy in this report is a *proposal*, not a verified fix |
| **No login performed** | Owner's mailbox control is an *attestation*, not independently verified |
| **Supabase MCP could not verify Vercel env values** | Cannot prove which Supabase project the *live* deployment points at from its env alone; inferred from the integration store + data volume |

That last row deserves emphasis: the audit verified *that* Vercel has a Supabase integration store, and verified *that* production contains 103/5/16, but did not read the decrypted env to prove the running code connects to `gbxhmffsbsfhdrfuwurx`. **It is inferred, not proven.** The owner can settle it in one minute by checking the deployment's environment variables.

---

## 10. Deliverables

| File | Purpose |
|---|---|
| `FINAL_LAUNCH_READINESS_REPORT.md` | this document — decision + all findings |
| `FINAL_PRODUCTION_BLOCKERS.md` | the P0 list in blunt form |
| `FINAL_PRODUCT_EVIDENCE_REPORT.md` | six products, evidence only |
| `FINAL_SUPABASE_SCHEMA_AND_MIGRATION_AUDIT.md` | schema, ledger, 0132/0133, backup, maintenance window |
| `FINAL_AUTH_AND_ROLE_SECURITY_AUDIT.md` | identities, MFA, roles, OTP, checkout integrity |
| `FINAL_GST_INVOICE_AND_LEGAL_GAP_REPORT.md` | invoices, GST, CA requirements |
| `FINAL_ANDROID_PWA_TEST_REPORT.md` | PWA verified; Android historical |
| `FINAL_LAUNCH_DAY_CHECKLIST.md` | minute-by-minute procedure |
| `FINAL_ROLLBACK_AND_RECOVERY_PLAN.md` | recovery paths, what is not recoverable |
| `OWNER_APPROVAL_REQUIRED.md` | 12 approval items with exact SQL/procedure |

---

## 11. Closing statement

The engineering in PR #157 is sound and the controls around money and stock are better than most production systems — the oversell guard, the replay key and the CA gate are genuinely well built.

**The launch is blocked by things software cannot fix**: a backup that was never taken, MFA that was never enrolled, an admin account nobody remembers creating, and three creams whose statutory classification lives on a cardboard box in a warehouse.

Fix those four, and it can ship tomorrow.
