# FINAL LAUNCH DAY CHECKLIST

**Sprint:** MAHA BAZAR — FINAL LAUNCH READINESS SPRINT (phase 3)
**Date:** 2026-12-13
**For execution:** 2026-12-14
**Read-only wherever possible. No production mutation is included except where explicitly marked and separately approved.**

---

## 0. Before you start

Have open: Vercel dashboard, Supabase dashboard, GitHub PR #157, this checklist.
Have ready: the D-08 dump file and its SHA-256.

**Rule for the day: if a step fails, stop and go to `FINAL_ROLLBACK_AND_RECOVERY_PLAN.md` §4. Do not improvise a fix at 2 a.m.**

---

## 1. T-60 min — Pre-flight (read-only)

| # | Check | Command / where | Expected | ☐ |
|---|---|---|---|---|
| 1.1 | PR #157 state | `gh pr view 157` | `OPEN`, `MERGEABLE`, head = intended SHA | ☐ |
| 1.2 | CI on exact head | `gh pr checks 157` | Web checks **pass** | ☐ |
| 1.3 | Worktree clean | `git status --porcelain` | empty | ☐ |
| 1.4 | Local gates | `npx tsc --noEmit` | exit 0 | ☐ |
| 1.5 | | `npx eslint . --max-warnings=0` | exit 0 | ☐ |
| 1.6 | | `npx vitest run` | **305 files / 4458 tests** | ☐ |
| 1.7 | | `npx next build` | exit 0 | ☐ |
| 1.8 | Backup exists | file + SHA-256 + timestamp + retention | all four present | ☐ |
| 1.9 | **Restore proven** | isolated project counts | **103 / 5 / 16** | ☐ |

> **1.9 is the one people skip.** A dump never restored is not a backup. Do not proceed to any migration without it.

---

## 2. T-45 min — Identity and access (read-only)

| # | Check | Where | Expected | ☐ |
|---|---|---|---|---|
| 2.1 | Super Admin count = 1 | `select count(*) from profiles where role='super_admin'` | **1** | ☐ |
| 2.2 | MFA on super_admin | Supabase → Auth → Users | **≥1 verified factor** | ☐ |
| 2.3 | MFA on GitHub `mahakali108` | GitHub settings | enabled | ☐ |
| 2.4 | Unintended admin resolved | Approval 3 decision recorded | decided | ☐ |
| 2.5 | No new privileged accounts | `select * from profiles where role <> 'retailer'` | matches the approved table | ☐ |

---

## 3. T-30 min — Catalogue state (read-only)

| # | Check | Query | Expected | ☐ |
|---|---|---|---|---|
| 3.1 | Product count | `select count(*) from products` | 103 | ☐ |
| 3.2 | Order count | `select count(*) from orders` | 5 | ☐ |
| 3.3 | Profile count | `select count(*) from profiles` | 16 | ☐ |
| 3.4 | Medicated trio withheld (if approved) | `select name,is_active from products where id in (…3 ids…)` | `is_active=false` | ☐ |
| 3.5 | Food SKUs resolved (if approved) | 3 food ids | per Approval 7 | ☐ |
| 3.6 | Zero-stock product not buyable | CELEBRATION CHOCOLATE | `0 / 0` ⇒ cannot be ordered | ☐ |
| 3.7 | Historical orders intact | `MK-20260907-00002`, `MK-20261017-00005` | present, unmodified | ☐ |

> 3.7 is a **hard gate**. If historical orders changed, stop — that is a data-integrity incident, not a launch issue.

---

## 4. T-20 min — Migrations (only if Approval 6 granted AND 1.9 passed)

| # | Step | Command | Expected | ☐ |
|---|---|---|---|---|
| 4.1 | Seller-offer precondition | `select count(*) from <seller_offer_table>` | **0** | ☐ |
| 4.2 | Apply `0132` | manual, one statement at a time | guard exists | ☐ |
| 4.3 | Apply `0133` | manual | `invite_nonce_hash` exists | ☐ |
| 4.4 | Verify | `select column_name from information_schema.columns where table_name='account_invites'` | includes `invite_nonce_hash` | ☐ |
| 4.5 | Re-run suite | `npx vitest run` | still 305/4458 | ☐ |

**Forbidden, always:** `supabase db push`. Never `0126`. Never `0130`.

---

## 5. T-10 min — Deploy (if Approval 5 granted)

| # | Step | Where | Expected | ☐ |
|---|---|---|---|---|
| 5.1 | Record current production | Vercel deployments | `dpl_DCN2mRk4cUs5CdZsfMvRow6fG86X` (a1efa768) | ☐ |
| 5.2 | Merge PR #157 | GitHub (owner) | merge commit created | ☐ |
| 5.3 | Watch deploy | Vercel | state → `READY` | ☐ |
| 5.4 | Confirm deployed SHA | Vercel → deployment → gitSource.sha | **= the merged SHA** | ☐ |
| 5.5 | Rollback target known | Vercel | previous dpl still listed | ☐ |

---

## 6. Go-live smoke test (read-only; **no real order, no real OTP, no stock change**)

> Per the sprint constraint: **no real order, real OTP, stock change or customer data** in production without explicit approval. Everything below is either a GET or a rejection path.

| # | Check | How | Expected | ☐ |
|---|---|---|---|---|
| 6.1 | Home loads | `GET /` | 200 | ☐ |
| 6.2 | Health | `GET /api/health` | 200 | ☐ |
| 6.3 | Manifest | `GET /manifest.webmanifest` | valid JSON, `theme_color #7900B8` | ☐ |
| 6.4 | Icons | `GET /icons/icon-192.png` | 200, `image/png` | ☐ |
| 6.5 | Service worker | `GET /sw.js` | 200, `javascript` | ☐ |
| 6.6 | Security headers | `curl -I /` | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` | ☐ |
| 6.7 | Login page | `GET /login` | 200 | ☐ |
| 6.8 | **Unauthenticated guard** | `GET /retailer` with no cookie | redirect to login, **not** 200 content | ☐ |
| 6.9 | **Invoice stays closed** | `GET /retailer/orders/<id>/invoice` as retailer | "Tax invoice unavailable" | ☐ |
| 6.10 | **CA report denied to anon** | `GET /ca/reports` with no cookie | redirect/403, **not** data | ☐ |
| 6.11 | 404 page | `GET /nonexistent` | 404, branded | ☐ |
| 6.12 | Offline page | `/offline.html` (or `OFFLINE_URL`) | 200 | ☐ |
| 6.13 | Cron registered | Vercel → Crons | `/api/cron/cleanup` `0 2 * * *` | ☐ |

### 6.8–6.10 are the security gates. If any one fails, **roll back immediately** (R1, 30s) — do not "look into it" while live.

---

## 7. T+30 min — Monitoring

| # | Check | Where | Expected | ☐ |
|---|---|---|---|---|
| 7.1 | No 5xx spike | Vercel → Logs | none | ☐ |
| 7.2 | No auth errors | Supabase → Auth logs | no burst | ☐ |
| 7.3 | No failed queries | Supabase → Logs | no new error class | ☐ |
| 7.4 | Order count unchanged (no test orders leaked) | `select count(*) from orders` | still 5, or +real orders only | ☐ |
| 7.5 | Stock not silently drained | spot-check `product_packs.stock_quantity` | matches expectation | ☐ |
| 7.6 | Cron ran / will run | Vercel crons | scheduled | ☐ |

---

## 8. Communications

| # | Item | Status | ☐ |
|---|---|---|---|
| 8.1 | Invoice disclosure published (**Approval 8**) | *not authorised this sprint* | ☐ |
| 8.2 | Support phone/email live | `COMPANY_PHONE` rendered on help page | ☐ |
| 8.3 | Grievance officer info available | `COMPANY_GRIEVANCE_OFFICER` env | ☐ |
| 8.4 | Known-limitations note prepared for the team | this document set | ☐ |

---

## 9. Abort criteria — roll back if ANY of these

- Any of 6.8 / 6.9 / 6.10 fails (security gate)
- 5xx rate above baseline
- Order count changed without a real order
- Historical orders altered
- A migration half-applied
- Any unauthorised account appears

**Rollback = R1 (promote previous deployment, 30s).** Then investigate.

---

## 10. Honest status of this checklist

Every item marked ☐ is **unexecuted**. Nothing in this document has been run against production.

The following are **verified by this audit** and can be ticked with confidence before launch day:
- 1.1–1.3 (PR open/mergeable/clean)
- 1.4–1.7 (all four gates green on `c98289a`)
- 6.3, 6.4, 6.5 (**manifest, icons and `sw.js` all exist in the repo**)
- 6.6 (**the three headers are declared in `vercel.json`**)

The following are **known to be NOT ready**:
- 1.8, 1.9 — no backup exists
- 2.2, 2.3 — no MFA anywhere
- 2.4 — unintended admin unresolved
- 4.x — blocked on 1.9
- 5.x — awaiting merge approval
- 8.1 — not authorised

**Do not mark a box you did not run.**
