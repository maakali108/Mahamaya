/** Isolated PostgreSQL trigger/RPC tests, NOT hosted Supabase Auth or production. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createMigratedDb, createUser, type Db } from './helpers/pg-harness';

let db: Db;
let owner: string;
const insertUser = (email: string, name: string, phone: string, confirmed: boolean) => db.query<{ id: string }>(
  `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
   values ($1, $2, $3::jsonb, case when $4 then now() else null end) returning id`,
  [randomUUID(), email, JSON.stringify({ full_name: name, phone }), confirmed]
);
const reserve = (email: string, role: string) => as(db, owner, (tx) => tx.query(
  `select public.create_account_invite($1, $2::public.user_role, 1, null)`, [email, role]
));

beforeAll(async () => {
  // 0132's legacy confirmation path resembles the previously observed live
  // trigger, but this is a repository migration chain, not a production clone.
  db = await createMigratedDb({ lastMigration: '0132_reconcile_live_single_seller_state.sql' });
  owner = await createUser(db, 'super_admin', 'Isolated owner');
}, 180_000);
afterAll(async () => { await db?.close(); });

describe('owner-controlled account trigger on isolated PostgreSQL', () => {
  it.each([
    ['business_admin', 'ba@example.test', 'Business operator', '9876543210'],
    ['chartered_accountant', 'ca@example.test', 'Accountant', '8765432109'],
  ])('assigns %s and persists the actual provided phone', async (role, email, name, phone) => {
    await reserve(email, role);
    const created = await insertUser(email, name, phone, true);
    const id = created.rows[0]!.id;
    const result = await db.query<{ role: string; full_name: string; phone: string; is_active: boolean }>(
      'select role, full_name, phone, is_active from profiles where id = $1', [id]
    );
    expect(result.rows[0]).toEqual({ role, full_name: name, phone, is_active: true });
    const invite = await db.query<{ consumed: boolean }>(
      'select consumed_at is not null as consumed from account_invites where email = $1', [email]
    );
    expect(invite.rows[0]?.consumed).toBe(true);
  });
  it('a duplicate role can be reported by the trigger as a phone conflict', async () => {
    const email = 'duplicate-role@example.test';
    await reserve(email, 'business_admin');
    await expect(insertUser(email, 'Duplicate', '9988776655', true)).rejects.toThrow(/phone_already_registered/);
    const result = await db.query<{ consumed: boolean }>(
      'select consumed_at is not null as consumed from account_invites where email = $1', [email]
    );
    expect(result.rows[0]?.consumed).toBe(false);
  });
  it('rejects an unconfirmed Auth insert without consuming its authorization', async () => {
    const email = 'unconfirmed@example.test';
    // This test uses the four-argument legacy path from the application and
    // does not assume what hosted GoTrue writes at INSERT time.
    await reserve(email, 'business_admin');
    await expect(insertUser(email, 'Unconfirmed', '7654321098', false)).rejects.toThrow(/account_invite_email_unverified/);
    const row = await db.query<{ consumed: boolean }>(
      'select consumed_at is not null as consumed from account_invites where email = $1', [email]
    );
    expect(row.rows[0]?.consumed).toBe(false);
  });
});

describe('proposed sole-Super-Admin index, isolated only', () => {
  it('blocks a second Super Admin regardless of the role-write path', async () => {
    await db.exec(`create unique index uq_profiles_one_super_admin_proposal on public.profiles (role) where role = 'super_admin'`);
    const candidate = await createUser(db, 'retailer', 'Isolated candidate');
    await expect(db.query(`update profiles set role = 'super_admin' where id = $1`, [candidate])).rejects.toThrow(/unique|duplicate/i);
    const result = await db.query<{ n: number }>(`select count(*)::int as n from profiles where role = 'super_admin'`);
    expect(result.rows[0]?.n).toBe(1);
    await db.exec('drop index uq_profiles_one_super_admin_proposal');
    const stillOwner = await db.query<{ role: string }>('select role from profiles where id = $1', [owner]);
    expect(stillOwner.rows[0]?.role).toBe('super_admin');
  });
  it('fails without deleting or altering existing duplicate profiles', async () => {
    const isolated = await createMigratedDb({ lastMigration: '0132_reconcile_live_single_seller_state.sql' });
    try {
      await createUser(isolated, 'super_admin', 'Owner A');
      await createUser(isolated, 'super_admin', 'Owner B');
      await expect(isolated.exec(`create unique index uq_profiles_one_super_admin_proposal on public.profiles (role) where role = 'super_admin'`)).rejects.toThrow(/unique|duplicate/i);
      const result = await isolated.query<{ n: number }>(`select count(*)::int as n from profiles where role = 'super_admin'`);
      expect(result.rows[0]?.n).toBe(2);
    } finally {
      await isolated.close();
    }
  }, 180_000);
});
