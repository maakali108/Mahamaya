# Owner Approval Checklist (Task K)

**Everything below requires the owner's explicit, separate approval.**
Nothing in this list has been executed. The agent has made **no production
change** of any kind.

**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`

---

## A. Before anything else — the two hard gates

| # | gate | state | owner action |
|---|---|---|---|
| A-1 | **D-08 backup** | ⛔ **BLOCKED** | produce the dump + sha256 + isolated PG17 restore (procedure in `D08_BACKUP_RESTORE_EVIDENCE.md` §5) |
| A-2 | **D-08 restore rehearsal green** | ⛔ pending A-1 | confirm all row counts in §4 match |

**No production SQL may be run while A-1/A-2 are red.** This is not a
recommendation.

---

## B. Production SQL — needs written approval, one migration at a time

| # | action | risk | reversible? |
|---|---|---|---|
| B-1 | apply `0132` §1–§6 (retailer-only signup, pack-only guard, `v2` revoke) | **fixes Error D** — restores retailer signup | ✅ down-script |
| B-2 | apply `0133` (nonce proof) | hardens invite path | ⚠️ see §2 of rollback doc |
| B-3 | run `0132` + `0133` postconditions | read-only assertions | n/a |
| B-4 | re-run the full suite against a restored clone | read-only | n/a |

Approve each separately. **Do not approve B-2 before B-1's postconditions pass.**

---

## C. Decisions only the owner can make

| # | decision | recommendation | why it is the owner's |
|---|---|---|---|
| C-1 | **Super Admin identity** | current sole Super Admin is `maakalienterprisesb2b@gmail.com`, with an **empty `full_name`** and a project name ("Maa kali enterprises") that differs from the trading names the owner described | account identity / business-legal identity is a company decision, not a technical one |
| C-2 | create `business_admin` for `Maharaniownerb2b@gmail.com` | yes, via the admin UI only, after B-1/B-2 | creates a real privileged account |
| C-3 | create `chartered_accountant` for `mahanicab2b@gmail.com` | yes, same conditions | same |
| C-4 | delete the abandoned project `fhrmsrumsraprvutrpeo` | **do not delete yet** — it is the only ledger in the account and the only full-schema copy of the multi-seller chain | destructive, irreversible |
| C-5 | 0123 / 0124 scope (business-identity evidence, tax policy draft) | not on the go-live path; decide later | statutory/business scope |
| C-6 | 0130 / 0086 (product drafts, compliance enforcement) | keep deferred | needs a redesigned catalog write path |
| C-7 | any change to Vercel↔Supabase linkage | **none needed** — Task D proved the binding is already correct | platform ownership |

---

## D. Business / legal confirmations the owner must give (Task H)

| # | item | current evidence | status |
|---|---|---|---|
| D-1 | Maha Bazar = platform identity; **AJAY GENERAL (AJAY KUMAR)** = legal seller / invoice issuer | brand name is "Maharani Traders" in Vercel; live seller row is "Maa kali enterprises" | ⚠️ **inconsistent — owner must confirm the legal seller identity** |
| D-2 | single-seller own-inventory; no marketplace / seller onboarding / offers | ✅ production has 0 `seller_offers`, 0 `seller_members`, 1 active seller | ✅ matches |
| D-3 | cosmetics + non-food FMCG only; **no food** | 16 categories exist; `compliance_scope` column **absent**, so scope is not currently machine-enforced | ⚠️ not enforceable until 0086/0130 decision |
| D-4 | ordering never depends on Coins | ✅ proved — zero-coin retailer orders successfully (new test) | ✅ |
| D-5 | service-role key never in browser | ✅ `server-only` + throws without key | ✅ |
| D-6 | GSTIN / HSN / rates / approvals | **not invented anywhere**; no GSTN or e-invoicing integration exists | ✅ honest |
| D-7 | CA reports show "Preparation data only — not filed returns." with `preparation_only=true, filed=false, gstn_integrated=false` | ✅ asserted by tests | ✅ |

**D-1 is the one that needs the owner's words**, not a code change. The audit
must not guess which legal entity issues invoices.

---

## E. Approvals that are explicitly NOT granted by this work

- ❌ merging PR #157 or PR #158
- ❌ deploying anything
- ❌ changing Vercel env vars or Supabase linkage
- ❌ creating / inviting / revoking / deleting any real account
- ❌ changing auth or email settings
- ❌ disabling RLS or any security control
- ❌ granting any broad RPC execute
- ❌ creating a second Super Admin
- ❌ publishing any legal / statutory policy text

---

## F. Sign-off block

```
D-08 backup artifact ............ filename: ______________  sha256: ______________
                                     size: ______________  taken at: ____________
D-08 restore rehearsal .......... [ ] green — counts in §4 of the D-08 doc match

Error D fix (0132 B-1) .......... [ ] approved   date ______  by ______________
Nonce proof  (0133 B-2) ......... [ ] approved   date ______  by ______________
Super Admin identity confirmed .. [ ] approved   identity: ______________________
Legal seller identity confirmed . [ ] approved   entity: ________________________
business_admin account .......... [ ] approved   [ ] created
chartered_accountant account .... [ ] approved   [ ] created

Owner: __________________________  Date: ______________
```

Until every box is ticked **and** the eight GO conditions in
`PRODUCTION_GO_NO_GO_DECISION.md` are green, the status remains:

**PRODUCTION GO-LIVE: NOT APPROVED**
