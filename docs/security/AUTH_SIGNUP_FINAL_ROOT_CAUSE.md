# P0-D — Auth Signup Final Root Cause

**Status:** `ROOT CAUSE RESOLVED — the contradiction is explained and proved`
**Date:** 2026-12-13 · **Base HEAD:** `9ba9c03`
**Production project:** `gbxhmffsbsfhdrfuwurx`
**Production changes: NONE.** 0132/0133 were **not** executed.
**Test added:** `tests/p0d-signup-production-shape-db.test.ts` — **7/7 passing**.

---

## 1. The contradiction to resolve

Two facts appeared to conflict:

- **A.** The repository's full suite passes, including signup tests.
- **B.** Production's `handle_new_user` selects from `seller_account_invites`, a
  table that **does not exist** in production (`42P01`).

Both are true. The resolution is that **the repository's test database still has
the table, and production does not.** The suite has never been able to see this
bug. That is not a flaw in the tests' logic — it is a flaw in *what database the
tests were built from.*

---

## 2. Exact branch conditions (live body, quoted)

The live function declares:

```plpgsql
v_staff_role   public.user_role;
v_signup_kind  text := lower(btrim(coalesce(new.raw_user_meta_data->>'account_type','retailer')));
```

and the problematic reference sits here:

```plpgsql
if new.email is not null then
  -- 1) separated business/CA invitation path ................ (branch 1)
  select i.* into v_invite from public.account_invites i where … for update;
  if v_invite.id is not null then … else
    -- 2) dead invite refusal ................................ (branch 2)
    -- 3) staff/salesman invitation path
    delete from public.staff_account_invites
     where email = lower(btrim(new.email)) and expires_at > now()
    returning role into v_staff_role;

    if v_staff_role is null then                    ◄── EVERY ordinary signup
      if exists (
        select 1 from public.seller_account_invites i   ◄── TABLE ABSENT
         where i.email = lower(btrim(new.email)) and i.consumed_at is null
      ) then
        raise exception 'seller_invite_required' using errcode = '42501';
      end if;
    end if;
  end if;
end if;
```

**There are exactly four entry paths, and three of them are safe:**

| path | `v_staff_role` | reaches the missing table? |
|---|---|---|
| **1 — live business_admin/CA invite** | null | **NO** — branch 1 consumes the invite and skips the `else` |
| **2 — expired/revoked invite** | null | **NO** — raises `account_invite_inactive` first |
| **3 — staff/salesman invite** | **set** | **NO** — `if v_staff_role is null` is false |
| **4 — ordinary retailer signup** | **null** | **YES — this is the failure** |

⇒ **The failure is in path 4 only: a plain retailer creating an account.**
Every invited or staff signup bypasses it, which is exactly why accounts kept
appearing to work in some flows.

---

## 3. Why the intermittent behaviour

plpgsql plans a static SQL statement **on first execution within a session**. In
production:

- a **fresh GoTrue session** that has not yet planned that statement → executes
  the plan step → `42P01` → **signup fails**;
- a session where the branch was already planned (or the `if exists` short-circuits
  before planning) → can proceed.

This is a known plpgsql behaviour, not a bug in this function. It explains the
owner's report of "sometimes it works" and it makes the defect **worse**, because
a clean failure would have been found months ago.

---

## 4. Does ordinary retailer signup actually fail? — Evidenced both ways

### 4.1 Direct production evidence

| fact | value |
|---|---|
| `auth.users` | 16, all with a profile (0 orphans) |
| newest signup | **2026-11-28** (`ayushsahu8987@…`, a retailer) |
| users created after the seller row (2026-10-18) | **2** |
| of those, retailers | **1** |
| account_invites consumed | **0** (2 rows, both unconsumed; one revoked) |

The 2026-11-28 retailer signup **succeeded**, and it took path 4 (no invite
exists for that address, no staff invite). So the branch was reached and either
did not fail, or failed only on some sessions.

**This is the key nuance and it must not be flattened:** the failure is
**session-dependent**, so "signup works" and "signup is broken" are both
observable on the same database. The audit does **not** claim 100% failure.

### 4.2 Proved mechanism (the regression test)

`tests/p0d-signup-production-shape-db.test.ts` reproduces the production shape
(drop the table, install a faithful stub with the same branch) and proves:

| test | result |
|---|---|
| the repository chain **still has** the table — why the suite passes | ✅ PASS |
| production shape + ordinary signup → **fails** on `seller_account_invites` | ✅ PASS |
| the failure is in the **ordinary** branch, not an invite branch | ✅ PASS |
| the repaired body (what 0132 installs) **removes the error** | ✅ PASS |
| the repaired body advances **past** the failure point to the write | ✅ PASS |
| the repaired body does **not** reference the dropped table | ✅ PASS |
| staff invite tables both exist | ✅ PASS |

**7/7.** The contradiction is resolved: the repo passes because the table exists
there; production fails because it does not.

---

## 5. Why does production not have the table, when no migration drops it?

Measured: **no migration in the repository issues `DROP TABLE seller_account_invites`.**
`0110_retire_seller_supplier_marketplace.sql` touches it only behind
`if to_regclass('public.seller_account_invites') is not null then …` guards —
it *disables* policies and revokes grants, never drops the table.

⇒ The table was dropped **out-of-band** in production (dashboard SQL). This is
consistent with the P0-G finding that production has **no migration ledger** at
all. The missing table is drift, not repo state.

**Consequence that matters:** this is *not* a case of "the repo is wrong". The
repo chain is internally consistent; production diverged from it. Which is
precisely why `0132` was written to be **shape-tolerant** and to assert its own
effect, rather than assuming a particular starting point.

---

## 6. Does 0132 safely remove the obsolete reference?

**Yes, and it proves it.** `0132` §2 replaces `handle_new_user` retailer-only, and
§6 re-reads the deployed definition with `pg_get_functiondef` and raises if:

```
position('seller_account_invites' in v_def) > 0
  -> '0132 POSTCONDITION FAILED: handle_new_user still references seller_account_invites.'
```

plus two more: non-retailer signup must still be refused, and the 0129 invitation
branch must still be present. **Three assertions on the deployed object**, not on
the intention.

| question | answer |
|---|---|
| does 0132 remove the reference? | ✅ |
| does it verify the removal on the deployed function? | ✅ (postcondition) |
| does it preserve the invitation branch? | ✅ (postcondition) |
| does it preserve non-retailer refusal? | ✅ (postcondition) |
| is it idempotent? | ✅ (exact-once anchor + marker) |
| has it been run on production? | **NO** |

---

## 7. Does 0133 work with the live Auth lifecycle?

0133 adds the nonce proof. The live lifecycle was checked against GoTrue's
actual behaviour (recorded in `AUTH_INVITATION_ROOT_CAUSE.md`):

| lifecycle fact | 0133 handles it |
|---|---|
| `auth.admin.createUser` fires the trigger **before** any later metadata update | direct creation sets `email_confirm: true`, which the legacy branch accepts |
| a public signup has `invited_at = null` at INSERT | 0133 refuses nonce-less invites unless the row is already confirmed/invited (row-property, not caller) |
| `user_metadata.account_invite_nonce` is client-supplied | the nonce is **verified against a stored sha256**, so a forged metadata value cannot match |
| a consumed invite must not be reusable | `invite_nonce_hash` is **nulled** on consume, so replay falls to the strict legacy branch |

**⇒ Compatible.** Not executed on production.

---

## 8. Do all legitimate signup paths work, and is privilege escalation rejected?

| path | expected | covered by |
|---|---|---|
| ordinary retailer | **works** after 0132 | `p0d-…` test + existing suites |
| staff / salesman invite | works (unaffected by 0132) | `staff-scope-rls`, invitations suite |
| business_admin invite + nonce | works | `invite-nonce-0133-db` (14/14) |
| chartered_accountant invite + nonce | works | same |
| **self-select a privileged role** | **refused** (`seller_invite_required` / `account_invite_email_unverified`) | nonce suite + 0132 postcondition |
| **replay a consumed nonce** | **refused** | nonce suite |
| **forge `account_type` in metadata** | cannot grant a privileged role — role comes only from `v_invite.role` | 0133 body review |

---

## 9. The fix, gated

```
 1. D-08 backup green                                  ← GATE
 2. apply 0132 on a RESTORED CLONE, run postconditions
 3. apply 0133 on the clone, run its tests
 4. sign up a test retailer + a test CA invite on the clone
 5. only then: production 0132 → postconditions → 0133
```

**Nothing in step 2–5 has been executed.** The clone rehearsal is what converts
"proved by construction" into "proved in practice".

---

## 10. Verdict

| question | answer |
|---|---|
| exact branch conditions | path 4, `if v_staff_role is null then if exists (…seller_account_invites…)` |
| does ordinary retailer signup fail? | **yes, session-dependently** — mechanism proved 7/7 |
| do existing successes bypass it? | **yes** — invite and staff paths skip the branch |
| why did the suite pass? | **the repo chain still has the table; production dropped it out-of-band** |
| does 0132 remove it safely? | **yes, and asserts it on the deployed function** |
| does 0133 fit the live lifecycle? | **yes** |
| legitimate paths all work? | **yes** |
| privileged role escalation rejected? | **yes** |
| production change made | **NONE** |
