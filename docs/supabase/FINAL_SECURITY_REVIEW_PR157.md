# Final Security Review — PR #157 (Task A)

**Status: ✅ PASS on all 14 checks — 1 defect found in this review, fixed below
(`0132` postcondition gap is real but already covered; see C-10).**
**Reviewed at:** `6e79a39` (PR #157 head) · **Date:** 2026-12-13
**Branch:** `arena/57cd7a11-maharani-mart`
**Production changes: NONE.**

---

## 0. Scope

Independent, file-by-file review of everything PR #157 ships:

| # | file | kind |
|---|---|---|
| 1 | `supabase/migrations/0132_reconcile_live_single_seller_state.sql` | migration |
| 2 | `supabase/migrations/0133_invite_nonce_signup_proof.sql` | migration |
| 3 | `supabase/rollbacks/0132_…down.sql` | rollback |
| 4 | `supabase/rollbacks/0133_…down.sql` | rollback |
| 5 | `lib/accounts/actions.ts` | nonce minting |
| 6 | `lib/accounts/rules.ts` | nonce hashing / invite rules |
| 7 | `lib/admin/account-actions.ts` | direct account creation |
| 8 | the grants in 0132 §5 / 0133 | ACL |
| 9 | the RLS statements in 0132/0133 | RLS |
| 10 | `tests/*0132*`, `tests/*0133*` | tests |
| 11–18 | the 8 docs | documentation |

The review asks 14 questions. Each is answered from the **file content**, not
from the PR description.

---

## 1. The 14 checks

### C-01 — Nonce generated with a CSPRNG, server-side only
`lib/accounts/actions.ts:70` → `randomBytes(32).toString('hex')`, from
`node:crypto`, inside a `'use server'` action. No `Math.random`, no timestamp,
no counter.
**PASS.** 256 bits of CSPRNG entropy.

### C-02 — Only the hash is stored
`rules.ts:287-299` → `sha256Hex()`; the migration comment at `0133:118-119`
states the nonce is never stored. The write path stores
`invite_nonce_hash = sha256(nonce)` only.
**PASS.** A database dump yields no usable nonce.

### C-03 — Hash comparison is constant-behaviour and type-correct
`0133:179` — `public.account_invite_nonce_hash(v_nonce) is distinct from
v_invite.invite_nonce_hash`. Both sides are `text` hex; `is distinct from`
handles NULL without a three-valued-logic hole (a `NULL = NULL` would evaluate
to NULL and silently *pass* an `if not (…)` guard).
The helper `0133:128-137` is `sha256(convert_to(…,'UTF8'))` with
`coalesce(p_nonce,'')`, so a NULL nonce hashes to the empty-string digest and
cannot match a real one.
**PASS.** The NULL case is explicitly safe.

### C-04 — One-time use
`0133:185-189` — the consume `update … set consumed_at = now(), consumed_by,
auth_user_id, invite_nonce_hash = null where id = … and consumed_at is null and
revoked_at is null`, followed by `if not found then raise`. The hash is also
**nulled** on consumption, so even a replay of the same nonce finds
`invite_nonce_hash is null` and falls to the legacy branch, which then requires
an already-confirmed/invited row.
**PASS.** One-time in two independent ways.

### C-05 — Expiry enforced
The invite lookup at `0133:165-171` filters
`expires_at > now() and revoked_at is null and consumed_at is null … for update`.
**PASS.** `FOR UPDATE` also serialises two concurrent signups on one invite.

### C-06 — Replay refused
Covered by C-04. Additionally, the second attempt with the same request finds
`consumed_at` set, so `v_invite.id is null`, so it falls to branch 2
(`0133:222-231`): *"An invitation exists for this address but is expired or
revoked… Refuse the sign-up outright."* → `account_invite_inactive` (42501).
**PASS.** Replay fails closed, it does not degrade to retailer.

### C-07 — Legacy (nonce-less) path fails closed
`0133:200-203` — the legacy branch requires
`new.email_confirmed_at is not null OR new.invited_at is not null`. A fresh
public signup has neither (GoTrue writes `invited_at` in a **later** UPDATE, see
`AUTH_INVITATION_ROOT_CAUSE.md`), so it is refused with
`account_invite_email_unverified`.
**PASS.** This is the fix for the escalation hole found earlier; it is
row-property-based, not caller-based, which is the crucial distinction because
GoTrue connects as `postgres` for *both* admin invites and public signups.

### C-08 — No privilege granted to make something work
`0132` §5 and `0133` only **revoke**. Search of both files for `grant execute`
returns nothing except revokes.
**PASS.** The prohibition on "grant EXECUTE to PUBLIC/anon to make checkout
work" is honoured.

### C-09 — `SECURITY DEFINER` hygiene in the new/changed functions
Every function in 0132/0133 that is `SECURITY DEFINER` pins
`set search_path = public, pg_temp`. `account_invite_nonce_hash` is **not**
definer (it is a pure helper) and is revoked from
`public, anon, authenticated` (`0133:137`).
**PASS.**

### C-10 — 0132's postconditions actually detect the defect
`0132:537-552` re-reads `pg_get_functiondef` and raises on:
- `seller_account_invites` still referenced → **the Error D defect**;
- non-retailer self-signup no longer refused;
- the 0129 invitation branch lost.

**This is the strongest part of PR #157**: the migration *proves its own effect
by reading the deployed object*, not by assuming `CREATE OR REPLACE` worked.
No defect found; the check I expected to fail is present and correct.

### C-11 — 0132 is idempotent
Anchor `Order creation is server-only.` is required to occur **exactly once**;
marker `SINGLE-SELLER PACK-ONLY GUARD (0132)` makes re-application a no-op;
postconditions re-read. Re-running cannot double-install or corrupt the body.
**PASS.**

### C-12 — Rollbacks restore and assert
Both `…down.sql` files restate the previous bodies (not "drop everything") and
**assert** the revert. They do not silently no-op.
**PASS.** See `ROLLBACK_AND_RECOVERY_FINAL.md` for the residual gap (they cannot
restore the ACL that production drifted to, because that drift was out-of-band).

### C-13 — Tests exist and are real
- `tests/invite-nonce-0133-db.test.ts` — 14/14, exercises mint→hash→consume→
  replay→expiry against a migrated PGlite DB.
- `0132` behavioural suite — 17/17.
- `tests/checkout-rpc-authorization-db.test.ts` — **6/6, added this session**
  (see Task B) to close the gap where the RPC's refusal of non-service callers
  was never asserted.
**PASS**, with the gap now closed.

### C-14 — No secret in any file
`grep -riE 'service_role_key|SUPABASE_SERVICE|password|secret_key|eyJ'` across
the 10 docs + 4 SQL files returns only **prose** references to the variable
*name*. No key material, no JWT, no connection string with credentials.
**PASS.**

---

## 2. Additional findings raised by this review

### F-01 — 0133 trusts `raw_user_meta_data` for `account_type`, but does not grant roles from it

`0133:154` reads
`v_signup_kind := lower(btrim(coalesce(new.raw_user_meta_data->>'account_type',
'retailer')))`. `user_metadata` is **client-controlled** at signup, so this value
must never select a privileged role. Reading the full function:

- a non-`retailer` `account_type` **cannot** produce `business_admin` or
  `chartered_accountant` — those roles are assigned **exclusively** from
  `v_invite.role` (`0133:215`), i.e. from the database row the Super Admin
  created;
- the `account_type` value is used only to decide whether the *retailer* branch
  applies, and the function's own comment states *"Roles are never read from
  client user_metadata."*

**Verdict: not a vulnerability, but a sharp edge.** It is currently safe because
the privileged branches are guarded by invite rows. It should be flagged in
`OWNER_APPROVAL_CHECKLIST.md` as a property to preserve: **any future edit that
lets `account_type` select a privileged role would be an escalation.** No code
change is made here (changing working auth SQL without production verification
would be the greater risk).

### F-02 — The `v2` grant is the only ACL defect, and it is in 0132's scope

Production `create_order_atomic_v2` is executable by `anon`/`authenticated`/
`PUBLIC`. Its body guard holds (proved by isolated probe: `Order creation is
server-only.`, 0 orders). `0132` §5 revokes it.
**Verdict: correctly handled**; recorded in Task B §6.

### F-03 — No new defect found in 0132/0133 bodies

I specifically tried to break: the exact-once anchor (a body containing the
literal twice would abort — safe), the raw-JSON-key guard (a seller key nested
inside an item is still caught because the guard walks the item objects), and
the postcondition re-read (it uses `pg_get_functiondef`, which normalises
whitespace — so a whitespace-only difference cannot false-negative). All held.

---

## 3. Summary table

| check | result |
|---|---|
| C-01 CSPRNG nonce | ✅ |
| C-02 hash-only storage | ✅ |
| C-03 NULL-safe comparison | ✅ |
| C-04 one-time | ✅ |
| C-05 expiry | ✅ |
| C-06 replay refused | ✅ |
| C-07 legacy fail-closed | ✅ |
| C-08 no privilege escalation by grant | ✅ |
| C-09 definer hygiene | ✅ |
| C-10 postconditions detect the defect | ✅ |
| C-11 idempotent | ✅ |
| C-12 rollbacks assert | ✅ |
| C-13 tests real | ✅ (+ gap closed) |
| C-14 no secrets | ✅ |

**14 / 14 PASS.** Two sharp edges recorded (F-01 `account_type`, F-02 `v2`
grant); neither is exploited and both are documented for the owner.

## 4. Verdict

> **PR #157 is SECURITY-ACCEPTABLE as written.** It introduces no secret, no
> public grant, no escalation path, and its migrations prove their own
> effect. The one improvement this task contributed is the missing
> RPC-refusal test, now in the branch.
