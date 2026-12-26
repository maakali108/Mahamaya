import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { updateProfileAccess } from '@/lib/turso/admin';
import {
  getEffectivePermissions,
  getProfile,
  listPendingRetailers,
  MAHAMAYA_ROLES,
  reviewRetailerRegistration,
} from '@/lib/turso/core';

const migration = await readFile(
  new URL('../turso/migrations/0001_core_identity.sql', import.meta.url),
  'utf8',
);
const rollbackMigration = await readFile(
  new URL('../turso/rollbacks/0001_core_identity.down.sql', import.meta.url),
  'utf8',
);

let client: Client;
let temporaryDirectory: string;

beforeEach(async () => {
  // libSQL's local interactive transactions use a separate connection for an
  // in-memory database. A temporary file exercises the same transaction path
  // as a file-backed Turso database without leaving test artifacts behind.
  temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'mahamaya-turso-'));
  client = createClient({
    url: `file:${path.join(temporaryDirectory, 'test.db')}`,
  });
  await client.execute('PRAGMA foreign_keys = ON');
  await client.executeMultiple(migration);
  // The migration runner records the applied file separately from the SQL.
  await client.execute({
    sql: 'INSERT INTO schema_migrations (version) VALUES (?)',
    args: ['0001_core_identity.sql'],
  });
});

afterEach(async () => {
  client.close();
  await rm(temporaryDirectory, { recursive: true, force: true });
});

async function addProfile(
  id: string,
  role: string,
  options: { active?: boolean; email?: string; phone?: string } = {},
) {
  await client.execute({
    sql: `INSERT INTO profiles
            (supabase_user_id, email, phone, full_name, role, is_active)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      options.email ?? `${id}@example.test`,
      options.phone ?? null,
      id,
      role,
      options.active === false ? 0 : 1,
    ],
  });
}

async function addRetailer(id: string, shopName = 'Test shop') {
  await client.execute({
    sql: `INSERT INTO retailer_profiles
            (supabase_user_id, shop_name, owner_name, state, district,
             city_village, pin_code, full_address)
          VALUES (?, ?, 'Owner', 'Bihar', 'Gaya', 'Gaya', '823001', 'Test address')`,
    args: [id, shopName],
  });
}

describe('core Turso identity schema', () => {
  it('creates exactly the six approved roles and no business users', async () => {
    const roles = await client.execute('SELECT code FROM app_roles ORDER BY code');
    expect(roles.rows.map((row) => row.code)).toEqual([...MAHAMAYA_ROLES].sort());
    expect((await client.execute('SELECT COUNT(*) AS count FROM profiles')).rows[0]?.count).toBe(0);
    expect((await client.execute('SELECT COUNT(*) AS count FROM retailer_profiles')).rows[0]?.count).toBe(0);
  });

  it('keeps the six-role reference catalog immutable', async () => {
    await expect(
      client.execute("UPDATE app_roles SET label = 'Changed' WHERE code = 'ADMIN'"),
    ).rejects.toThrow();
    await expect(
      client.execute("DELETE FROM app_roles WHERE code = 'ADMIN'"),
    ).rejects.toThrow();
    expect((await client.execute('SELECT COUNT(*) AS count FROM app_roles')).rows[0]?.count).toBe(6);
  });

  it('loads identity and effective permissions from Turso, with revoke precedence', async () => {
    await client.executeMultiple(`
      INSERT INTO permissions (code, description) VALUES
        ('catalog.read', 'Read catalog'),
        ('retailer.approve', 'Review retailers'),
        ('catalog.write', 'Write catalog');
      INSERT INTO role_permissions (role_code, permission_code) VALUES
        ('RETAILER', 'catalog.read'),
        ('RETAILER', 'catalog.write'),
        ('SUPER_ADMIN', 'retailer.approve');
    `);
    await addProfile('retailer-user', 'RETAILER');
    await client.execute({
      sql: `INSERT INTO user_permission_overrides
              (supabase_user_id, permission_code, effect, updated_by)
            VALUES ('retailer-user', 'catalog.write', 'REVOKE', 'retailer-user'),
                   ('retailer-user', 'retailer.approve', 'GRANT', 'retailer-user')`,
    });

    expect(await getProfile(client, 'retailer-user')).toMatchObject({
      supabaseUserId: 'retailer-user',
      role: 'RETAILER',
      isActive: true,
    });
    expect(await getEffectivePermissions(client, 'retailer-user')).toEqual([
      'catalog.read',
      'retailer.approve',
    ]);
    expect(await getEffectivePermissions(client, 'missing-user')).toEqual([]);

    await client.execute({
      sql: 'UPDATE profiles SET is_active = 0 WHERE supabase_user_id = ?',
      args: ['retailer-user'],
    });
    expect(await getEffectivePermissions(client, 'retailer-user')).toEqual([]);
  });

  it('allows only an active Super Admin to review a pending retailer', async () => {
    await addProfile('admin-user', 'ADMIN');
    await addProfile('super-user', 'SUPER_ADMIN');
    await addProfile('retailer-user', 'RETAILER');
    await addRetailer('retailer-user');

    await expect(
      reviewRetailerRegistration(client, {
        actorId: 'admin-user',
        supabaseUserId: 'retailer-user',
        decision: 'APPROVED',
      }),
    ).rejects.toThrow('FORBIDDEN');

    await expect(
      reviewRetailerRegistration(client, {
        actorId: 'super-user',
        supabaseUserId: 'retailer-user',
        decision: 'APPROVED',
        reason: 'Documents checked',
      }),
    ).resolves.toEqual({ status: 'ACTIVE' });

    const retailer = await client.execute({
      sql: 'SELECT status, reviewed_by, review_reason FROM retailer_profiles WHERE supabase_user_id = ?',
      args: ['retailer-user'],
    });
    expect(retailer.rows[0]).toMatchObject({
      status: 'ACTIVE',
      reviewed_by: 'super-user',
      review_reason: 'Documents checked',
    });
    expect((await client.execute('SELECT COUNT(*) AS count FROM retailer_approval_events')).rows[0]?.count).toBe(1);
    expect((await client.execute('SELECT COUNT(*) AS count FROM audit_logs')).rows[0]?.count).toBe(1);

    await expect(
      reviewRetailerRegistration(client, {
        actorId: 'super-user',
        supabaseUserId: 'retailer-user',
        decision: 'REJECTED',
      }),
    ).rejects.toThrow('INVALID_STATE');
  });

  it('reloads Super Admin state for every pending-list query', async () => {
    await addProfile('super-user', 'SUPER_ADMIN', { active: false });
    await addProfile('retailer-user', 'RETAILER');
    await addRetailer('retailer-user');

    await expect(
      listPendingRetailers(client, 'super-user'),
    ).rejects.toThrow('FORBIDDEN');

    await client.execute({
      sql: 'UPDATE profiles SET role = ?, is_active = 1 WHERE supabase_user_id = ?',
      args: ['ADMIN', 'super-user'],
    });
    await expect(
      listPendingRetailers(client, 'super-user'),
    ).rejects.toThrow('FORBIDDEN');

    await client.execute({
      sql: 'UPDATE profiles SET role = ? WHERE supabase_user_id = ?',
      args: ['SUPER_ADMIN', 'super-user'],
    });
    await expect(
      listPendingRetailers(client, 'super-user'),
    ).resolves.toMatchObject({
      items: [{ supabaseUserId: 'retailer-user' }],
      nextOffset: null,
    });
  });

  it('does not approve a deactivated retailer profile', async () => {
    await addProfile('super-user', 'SUPER_ADMIN');
    await addProfile('inactive-retailer', 'RETAILER', { active: false });
    await addRetailer('inactive-retailer');

    await expect(
      reviewRetailerRegistration(client, {
        actorId: 'super-user',
        supabaseUserId: 'inactive-retailer',
        decision: 'APPROVED',
      }),
    ).rejects.toThrow('INVALID_STATE');
    expect(
      (await client.execute({
        sql: 'SELECT status FROM retailer_profiles WHERE supabase_user_id = ?',
        args: ['inactive-retailer'],
      })).rows[0]?.status,
    ).toBe('PENDING');
  });

  it('does not change another retailer during a review', async () => {
    await addProfile('super-user', 'SUPER_ADMIN');
    await addProfile('first-retailer', 'RETAILER');
    await addProfile('second-retailer', 'RETAILER');
    await addRetailer('first-retailer', 'First');
    await addRetailer('second-retailer', 'Second');

    await reviewRetailerRegistration(client, {
      actorId: 'super-user',
      supabaseUserId: 'first-retailer',
      decision: 'REJECTED',
      reason: 'Incomplete',
    });

    const statuses = await client.execute(
      'SELECT supabase_user_id, status FROM retailer_profiles ORDER BY supabase_user_id',
    );
    expect(statuses.rows).toEqual([
      { supabase_user_id: 'first-retailer', status: 'REJECTED' },
      { supabase_user_id: 'second-retailer', status: 'PENDING' },
    ]);
  });

  it('changes role and active state immediately with an audit event', async () => {
    await addProfile('super-user', 'SUPER_ADMIN');
    await addProfile('target-user', 'RETAILER');
    await addRetailer('target-user');

    await expect(
      updateProfileAccess(client, {
        actorId: 'super-user',
        targetUserId: 'target-user',
        role: 'STAFF',
        isActive: false,
        reason: 'Role review completed',
      }),
    ).resolves.toEqual({
      supabaseUserId: 'target-user',
      role: 'STAFF',
      isActive: false,
    });
    expect(await getProfile(client, 'target-user')).toMatchObject({
      role: 'STAFF',
      isActive: false,
    });
    expect((await client.execute('SELECT action, reason FROM audit_logs')).rows[0]).toMatchObject({
      action: 'PROFILE_ACCESS_CHANGED',
      reason: 'Role review completed',
    });
  });

  it('protects the last active Super Admin and rejects non-Super Admin actors', async () => {
    await addProfile('super-user', 'SUPER_ADMIN');
    await addProfile('admin-user', 'ADMIN');
    await addProfile('target-user', 'RETAILER');

    await expect(
      updateProfileAccess(client, {
        actorId: 'admin-user',
        targetUserId: 'target-user',
        role: 'STAFF',
      }),
    ).rejects.toThrow('FORBIDDEN');
    await expect(
      updateProfileAccess(client, {
        actorId: 'super-user',
        targetUserId: 'super-user',
        isActive: false,
      }),
    ).rejects.toThrow('LAST_SUPER_ADMIN');

    await addProfile('second-super-user', 'SUPER_ADMIN');
    await expect(
      updateProfileAccess(client, {
        actorId: 'super-user',
        targetUserId: 'super-user',
        role: 'ADMIN',
      }),
    ).resolves.toMatchObject({ role: 'ADMIN' });
  });

  it('keeps audit records append-only', async () => {
    await addProfile('super-user', 'SUPER_ADMIN');
    await addProfile('retailer-user', 'RETAILER');
    await addRetailer('retailer-user');
    await reviewRetailerRegistration(client, {
      actorId: 'super-user',
      supabaseUserId: 'retailer-user',
      decision: 'APPROVED',
    });

    await expect(client.execute('UPDATE audit_logs SET action = ?', ['changed'])).rejects.toThrow();
    await expect(client.execute('DELETE FROM audit_logs')).rejects.toThrow();
  });

  it('rolls back only the empty initial schema', async () => {
    const tx = await client.transaction('write');
    await tx.executeMultiple(rollbackMigration);
    await tx.commit();
    const tables = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    );
    expect(tables.rows).toEqual([]);
  });

  it('refuses rollback when identity or other guarded state exists', async () => {
    await addProfile('retailer-user', 'RETAILER');
    const tx = await client.transaction('write');
    await expect(tx.executeMultiple(rollbackMigration)).rejects.toThrow();
    await tx.rollback();
    expect((await client.execute('SELECT COUNT(*) AS count FROM profiles')).rows[0]?.count).toBe(1);
    expect((await client.execute('SELECT COUNT(*) AS count FROM schema_migrations')).rows[0]?.count).toBe(1);
  });
});
