# MAHA BAZAR — Final P0 Report (A–H)

**Branch:** `arena/57cd7a11-maharani-mart` · **PR:** #157 (open, unmerged)
**Started from:** `9ba9c03` · **Date:** 2026-12-13
**Production project:** `maharanimaa` / `gbxhmffsbsfhdrfuwurx`

> **No production action of any kind was performed.** No SQL, no data change, no
> product deactivation, no account or role change, no invitation, no seller
> deletion/transfer, no migration execution, no merge, no deployment, no secret
> exposure. All production access was read-only `SELECT`.

---

## 1. PR state and final SHA

| item | value |
|---|---|
| PR | **#157 — OPEN, unmerged** |
| base | `main` |
| starting SHA | `9ba9c03` |
| **final SHA** | **the PR #157 head** (see the PR; a doc cannot hard-code the SHA of the commit that contains it) |
| CI | required: green **on the exact final SHA** |

**A separate PR #158 is not possible:** GitHub allows one open PR per
head→base pair, and the session rule is one branch with no new branches. The work
continues on #157, whose description is kept current.

**Nothing was rewritten.** The historical audit documents from the previous round
(`FINAL_REPORT_TASKS_A_K.md` and the twelve others) are untouched. This round
**adds** five documents and three test files.

### Added this round

| file | purpose |
|---|---|
| `docs/compliance/P0_PRODUCT_CLASSIFICATION_AUDIT.md` | all 17 products, IDs, evidence, classification |
| `docs/compliance/PRODUCT_RESTRICTION_PROPOSAL.md` | restriction plan + enforcement design |
| `docs/compliance/LEGAL_SELLER_IDENTITY_RECONCILIATION.md` | seller record analysis + proposal |
| `docs/compliance/COMPLIANCE_REGISTER_AND_OWNER_DECISIONS.md` | decision register |
| `docs/compliance/FINAL_REPORT_P0_A_TO_H.md` | this report |
| `docs/security/SUPER_ADMIN_OWNERSHIP_VERIFICATION.md` | Super Admin identity + recovery |
| `docs/security/AUTH_SIGNUP_FINAL_ROOT_CAUSE.md` | the resolved contradiction |
| `docs/security/P0F_CHECKOUT_AND_V2_RPC_SECURITY.md` | v2 RPC analysis |
| `docs/supabase/P0G_FEATURE_BASED_RECONCILIATION.md` | 0123–0133 matrix |
| `docs/supabase/D08_OWNER_BACKUP_GUIDE.md` | owner-executable backup procedure |
| `tests/p0a-blocked-category-checkout-db.test.ts` | **6/6** — enforcement |
| `tests/p0d-signup-production-shape-db.test.ts` | **7/7** — root cause proved |
| `tests/p0f-v2-rpc-guard-db.test.ts` | **11/11** — v2 guard proved |

---

## 2. Product classification findings & proposed restrictions

**3 FOOD** · **3 SCHEDULE H DRUGS** · **10 OWNER_REVIEW_REQUIRED** · 1 inactive duplicate.

| bucket | products | orderable | in cart | in orders |
|---|---|---|---|---|
| FOOD | Celebration Chocolate, Dairy Milk, Horlicks | 2 | — | — |
| SCHEDULE H | Betnovate-C, Betnovate-N, Elosone-HT | 3 | **20 units** | **3 of 4 orders** |
| REVIEW | Acnestar, Aquiplus, Medisalic, Miracle, My Fair, No Scar, Skin Lite 15/25g, Skin Shine, Ultrabright | 10 | — | 1 order |
| total stock at risk | **700 units / 15 packs** | | | |

**The database stores no ingredients, composition, manufacturer or licence** —
so classification is by brand + category, and everything uncertain is marked
`OWNER_REVIEW_REQUIRED`. **No composition, GSTIN, HSN or approval was invented.**

**Two facts that make action safe and immediate:**

1. `products.is_active = false` **does** stop new sales — the live checkout body
   raises `PACK_UNAVAILABLE` (verified in the production body and by test).
2. Therefore the 20-unit Betnovate-N cart **cannot complete** once the product is
   withheld. No cart manipulation is required for safety.

**Proposed**: withhold 6 immediately, 10 pending carton evidence, **never delete**
(`is_active` only, fully reversible), and leave the 4 historical orders
untouched — corrective action is a credit note, not an edit.

**Also flagged:** all 17 have **NULL HSN** and a flat **5% GST**. Medicines are
typically 12%, cosmetics 18%. Escalated to the CA — **rate not asserted.**

---

## 3. Seller identity reconciliation

| question | answer |
|---|---|
| id | `599cab7e-f6b1-4d03-9b34-1bffc0186529` |
| name | `Maa kali enterprises` |
| **GSTIN** | **NULL** |
| `created_by` | **NULL**; created by the sole `super_admin` on 2026-10-18 |
| email | `adinathsahu849@… (redacted: legal-seller contact)` (not the owner's) |
| `contact_name` | a **phone number**, not a name |
| linked profiles / products / orders | **zero — no references at all** |
| controls a workflow? | **YES** — it holds `uq_sellers_single_active` |
| legacy / test / real? | **undeterminable → OWNER_DECISION_REQUIRED** |

**The blocker:** `uq_sellers_single_active ON sellers ((true)) WHERE status='active'`
means this unreferenced row **occupies the single-seller slot**, so the real AJAY
GENERAL seller **cannot be created** until this one is either suspended or
completed.

**Proposal:** **suspend** (not delete, not rename — both would falsify history),
then create AJAY GENERAL with its real GSTIN through the admin UI. Annotate-in-place
is the alternative if it turns out to be a trading name of AJAY GENERAL.

---

## 4. Super Admin ownership verification

| question | answer |
|---|---|
| account | `maakalienterprisesb2b@… (owner-confirmed control)`, id `41050e9a…` |
| count | **exactly 1** (index-enforced) |
| **does Ayush Kumar have an account?** | **yes — 7. NONE is privileged.** Two are literally named "Ayush Kumar", as `staff` and `salesman` |
| active? | **yes — last sign-in 2026-12-11**, email confirmed, not banned |
| recovery email sent | **yes** |
| created | 2026-08-05 17:17 UTC, never invited, no metadata → bootstrapped |
| login attempted | **no** |
| **ownership verified** | **⛔ NO — only the owner can prove it** |

**This is the top security finding.** The intended sole Super Admin (Ayush)
operates as `staff`/`salesman` while an unnamed account holds the only privileged
role, signs in regularly, and has a live recovery path. If Ayush does not control
that mailbox, an unverified party can read every order and lock the business out.

**Additional risk:** there is exactly **one** `super_admin`, and its break-glass
path is a single gmail mailbox. A lost mailbox = total loss of administration.

**A naive handover is impossible** — the unique index forbids two super_admins, so
the transfer must be a single transaction that demotes and promotes together. The
exact sequence is in the document, including why a `business_admin` stepping stone
is the only safe route.

---

## 5. Retailer signup root cause — the contradiction resolved

**The contradiction** was: the suite passes, yet production reads a dropped table.

**The resolution:** the repository chain **never drops `seller_account_invites`**
(0110 only guards with `to_regclass`), so a repo-shaped test database *cannot*
reproduce production. Production dropped it **out-of-band** — consistent with
having no migration ledger at all.

**The exact branch:** inside `if v_staff_role is null then`, reached by **every
ordinary retailer signup**. Invite and staff paths skip it — which is why some
signups kept working.

**Why intermittent:** plpgsql plans a statement on first execution in a session,
so a fresh session fails and a warm one may not.

**Proved 7/7** in `tests/p0d-signup-production-shape-db.test.ts`:
- repo chain still has the table → why the suite passes
- production shape + ordinary signup → **fails** on `seller_account_invites`
- repaired body → the error is **gone** and execution advances to the write
- repaired body → **no** reference remains

**0132** removes it and **asserts** it on the deployed function
(`pg_get_functiondef` → raise if the string remains), plus two more postconditions
(invitation branch retained, non-retailer refusal retained). **0133** is compatible
with the live GoTrue lifecycle. **Neither was executed.**

---

## 6. Checkout and v2 RPC security

**v1 `create_order_atomic`** — unchanged verdict: **verified working.**
Service-role only, `SECURITY DEFINER`, owner `postgres`, `search_path` pinned,
`anon`/`authenticated`/`PUBLIC` all **false**. Six tests from the previous round
still pass, plus the new `PACK_UNAVAILABLE` coverage.

**v2 `create_order_atomic_v2`** — **latent misconfiguration, not a live vulnerability.**

| property | value |
|---|---|
| direct call sites | **none** — v1 only; 24 grep hits are comments/tests |
| grants | anon ✅, authenticated ✅, **PUBLIC ✅** ⚠️ |
| guard position | **byte 2,613** — first executable statement |
| first marketplace **table read** | byte **9,104** — *after* the guard |
| pre-guard `seller_offer_id` at 2,375 | the **0127 pack-only guard** — a refusal, not a lookup |

**A subtlety worth stating:** a naive "the guard precedes every seller mention"
check is **false** and would give a wrong assurance. The honest claim is *no
marketplace table is read before the guard, and the only pre-guard seller mention
raises.* The test asserts ordering **and** refusal semantics.

**Behaviourally proved (11/11)** with production's exact grant:

| caller | result |
|---|---|
| `anon` (holding EXECUTE) | `Order creation is server-only.` |
| `authenticated` (holding EXECUTE) | same |
| `service_role` with a seller line | refused — offers retired |
| after all of the above | **0 orders, stock 10, cart 0** |

After the 0132-style revoke: `anon`, `authenticated` and `PUBLIC` hold **no**
EXECUTE, and `service_role` still reaches the writer. **No new migration needed —
0132 §5 already does exactly this, with postconditions.**

---

## 7. Migration reconciliation (0123–0133)

Production has **no ledger**; drift was measured object-by-object.

| migration | state | action |
|---|---|---|
| 0125, 0128, 0129, 0131 | ✅ applied & matching | none |
| 0123, 0124 | absent — not required | leave |
| **0126** | — | **⛔ never** (contradicts single-seller) |
| **0127** | **not applied** (live body is pre-0127) | **superseded by 0132** |
| 0130 | absent (`compliance_scope` absent) | **deferred** |
| **0132** | **required & absent** | apply after D-08 |
| **0133** | **required & absent** | apply after 0132 |

**`db push` is forbidden** — no ledger means a full-chain replay. Every
migration documents live objects, missing objects, differing definitions, data
impact, pre/postconditions and rollback limits. The two rollback constraints that
matter: 0132 cannot restore out-of-band drift, and **0133's rollback destroys
nonces** so every live invite must be re-issued.

---

## 8. D-08 backup — status and instructions

**⛔ BLOCKED.** The only production handle is a SELECT-only query endpoint; it
cannot dump, hash, encrypt or restore. **No artifact was fabricated.**

`D08_OWNER_BACKUP_GUIDE.md` gives the exact owner procedure: session-pooler URI,
`pg_dump --format=custom`, sha256 verification, gpg AES256 encryption, 30-day
retention, isolated **PG17** `pg_restore`, and a **10-row count checklist** plus
structure checks (114 tables / 225 functions / 590 policies / 0 tables without RLS).

**One important distinction recorded:** withholding the 17 products is a **data
change**, not a schema change, and it is inherently reversible. **It does not need
to wait for D-08.** Only migrations do. That lets the owner stop selling drugs
today.

---

## 9. Owner decisions still required

| # | decision | urgency |
|---|---|---|
| **D-1** | withhold the 6 HIGH-confidence products | **🔴 now** |
| **D-2** | withhold the 10 review products until cartons seen | **🔴 now** |
| **D-3** | **confirm who controls `maakalienterprisesb2b@… (owner-confirmed control)`** | **🔴 now** |
| **D-4** | legal seller: real / legacy / test? + GSTIN | 🟠 high |
| **D-5** | CA review of 5% GST + NULL HSN | 🟠 high |
| **D-6** | approve 0132 → 0133 (after D-08) | 🟡 medium |
| **D-7** | approve blocked-category policy | 🟡 medium |
| **D-8** | **execute backup + restore rehearsal** | **🔴 now** |

---

## 10. Production GO/NO-GO

| # | GO condition | state |
|---|---|---|
| 1 | D-08 genuine backup + restore | ⛔ **BLOCKED** |
| 2 | Error D fixed & verified on a restored clone | ⛔ pending #1 |
| 3 | Migration reconciliation final, no blind 0086 | ✅ |
| 4 | Checkout RPC proven | ✅ (incl. v2 analysis) |
| 5 | Auth readiness | ⚠️ implementation green, production blocked by #2 |
| 6 | RLS + role matrix | ✅ |
| 7 | Full regression green on final SHA | ✅ **305 files / 4458 tests**, tsc 0, eslint 0, build ✅ |
| 8 | Owner approvals signed | ⛔ nothing signed |

## **PRODUCTION GO-LIVE: NOT APPROVED**

Blocked on **D-08** (GO #1/#2), the **Super Admin ownership question** (D-3), and
**withholding 6 products that are being sold illegally today** (D-1).

The fastest risk reduction available, requiring no backup and no migration:
**withhold the 6 HIGH-confidence products now** (D-1). It is reversible by setting
`is_active` back, and it stops the sale of Schedule H drugs.
