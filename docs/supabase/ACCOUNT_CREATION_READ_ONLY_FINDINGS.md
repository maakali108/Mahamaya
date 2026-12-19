# Account creation — read-only findings and proposal

Status: proposal only. No SQL below was executed; no production change is authorized by this document.

On 2026-12-13, a read-only catalog inspection of the previously identified `maharanimaa` project found:

* `auth.users` has an enabled `on_auth_user_created` trigger calling `public.handle_new_user`. Its current body no longer references `seller_account_invites`, contrary to the older forensic audit. It consumes a matching account invitation and requires either `email_confirmed_at` or `invited_at` at insert. Whether Supabase Auth's direct `createUser({email_confirm:true})` satisfies this for this installation has **not** been tested; no account was created.
* `profiles.phone` has a unique index. The direct account form is being changed to require the owner's actual mobile instead of an artificial placeholder.
* `profiles` has no index on role. In particular the role uniqueness index in migration 0131 is absent. The UI's pre-check alone is not race-safe. The pinned-email Auth uniqueness prevents duplicate creation of the same email, but does not guarantee role uniqueness across other workflows.

## Separate proposal — do not execute without approval

First verify project identity, current profiles grouped by the relevant roles (counts only), schema and existing grants, and take and restore-test an appropriate backup. Review the effect on existing users and all role-writing paths. If and only if counts are at most one per role and the owner approves, consider the narrowly scoped partial unique index already proposed by `supabase/migrations/0131_single_privileged_account_role.sql`:

```sql
create unique index uq_profiles_single_privileged_role
  on public.profiles (role)
  where role in ('business_admin', 'chartered_accountant');
```

This index protects those two roles, **not** the Super Admin role; independently verify the sole-Super-Admin enforcement before any rollout. If duplicates exist, stop for a separate owner decision; do not remove or change accounts automatically. Test the exact production-compatible proposal and rollback on an isolated clone before seeking production approval. The wider 0132/0133 proposals affect other workflows and must not be assumed necessary or applied as part of this index proposal. No claim is made that the index resolves the page errors.

### Index impact and rollback

The index checks all existing profiles and fails without changing rows if either role already has duplicates. Once present it rejects an insert or role update that would create a second profile of either role, including inactive profiles; it does not alter existing records, grants, RLS, Auth users, phone numbers or Super Admin roles. It may take locks and consume storage while building; scheduling and lock impact must be assessed on a restored clone. For rollback, after separate authorization, `drop index if exists public.uq_profiles_single_privileged_role;` removes only the uniqueness enforcement, not profiles. It permits future duplicate roles and must not be treated as data recovery. The existing repository rollback is `supabase/rollbacks/0131_single_privileged_account_role.down.sql`.

## Diagnostic and rollout limits

The available Vercel connector exposes build events, not request runtime logs. The catalog digest `67944604` cannot be mapped to a cause from the database catalog alone, and the failed database-management request's exception is also unavailable. Read-only SQL counts run as the diagnostic database role do not reproduce the Super Admin's PostgREST/RLS session. The local change adds fixed-stage, allowlisted-code logs; it does not prove the cause or fix either page and will not collect production evidence until separately deployed. A sanitized runtime exception and timestamp for each route, or a safe isolated reproduction of the same failure, remains required.

The role check in the account action is not an atomic uniqueness guarantee without the proposed index. The action accepts no `super_admin` account type and verifies the resulting profile, but that does not prove a global single-Super-Admin invariant across every separate administrative database path. Supabase Auth and trigger behavior must be exercised on an isolated, production-compatible environment before any rollout; do not test by creating production accounts.

## Separate sole-Super-Admin design — proposal only

0131's index does **not** include `super_admin`. To establish at most one profile with that role across direct writes, role changes and concurrent transactions, propose a second partial unique index, independently of 0131:

```sql
-- PROPOSAL ONLY; never run without the separate preflight and approval below.
create unique index uq_profiles_one_super_admin
  on public.profiles (role)
  where role = 'super_admin'::public.user_role;
```

This covers inactive profiles too; it prevents a replacement until the existing role has been deliberately changed. It establishes **at most** one, not the existence of one or the correctness of the owner's identity. It does not authorize any promotion, grant, RLS policy or privilege. It must not be mistaken for authorization checks. Determine whether any other semantically equivalent unique index already exists: do not treat `IF NOT EXISTS` as proof the named index has the correct definition. Check target-role duplicate counts and confirm which sole identity is intended; if multiple, STOP and request an explicit owner decision, never automatically alter accounts. Inspect all role-transition/bootstrap and recovery workflows, plan downtime/locks, verify a restorable backup and rehearse on a restored isolated clone with the actual schema. Test concurrent writers with a multi-connection PostgreSQL test; PGlite's single connection cannot prove concurrency behavior. If approved, coordinate this index with 0131 only after verifying its independently required 0128 role enum labels; never blindly apply historical migrations 0126–0133 to a drifted database.

Rollback proposal, **only after separate authorization**:

```sql
drop index if exists public.uq_profiles_one_super_admin;
```

This removes the singleton backstop but changes no accounts; it allows future duplicates. Resolve recovery/account-ownership risks before rollback. Tests `tests/direct-account-isolated-db.test.ts` exercise the proposed index on repository-migrated PGlite only: they show a second role update is rejected and pre-existing duplicates prevent index creation without changing the profiles. They do not establish production index state or hosted Auth behavior.

## Isolated direct creation proof and gap

`tests/direct-account-isolated-db.test.ts` reserves synthetic addresses as a fixture Super Admin and inserts synthetic auth rows with owner-entered phones into a repository-migrated PGlite database through 0132. Its trigger assigns and persists both expected roles and phones; an INSERT without email confirmation is rejected and the invite remains unused. This models the four-argument legacy path and a confirmed row, not actual hosted GoTrue's `createUser` timing, password storage or network failure behavior. The production trigger was inspected in an earlier separately authorized read-only session, but the PGlite database is not a restored production clone. Never test this by creating a production account.

A further isolated test demonstrates that the 0132 trigger's broad `unique_violation` handler maps a duplicate-role index failure to `phone_already_registered`, even when the supplied phone is distinct. The local action now reports an ambiguous phone-or-role conflict rather than asserting that the phone is definitely the problem. This test describes the repository trigger; it is not proof of the current hosted Auth error message.

## Owner-selected role-index preflight (latest session)

The owner selected the two narrowly scoped role-uniqueness indexes, conditional on read-only preflight and stopping if a verified backup is missing. A fresh read-only check of the previously identified production project `maharanimaa` (`gbxhmffsbsfhdrfuwurx`) returned one `super_admin`, zero `business_admin`, and zero `chartered_accountant` profiles; all three enum labels exist. The only `profiles` indexes returned were its primary key and unique phone index; neither proposed role index exists. These are point-in-time counts only, not proof of owner identity or freedom from concurrent changes.

**Stopped before DDL:** no current backup artifact with checksum and successful isolated-restore evidence is available in the repository or supplied to this session, and no restored production-compatible clone or true concurrent-writer test has been demonstrated. No index, migration, role, account or data was changed. The earlier PGlite index tests do not replace the promised restore/production-compatible preflight. `docs/supabase/D08_OWNER_BACKUP_GUIDE.md` describes an owner-controlled backup and isolated-restore process; counts in old guides are historical and should not be used as current expected values. After evidence exists, repeat the preflight immediately before execution, assess locks and the ownership/recovery implications, and proceed only within the owner's authorized two-index scope if all conditions are met. No passwords, OTPs or backup contents should be posted in chat.
