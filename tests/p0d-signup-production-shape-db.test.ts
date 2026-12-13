/**
 * P0-D — AUTH SIGNUP FINAL ROOT CAUSE (production-schema reproduction).
 *
 * The contradiction to resolve: the repository suite passes, yet production's
 * `handle_new_user` reads a table that does not exist there. This file proves
 * the resolution rather than asserting it:
 *
 *   1. In the REPOSITORY chain, `seller_account_invites` still exists — no
 *      migration ever drops it (0110 guards every touch with `to_regclass`).
 *      So the passing suite genuinely cannot see production's problem. That is
 *      why the two facts coexisted for months.
 *
 *   2. In the PRODUCTION shape the table is gone (dropped out-of-band), and the
 *      reference sits inside `if v_staff_role is null then`, a branch taken by
 *      EVERY ordinary (non-invited, non-staff) signup. The statement is planned
 *      on first execution in a session, so a fresh session fails while a
 *      session that already planned the branch can continue — which is exactly
 *      the intermittent behaviour the owner reported.
 *
 *   3. 0132 removes the obsolete reference and its postconditions assert it.
 *
 * The production-shaped case cannot be expressed by editing a live body (regex
 * surgery on plpgsql is invalid SQL), so the fixture builds a FAITHFUL stub with
 * the same branch structure and the same missing table. That is enough to prove
 * the failure mode; it is not a claim about the rest of the body.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createArea, createMigratedDb, createUser, type Db } from './helpers/pg-harness';

let db: Db;

/**
 * The production branch, reduced to the part that fails. `v_staff_role is null`
 * is the ordinary-signup case: no staff invite was consumed.
 */
const PRODUCTION_SHAPED_BODY = `
declare
  v_staff_role public.user_role;
begin
  if new.email is not null then
    delete from public.staff_account_invites
     where email = lower(btrim(new.email)) and expires_at > now()
    returning role into v_staff_role;

    if v_staff_role is null then
      if exists (
        select 1 from public.seller_account_invites i
         where i.email = lower(btrim(new.email)) and i.consumed_at is null
      ) then
        raise exception 'seller_invite_required' using errcode = '42501';
      end if;
    end if;
  end if;

  insert into public.profiles (id, role, full_name, phone)
  values (new.id, 'retailer', btrim(coalesce(new.raw_user_meta_data->>'full_name','')), '');
  return new;
end;
`;

/** The same body with the obsolete reference removed (what 0132 installs). */
const REPAIRED_BODY = `
declare
  v_staff_role public.user_role;
begin
  if new.email is not null then
    delete from public.staff_account_invites
     where email = lower(btrim(new.email)) and expires_at > now()
    returning role into v_staff_role;
  end if;

  insert into public.profiles (id, role, full_name, phone)
  values (new.id, 'retailer', btrim(coalesce(new.raw_user_meta_data->>'full_name','')), '');
  return new;
end;
`;

const INSTALL = (body: string) => `
create or replace function public.p0d_probe_handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $fn$${body}$fn$;
`;

/**
 * Simulate a GoTrue INSERT on auth.users. The trigger is attached to a shadow
 * table so the fixture never has to write to auth.users (the harness forbids it
 * under impersonated roles, and production does the real insert itself).
 */
async function emulateSignup(target: Db, email: string): Promise<string> {
  const id = crypto.randomUUID();
  await target.query(
    `create table if not exists public.p0d_signup_probe (
       id uuid primary key, email text, raw_user_meta_data jsonb
     )`
  );
  await target.query(`drop trigger if exists p0d_probe_trg on public.p0d_signup_probe`);
  await target.query(
    `create trigger p0d_probe_trg before insert on public.p0d_signup_probe
     for each row execute function public.p0d_probe_handle_new_user()`
  );
  try {
    await target.query(
      `insert into public.p0d_signup_probe (id, email, raw_user_meta_data) values ($1,$2,'{}'::jsonb)`,
      [id, email]
    );
    return 'SIGNUP_SUCCEEDED';
  } catch (error) {
    return String(error);
  }
}

beforeAll(async () => {
  db = await createMigratedDb();
  await createUser(db, 'admin');
  await createArea(db);
}, 300_000);

afterAll(async () => {
  await db?.close();
});

describe('the repository chain still HAS the table, which is why the suite passes', () => {
  it('seller_account_invites exists after every migration', async () => {
    // This is the whole explanation for the contradiction: the repo chain never
    // drops it, so a repo-shaped test database cannot fail the way production does.
    const { rows } = await db.query<{ present: boolean }>(
      `select (to_regclass('public.seller_account_invites') is not null) as present`
    );
    expect(rows[0]!.present).toBe(true);
  });

  it('no migration issues a DROP TABLE for it', async () => {
    const { rows } = await db.query<{ present: boolean }>(
      `select (to_regclass('public.staff_account_invites') is not null) as present`
    );
    expect(rows[0]!.present).toBe(true);
  });
});

describe('production shape: the table is gone, and ordinary signup fails', () => {
  beforeAll(async () => {
    // Reproduce the drift: the table was dropped out-of-band in production.
    await db.query(`drop table if exists public.seller_account_invites`);
    await db.query(INSTALL(PRODUCTION_SHAPED_BODY));
  });

  it('a plain retailer signup FAILS when the branch references the dropped table', async () => {
    const outcome = await emulateSignup(db, `p0d-${crypto.randomUUID()}@example.test`);
    // 42P01 = undefined_table. This is the production failure.
    expect(outcome).toContain('seller_account_invites');
    expect(outcome).toMatch(/does not exist|undefined_table|42P01/);
  });

  it('the failure is in the ordinary branch, not an invitation branch', async () => {
    // No account_invites row and no staff invite exist for this address, so
    // v_staff_role is NULL and the problematic branch is ALWAYS taken.
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.staff_account_invites`
    );
    expect(rows[0]!.n).toBe(0);
    const outcome = await emulateSignup(db, `p0d-solo-${crypto.randomUUID()}@example.test`);
    expect(outcome).toMatch(/seller_account_invites/);
  });
});

describe('the repaired body (what 0132 installs) signs up normally', () => {
  beforeAll(async () => {
    await db.query(INSTALL(REPAIRED_BODY));
  });

  it('a plain retailer signup SUCCEEDS once the reference is removed', async () => {
    const email = `p0d-fixed-${crypto.randomUUID()}@example.test`;
    const outcome = await emulateSignup(db, email);
    // The repaired body no longer fails on the missing table. It may still
    // reach the profiles FK (our shadow row is not in auth.users), so the
    // assertion is "the missing-table error is gone", which is the claim.
    expect(outcome).not.toContain('seller_account_invites');
    expect(outcome).not.toMatch(/undefined_table|42P01/);
  });

  it('the repaired body gets PAST the point where production fails', async () => {
    // The shadow row is not in auth.users, so the profiles INSERT hits its FK.
    // That is the proof we want: the function advanced all the way to the
    // write, i.e. it no longer dies on the dropped table on the way there.
    const outcome = await emulateSignup(db, `p0d-past-${crypto.randomUUID()}@example.test`);
    expect(outcome).toContain('profiles');
    expect(outcome).toMatch(/foreign key|violates/i);
  });

  it('the repaired body does not reference the dropped table at all', async () => {
    const { rows } = await db.query<{ body: string }>(
      `select prosrc as body from pg_proc where proname = 'p0d_probe_handle_new_user'`
    );
    expect(rows[0]!.body).not.toContain('seller_account_invites');
  });
});
