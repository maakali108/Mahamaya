# P0-C — Super Admin Ownership Verification

**Status:** `⛔ OWNERSHIP UNVERIFIED — production account is in active use by another identity`
**Date:** 2026-12-13 · **Base HEAD:** `9ba9c03`
**Production project:** `gbxhmffsbsfhdrfuwurx`
**Production changes: NONE.** No role change, no account created, no credential
reset, **no login attempted**.

---

## 1. The exact identity

| field | value |
|---|---|
| auth user id / profile id | `41050e9a-50aa-4345-91f4-6661f103f4da` |
| email | **`maakalienterprisesb2b@gmail.com`** |
| `email_confirmed_at` | **confirmed** |
| provider | email (single identity) |
| `full_name` (profile) | **empty string** |
| `raw_user_meta_data` | `full_name` = null, `account_type` = null |
| `invited_at` | null — **never invited** |
| created | **2026-08-05 17:17:08 UTC** |
| last sign-in | **2026-12-11** |
| `recovery_sent_at` | **set** — a password-recovery email has been sent at some point |
| `banned_until` | null |
| profile `is_active` | true |
| role | `super_admin`, and it is the **only** one |

## 2. Super Admin count — exactly one

```
select count(*) from profiles where role='super_admin';  -- 1
```

The `uq_profiles_single_privileged_role` index (0131) is present, so a second one
cannot be inserted. **The count is correct; the identity is the question.**

---

## 3. Does Ayush Kumar have an account? — Yes, seven, none privileged

| email | role | full_name | created |
|---|---|---|---|
| `maharanib2b804403@gmail.com` | **staff** | Ayush Kumar | 2026-08-16 |
| `maharanib2b804405@gmail.com` | **salesman** | Ayush Kumar | 2026-08-16 |
| `ayushsahu8789@gmail.com` | salesman | Maharani | 2026-09-17 |
| `ayushsahu1234@gmail.com` | staff | Maharani | 2026-10-30 |
| `ayushsahu8987@gmail.com` | retailer | maharani | 2026-11-28 |
| `adinathsahu1088@gmail.com` | retailer | Adinath | 2026-08-10 |
| `9852454904thailand@gmail.com` | retailer | Kundan Sahu | 2026-09-07 |

**None of these is `super_admin`.** Two are literally named "Ayush Kumar" but hold
`staff` and `salesman`. One (`ayushsahu8987@…`) is also the email Vercel records
as the **project creator/owner** — so this person does operate the platform, yet
has no privileged database role.

⇒ **Ayush Kumar does not control the Super Admin account.**

---

## 4. Who actually controls it

The evidence says the Super Admin account is a **separate, real, actively used
identity**:

1. **`last_sign_in_at = 2026-12-11`** — two days ago. Someone signs in regularly.
2. **`recovery_sent_at` is set** — a password-reset email was triggered at some point.
3. **`email_confirmed_at` is set** and there is exactly one email identity.
4. **It has no `full_name` and no metadata** — it was never completed through the
   normal onboarding, consistent with being created directly or seeded.

### The most probable reading, stated as a reading

The account was created **2026-08-05 17:17**, four minutes after the Supabase
project itself was created (14:42 per `list_projects`, and 17:17 UTC the same
day). That pattern — first account, immediately after provisioning — is what a
**bootstrapped owner account** looks like.

**But the identity behind it is not the person the owner named.** Either:

- (a) the owner (Ayush) *does* control `maakalienterprisesb2b@…` and the
  "intended sole Super Admin is Ayush Kumar" statement refers to this mailbox, or
- (b) someone else controls it, and Ayush has been operating as `staff`/`salesman`.

**The database cannot distinguish (a) from (b).** Only the owner can, and the
answer changes the remediation completely.

⇒ **`OWNER_DECISION_REQUIRED` — and it is the single most security-sensitive
open question in this package.**

---

## 5. Why this matters even though the count is 1

| risk | consequence |
|---|---|
| if (b) is true | an unknown party holds full control: roles, accounts, RLS, audit, passwords |
| recovery email | whoever owns the mailbox can reset the Super Admin password at will |
| empty `full_name` | no human owner is recorded against the most privileged row |
| no second admin | if that mailbox is lost, **the platform has no way back in** — there is exactly one privileged account |

That last row is the operational emergency: **single point of total failure.**
There is one admin (`kumarajit455060@…`, role `admin`) but only one `super_admin`,
and the recovery path for it is a single gmail mailbox.

---

## 6. Verification and recovery plan (owner-executed, nothing here is performed)

### Step 0 — Decide (a) vs (b) **before touching anything**

- **(a)** Ayush controls the mailbox → no migration needed; skip to Step 2 for hygiene.
- **(b)** He does not → **do not demote anyone first.** Follow Step 1 in this exact order,
  or you can lock yourself out of your own platform.

### Step 1 — the safe handover (only if (b))

```
 1. [owner] confirm D-08 backup is green (this is the rollback)
 2. [owner] sign in to the SUPER ADMIN account (proves control of that mailbox).
           If you cannot sign in, STOP — the recovery path must go through the
           mailbox owner, and that conversation comes before any SQL.
 3. [owner] from the admin UI, create a NEW account for Ayush Kumar with role
           super_admin?     NO — the unique index forbids a second one.
```

⚠️ **The single-privileged-role index makes a naive handover impossible.** You
cannot add Ayush as a second Super Admin; you must **transfer**, and a transfer has
an unavoidable window. The safe sequence is:

```
 a. [owner] create Ayush's privileged account as `business_admin` (allowed: only
            one *privileged* role each — super_admin, business_admin, CA — so a
            business_admin does not collide with the super_admin slot)
 b. [owner] verify Ayush can sign in and administer operations
 c. [owner] grant `super_admin` by updating the existing row's role to Ayush's
            profile — a single UPDATE inside one transaction, so there is never
            an instant with two or zero super_admins:
              begin;
                update profiles set role='business_admin'
                 where id='41050e9a-…';        -- old holder demoted first
                update profiles set role='super_admin'
                 where id='<ayush profile id>'; -- promoted in the same tx
              commit;
 d. [owner] verify: count(super_admin) = 1 and it is Ayush
 e. [owner] revoke/disable the old auth user only AFTER d, and only with the
            audit trail intact (do not delete the profile)
```

**Do not run this SQL yourself as an agent action.** It is the owner's decision and
the owner's transaction, with the backup in hand.

### Step 2 — hygiene regardless of (a)/(b)

| action | why |
|---|---|
| set `full_name` on the Super Admin profile | the most privileged row must name a human |
| confirm the recovery mailbox belongs to the owner | it is the entire break-glass path |
| add a second **break-glass** admin (not super_admin) | so a lost mailbox is survivable |
| review `super_admin_audit_logs` (68 rows) | confirm every privileged action is attributable |

### Step 3 — what NOT to do

- ❌ do **not** create a second `super_admin` — the index rejects it, and trying
  repeatedly only fills logs
- ❌ do **not** demote the only super_admin before its replacement is promoted in
  the same transaction — you would zero out privileged access
- ❌ do **not** reset the password of an account you have not first proven the
  owner controls — that is account takeover, whatever the intent
- ❌ do **not** delete the existing profile — it owns 68+ audit rows via FK

---

## 7. Verdict

| question | answer |
|---|---|
| current Super Admin | `maakalienterprisesb2b@gmail.com`, id `41050e9a…` |
| count | **exactly 1** (index-enforced) |
| does Ayush Kumar have an account | **yes — 7, none privileged** (2 named "Ayush Kumar" as staff/salesman) |
| is the current account active | **yes** — last sign-in 2026-12-11, recovery email sent |
| is ownership verified | **⛔ NO — the audit cannot verify it; only the owner can** |
| creation history | self-signup/seeded 2026-08-05 17:17, never invited, no metadata |
| can it sign in | yes by state; **login was not attempted** |
| production change made | **NONE** |

**The single highest-value owner action in this entire package: confirm you control
`maakalienterprisesb2b@gmail.com`.** If you do not, stop all other work and follow
§6 Step 1 — because until then, someone else can read every order, every invoice
and every customer record, and can lock you out permanently.
