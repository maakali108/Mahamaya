import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  isOwnActiveRetailer,
  resolveCoreIdentity,
  type VerifiedAuthUser,
} from '@/lib/turso/identity';
import {
  createPendingRetailer,
  retailerRegistrationSchema,
} from '@/lib/turso/registration';

const migration = await readFile(
  new URL('../turso/migrations/0001_core_identity.sql', import.meta.url),
  'utf8',
);
const catalogMigration = await readFile(
  new URL('../turso/migrations/0002_catalog_taxonomy.sql', import.meta.url),
  'utf8',
);
const AREA = '20000000-0000-4000-8000-000000000001';

let client: Client;
let temporaryDirectory: string;

beforeEach(async () => {
  temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'mahamaya-identity-'));
  client = createClient({ url: `file:${path.join(temporaryDirectory, 'test.db')}` });
  await client.execute('PRAGMA foreign_keys = ON');
  await client.executeMultiple(migration);
  await client.executeMultiple(catalogMigration);
  await client.execute({
    sql: 'INSERT INTO areas (id, name) VALUES (?, ?)',
    args: [AREA, 'Gaya'],
  });
});

afterEach(async () => {
  client.close();
  await rm(temporaryDirectory, { recursive: true, force: true });
});

const registration = {
  fullName: 'Test Owner',
  shopName: 'Test Shop',
  areaId: AREA,
  phone: '+91 98765 43210',
  email: 'OWNER@EXAMPLE.TEST',
  password: 'not-a-database-password',
  state: 'Bihar',
  district: 'Gaya',
  cityVillage: 'Gaya',
  pinCode: '823001',
  fullAddress: '12 Test Road, Gaya, Bihar',
  gstNumber: '',
};

async function addProfile(id: string, role: string, active = 1) {
  await client.execute({
    sql: `INSERT INTO profiles
            (supabase_user_id, email, phone, full_name, role, is_active)
          VALUES (?, ?, NULL, ?, ?, ?)`,
    args: [id, `${id}@example.test`, id, role, active],
  });
}

async function addRetailer(id: string, status: string) {
  await client.execute({
    sql: `INSERT INTO retailer_profiles
            (supabase_user_id, shop_name, owner_name, state, district,
             city_village, pin_code, full_address, status)
          VALUES (?, 'Shop', 'Owner', 'Bihar', 'Gaya', 'Gaya', '823001', 'Address', ?)`,
    args: [id, status],
  });
}

describe('Turso identity boundary', () => {
  it('requires a token and a verified Auth user', async () => {
    const verifier = vi.fn(async (): Promise<VerifiedAuthUser | null> => null);
    expect(await resolveCoreIdentity(client, null, verifier)).toEqual({
      ok: false,
      code: 'missing_token',
    });
    expect(verifier).not.toHaveBeenCalled();
    expect(await resolveCoreIdentity(client, 'token', verifier)).toEqual({
      ok: false,
      code: 'invalid_token',
    });
    expect(verifier).toHaveBeenCalledWith('token');
  });

  it('uses the verified user ID and denies pending or inactive retailers', async () => {
    await addProfile('retailer-user', 'RETAILER');
    await addRetailer('retailer-user', 'PENDING');
    const verifier = vi.fn(async (): Promise<VerifiedAuthUser> => ({
      id: 'retailer-user',
      email: 'retailer@example.test',
    }));

    expect(await resolveCoreIdentity(client, 'token', verifier)).toEqual({
      ok: false,
      code: 'retailer_not_approved',
    });

    await client.execute({
      sql: 'UPDATE retailer_profiles SET status = ? WHERE supabase_user_id = ?',
      args: ['ACTIVE', 'retailer-user'],
    });
    const active = await resolveCoreIdentity(client, 'token', verifier);
    expect(active).toMatchObject({
      ok: true,
      identity: { userId: 'retailer-user', role: 'RETAILER' },
    });
    if (!active.ok) throw new Error('expected active identity');
    expect(isOwnActiveRetailer(active.identity, 'retailer-user')).toBe(true);
    expect(isOwnActiveRetailer(active.identity, 'another-retailer')).toBe(false);

    await client.execute({
      sql: 'UPDATE profiles SET is_active = 0 WHERE supabase_user_id = ?',
      args: ['retailer-user'],
    });
    expect(await resolveCoreIdentity(client, 'token', verifier)).toEqual({
      ok: false,
      code: 'account_inactive',
    });
  });

  it('loads role, approval, and revoke-precedence permissions from one snapshot', async () => {
    await addProfile('retailer-user', 'RETAILER');
    await addRetailer('retailer-user', 'ACTIVE');
    await client.executeMultiple(`
      INSERT INTO permissions (code, description) VALUES
        ('catalog.read', 'Read catalog'),
        ('catalog.write', 'Write catalog');
      INSERT INTO role_permissions (role_code, permission_code) VALUES
        ('RETAILER', 'catalog.read'),
        ('RETAILER', 'catalog.write');
      INSERT INTO user_permission_overrides
        (supabase_user_id, permission_code, effect, updated_by)
      VALUES ('retailer-user', 'catalog.write', 'REVOKE', 'retailer-user');
    `);
    const verifier = vi.fn(async (): Promise<VerifiedAuthUser> => ({
      id: 'retailer-user',
      email: 'retailer@example.test',
    }));

    await expect(resolveCoreIdentity(client, 'token', verifier)).resolves.toMatchObject({
      ok: true,
      identity: {
        role: 'RETAILER',
        permissions: ['catalog.read'],
        retailer: { status: 'ACTIVE' },
      },
    });
  });
});

describe('v1.3 retailer registration repository', () => {
  it('creates a pending retailer with all required fields and no password persistence', async () => {
    const result = await createPendingRetailer(client, 'auth-user-id', registration);
    expect(result).toEqual({ supabaseUserId: 'auth-user-id', status: 'PENDING' });

    const profile = await client.execute({
      sql: 'SELECT email, phone, role, is_active FROM profiles WHERE supabase_user_id = ?',
      args: ['auth-user-id'],
    });
    expect(profile.rows[0]).toMatchObject({
      email: 'owner@example.test',
      phone: '9876543210',
      role: 'RETAILER',
      is_active: 1,
    });

    const retailer = await client.execute({
      sql: `SELECT shop_name, owner_name, gst_number, state, district,
                   city_village, pin_code, full_address, status, area_id
            FROM retailer_profiles WHERE supabase_user_id = ?`,
      args: ['auth-user-id'],
    });
    expect(retailer.rows[0]).toMatchObject({
      shop_name: 'Test Shop',
      owner_name: 'Test Owner',
      gst_number: null,
      state: 'Bihar',
      district: 'Gaya',
      city_village: 'Gaya',
      pin_code: '823001',
      full_address: '12 Test Road, Gaya, Bihar',
      status: 'PENDING',
      area_id: AREA,
    });
    const audit = await client.execute('SELECT metadata_json FROM audit_logs');
    expect(audit.rows[0]?.metadata_json).toBe('{}');
  });

  it('rejects client-supplied privilege fields and invalid address data', async () => {
    expect(() =>
      retailerRegistrationSchema.parse({ ...registration, role: 'SUPER_ADMIN' }),
    ).toThrow();
    expect(() =>
      retailerRegistrationSchema.parse({ ...registration, status: 'ACTIVE' }),
    ).toThrow();
    expect(() =>
      retailerRegistrationSchema.parse({ ...registration, pinCode: '12' }),
    ).toThrow();

    await expect(
      createPendingRetailer(client, 'auth-user-id', {
        ...registration,
        role: 'SUPER_ADMIN',
      }),
    ).rejects.toThrow();
    expect((await client.execute('SELECT COUNT(*) AS count FROM profiles')).rows[0]?.count).toBe(0);
  });

  it('rolls back the profile and retailer when registration conflicts', async () => {
    await createPendingRetailer(client, 'first-auth-user', registration);
    await expect(
      createPendingRetailer(client, 'second-auth-user', {
        ...registration,
        email: 'different@example.test',
      }),
    ).rejects.toThrow();
    expect((await client.execute('SELECT COUNT(*) AS count FROM profiles')).rows[0]?.count).toBe(1);
    expect((await client.execute('SELECT COUNT(*) AS count FROM retailer_profiles')).rows[0]?.count).toBe(1);
  });
});
