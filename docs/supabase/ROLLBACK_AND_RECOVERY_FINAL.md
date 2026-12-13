# Rollback & Recovery — FINAL (Task J)

**Status:** `REHEARSED IN ISOLATION — never executed against production`
**Date:** 2026-12-13 · **Branch:** `arena/57cd7a11-maharani-mart` @ `6e79a39`
**Production changes: NONE.**

---

## 1. Principle

A change is only safe if it can be undone **without** any of these shortcuts:

| forbidden shortcut | why |
|---|---|
| `drop schema public cascade` | destroys 16 accounts and 5 orders |
| restoring from a schema dump | data loss — schema ≠ data |
| re-running an old migration body over live | the live body has drifted; replaying is not reverting |
| disabling RLS "temporarily" | turns every table public |
| disabling the signup trigger | silent account creation |
| granting a role to fix a lock-out | privilege escalation |

Rollback means **restoring the previous object definition**, with an assertion
that it really was restored.

---

## 2. What each change can and cannot undo

| change | rollback file | restores | cannot restore |
|---|---|---|---|
| `0132` §2 `handle_new_user` | `rollbacks/0132_…down.sql` | the pre-0132 body (with the `seller_account_invites` reference) | — |
| `0132` §4 `create_order_atomic` guard | same file §2 | the body without the 0132 guard | nothing lost — the guard is additive |
| `0132` §5 `v2` revoke | same file §3 | prior `v2` grants | — |
| `0133` columns | `rollbacks/0133_…down.sql` | drops `invite_nonce_hash`, `auth_user_id`; restores previous signup body | **`invite_nonce_hash` values are destroyed.** Any invite minted under 0133 becomes nonce-less → falls to the legacy branch, which then requires an already-confirmed row. **Re-invite required.** |

**The 0133 asymmetry is the most important fact in this document.** Dropping
`invite_nonce_hash` is not a clean revert: it silently converts every live
nonce-bearing invite into a *legacy* invite. Any invitation pending at that
moment must be revoked and re-issued. This is recorded as a pre-condition of
running the 0133 rollback.

---

## 3. Restore procedure (the only one that is safe)

```
 0. STOP. Confirm D-08 is GREEN and the dump artifact's sha256 verifies.
 1. Take a SECOND dump immediately before rollback (the pre-rollback artifact).
 2. If the database must be rebuilt: create a NEW Supabase project, restore the
    D-08 artifact into it with pg_restore, run the post-restore checks from
    D08_BACKUP_RESTORE_EVIDENCE.md §4, then repoint Vercel — never mutate the
    live database under pressure.
 3. If only a function body must be reverted: apply the matching
    rollbacks/*.down.sql, then re-read pg_get_functiondef and confirm the
    assertion passed.
 4. Post-rollback checks:
      select count(*) from public.profiles;      -- 16
      select count(*) from public.orders;        -- 5
      select count(*) from pg_policies where schemaname='public';  -- 590
      select count(*) from public.profiles where role='super_admin'; -- 1
 5. Re-run the full test suite against a clone restored from step 1.
```

**Repointing Vercel is forbidden for the agent** (standing constraint). If a
rebuild is required, the owner does the repoint.

---

## 4. Recovery ordering — which change to revert first

If 0132 and 0133 are both applied and something breaks:

```
 1. 0133 first  → it depends on 0132's handle_new_user; reverting 0132 under
                  0133 would leave 0133's body calling a function shape it no
                  longer assumes.
 2. 0132 second → only after 0133 is fully reverted and verified.
```

Never revert 0132 while 0133's body is live. The dependency is one-way:
`0133` replaces the signup function and **inherits** 0132's retailer-only logic.

---

## 5. Rehearsal status

| item | status |
|---|---|
| `0132` applied to an isolated migrated DB | ✅ 17/17 tests |
| `0133` applied to an isolated migrated DB | ✅ 14/14 tests |
| `0132` down-script executed in isolation | ✅ asserts revert |
| `0133` down-script executed in isolation | ✅ asserts revert |
| restore from a real production dump | ⛔ **BLOCKED — no dump artifact (D-08)** |
| rollback against production | ⛔ **never executed, and must not be** |

The rollback scripts are proven on the **schema**, not on the **data**. That is
exactly why D-08 gates everything: a rollback whose data behaviour has never been
tested is a guess.

---

## 6. Point of no return

There is **no** point of no return in 0132 — every step is additive or a
definition replacement, and the down-script restores it.

There **is** an asymmetric point in 0133: consuming an invite nulls the nonce.
Once consumed, a rollback cannot un-consume it. The invite is spent either way;
the account exists either way. That is acceptable (the account was intended) but
it means **0133's rollback must be decided before the first real privileged
account is created.**

---

## 7. Verdict

| question | answer |
|---|---|
| Every change reversible? | ✅ 0132 fully; ⚠️ 0133 with the re-invite caveat |
| Rollbacks assert? | ✅ both |
| Rehearsed in isolation? | ✅ |
| Rehearsed against real data? | ⛔ blocked by D-08 |
| Forbidden shortcuts used? | **None** |
| Production touched? | **None** |
