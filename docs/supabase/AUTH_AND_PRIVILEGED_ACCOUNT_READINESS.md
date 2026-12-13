# Auth & Privileged Account Readiness (Task F)

**Status:** `IMPLEMENTATION READY — production signup DISABLED by Error D until 0132`
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`
**Production changes: NONE. No account created, invited, revoked or deleted.**

---

## 1. The live auth state (measured 2026-12-13)

| fact | production value |
|---|---|
| `auth.users` | 16 |
| `profiles` | 16 |
| orphaned auth users | **0** |
| unconfirmed | **0** |
| ever invited (`invited_at` not null) | **0** |
| `account_invites` rows | 2 |
| super admins | **1** — `maakalienterprisesb2b@gmail.com` |
| plain admins | 1 — `kumarajit455060@gmail.com` |
| business admins | **0** |
| chartered accountants | **0** |
| trigger on `auth.users` | `on_auth_user_created` → `handle_new_user()` |
| `handle_new_user()` body | 4,021 bytes |
| references `seller_account_invites` | **TRUE** |
| guards that reference with `to_regclass` | **FALSE** |
| uses `invite_nonce_hash` | **FALSE** (0133 not applied) |
| `uq_profiles_single_privileged_role` | **present** |

### The exact Error D defect, quoted from the live body

```plpgsql
-- 3) Existing staff/salesman invitation path (unchanged from 0127).
delete from public.staff_account_invites
 where email = lower(btrim(new.email)) and expires_at > now()
 returning role into v_staff_role;

if v_staff_role is null then
  if exists (
    select 1 from public.seller_account_invites i      ◄── THIS TABLE DOES NOT EXIST
     where i.email = lower(btrim(new.email)) and i.consumed_at is null
  ) then …
```

`public.seller_account_invites` was created by `0072` and dropped by
`0110`/`0127`. In production the table is **absent** (`42P01`). The reference
sits *after* the staff-invite delete, in the branch taken by **every non-staff,
non-account-invite signup** — i.e. every ordinary retailer registering.

plpgsql plans a statement on first execution in a session (the "second call is
fine" caching effect), so whether a given signup fails depends on session
history. That non-determinism is *worse* than a clean failure: it produced the
intermittent "sometimes signup works" behaviour in the original report, and the
16 existing accounts are consistent with signups succeeding on sessions where
the branch had already been planned. **Do not treat the 16 accounts as proof the
path is healthy.**

---

## 2. The two creation paths and what each does

### 2.1 Self-signup (retailer)

```
/auth/sign-up  →  supabase.auth.signUp()
   → GoTrue INSERTs auth.users
   → on_auth_user_created fires handle_new_user() IN THE SAME TRANSACTION
   → handle_new_user decides the profile role
```

**This is and must remain retailer-only.** No account_type other than retailer
may be self-selected. The `account_invites` branch exists solely so that an
address the Super Admin pre-invited as `business_admin` / `chartered_accountant`
gets that role; anything else gets `retailer`.

**What 0132 fixes:** §2 re-states `handle_new_user` *without* the
`seller_account_invites` reference, keeps the 0129 invitation branch, and keeps
non-retailer refusal. Then §6 **asserts** `position('seller_account_invites' in
v_def) = 0` and `handle_new_user` still refuses non-retailer self-signup, and
still has the invitation branch — three postconditions, raised as exceptions if
violated. The fix therefore cannot silently "succeed" while leaving the defect.

### 2.2 Super-Admin-created account (business_admin / CA)

```
/admin/accounts  →  createPrivilegedAccountAction()   'use server'
   ├─ requirePermission('accounts.create')  (Super Admin only)
   ├─ reserve account_invites row
   ├─ generate a 32-byte nonce with crypto.randomBytes
   ├─ write ONLY sha256(nonce) → account_invites.invite_nonce_hash
   └─ adminClient.auth.admin.createUser({ email_confirm: true,
        user_metadata: { account_invite_nonce: <raw nonce> } })
```

- `auth.admin.createUser` runs **only** in `lib/admin/account-actions.ts:208`,
  server-side, using the service-role client that throws without its key.
- `email_confirm: true` — the address is trusted because the Super Admin typed it.
- The raw nonce goes only to the Auth Admin API metadata; the database stores
  only the sha256. A database leak therefore does not yield a usable nonce.

**Compensation matrix (already implemented):**

| failure point | compensation |
|---|---|
| invite reserved, `createUser` fails | invite row is **deleted**, an audit row is written |
| `createUser` succeeds, role mismatch | the auth user is **deleted** |

---

## 3. The nonce proof (0133) — what it guarantees

| requirement | implementation | verified by |
|---|---|---|
| CSPRNG nonce | `randomBytes(32).toString('hex')` (`lib/accounts/actions.ts:70`) | `invite-nonce-0133-db.test.ts` |
| hash-only storage | `sha256Hex(nonce)` written; raw never persisted | same |
| one-time | `invite_nonce_hash` cleared/consumed on use | same |
| expiry | `account_invites.expires_at` compared at signup | same |
| replay refused | a consumed nonce cannot prove a second signup | same |
| fail-closed legacy path | nonce-less branch accepts **only** already-confirmed / already-invited rows | `0133` §1b + tests |

**The trap that was already closed in PR #157 (do not reopen):** the v1 legacy
branch originally trusted the *caller*. But GoTrue connects as `postgres` for
**both** admin invites and public signups, so "trusted caller" is not a
distinguisher. A stranger's public signup arrives on the same connection as an
admin invite. The nonce-less relaxation was therefore narrowed to rows already
confirmed/invited — a property of the *row*, not of the *connection*.

---

## 4. Collisions, cleanup, audit

| concern | state |
|---|---|
| **email collision** | `account_invites.email` unique-per-live-invite; a second invite for a live address is refused (`account_invite_inactive`) |
| **phone collision** | privileged accounts get a placeholder `__privileged_<role>_<id>__` phone so a real customer phone can never collide with a staff identity |
| **dead invite** | expired/revoked invite → signup **refused** with `account_invite_inactive`; an old link cannot mint a privileged profile |
| **audit** | `super_admin_audit_logs` row written **after** the profile insert (its `actor_id` FK requires the profile to exist) |
| **sole Super Admin** | `uq_profiles_single_privileged_role` present; production has exactly 1. A second Super Admin is forbidden by constraint *and* by owner policy |
| **orphans** | 0 — every `auth.users` row has a `profiles` row |

---

## 5. Role policy — what is enforced where

| actor | may | may not | enforced by |
|---|---|---|---|
| **Ayush Kumar** (Super Admin) | everything | — | sole `super_admin`, single-privileged index |
| `business_admin` | operations: orders, catalog edits within allowlist | **publish**, GST/HSN/rate changes, security/roles, CA-only exports, protected pricing | `business_admin` allowlist (`account-roles-and-permissions.test.ts`) |
| `chartered_accountant` | `finance.reports.view`, `finance.reports.export` — **read-only** | any write, user management, filing returns | CA has exactly 2 permissions; refused on every operational route |

CA reports must always render:

> **"Preparation data only — not filed returns."**

with `preparation_only=true`, `filed=false`, `gstn_integrated=false`. There is
**no** GSTN/e-invoicing integration; no such claim is made anywhere.

---

## 6. Safe creation procedure for the owner (nothing executed)

When the owner is ready, and **only after** D-08 is green and 0132/0133 are
applied:

1. Confirm `select count(*) from profiles where role='super_admin'` = **1**.
2. Create `business_admin` for `Maharaniownerb2b@gmail.com` **via the admin
   UI**, never by raw SQL — the UI mints the nonce and writes the audit row.
3. Create `chartered_accountant` for `mahanicab2b@gmail.com` the same way.
4. Verify the invite row shows a `invite_nonce_hash` and the profile has the
   intended role.
5. **Never** create a second Super Admin.
6. Verify the CA account is refused by every `/admin/*` route except `/ca`.

> **Auth: implementation READY. Production signup remains BROKEN by Error D
> until 0132 §2 is applied. No account was created in this run.**
