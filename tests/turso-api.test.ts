import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  client: null as unknown,
  verify: vi.fn(),
}));

vi.mock('@/lib/turso/core-client', () => ({
  getCoreTursoClient: () => h.client,
}));

vi.mock('@/lib/turso/supabase-auth', () => ({
  createSupabaseCoreAuthVerifier: () => h.verify,
}));

import { GET as sessionGET } from '@/app/api/turso/v1/session/route';
import { GET as pendingGET } from '@/app/api/turso/v1/retailers/pending/route';
import { POST as reviewPOST } from '@/app/api/turso/v1/retailers/[id]/review/route';
import { PATCH as accessPATCH } from '@/app/api/turso/v1/admin/profiles/[id]/access/route';

const migration = await readFile(
  new URL('../turso/migrations/0001_core_identity.sql', import.meta.url),
  'utf8',
);

const SUPER = '10000000-0000-4000-8000-000000000001';
const ADMIN = '10000000-0000-4000-8000-000000000002';
const RETAILER = '10000000-0000-4000-8000-000000000003';
const OTHER_RETAILER = '10000000-0000-4000-8000-000000000004';

let client: Client;
let temporaryDirectory: string;

interface TestEnvelope {
  data?: {
    user?: { id: string; role: string; isActive: boolean };
    retailer?: { id?: string; status: string; shopName?: string | null } | null;
    profile?: { id: string; role: string; isActive: boolean };
    permissions?: string[];
  };
  error?: { code: string; message: string };
  requestId: string;
}

interface PendingEnvelope {
  data?: Array<{
    supabaseUserId: string;
    shopName: string;
    ownerName: string;
    email: string | null;
    phone: string | null;
    fullAddress: string;
  }>;
  page?: { nextCursor: string | null; hasMore: boolean; limit: number };
  error?: { code: string; message: string };
  requestId: string;
}

beforeEach(async () => {
  temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'mahamaya-api-'));
  client = createClient({ url: `file:${path.join(temporaryDirectory, 'test.db')}` });
  await client.execute('PRAGMA foreign_keys = ON');
  await client.executeMultiple(migration);
  h.client = client;
  h.verify.mockReset();
  h.verify.mockImplementation(async (token: string) => {
    if (token === 'super-token') return { id: SUPER, email: 'super@example.test' };
    if (token === 'admin-token') return { id: ADMIN, email: 'admin@example.test' };
    if (token === 'retailer-token') return { id: RETAILER, email: 'retailer@example.test' };
    if (token === 'other-token') return { id: OTHER_RETAILER, email: 'other@example.test' };
    return null;
  });
});

afterEach(async () => {
  client.close();
  await rm(temporaryDirectory, { recursive: true, force: true });
});

async function addProfile(id: string, role: string, active = 1) {
  await client.execute({
    sql: `INSERT INTO profiles
            (supabase_user_id, email, phone, full_name, role, is_active)
          VALUES (?, ?, NULL, ?, ?, ?)`,
    args: [id, `${id}@example.test`, id, role, active],
  });
}

async function addRetailer(id: string, status = 'PENDING') {
  await client.execute({
    sql: `INSERT INTO retailer_profiles
            (supabase_user_id, shop_name, owner_name, state, district,
             city_village, pin_code, full_address, status)
          VALUES (?, 'Test Shop', 'Test Owner', 'Bihar', 'Gaya', 'Gaya', '823001', 'Test address', ?)`,
    args: [id, status],
  });
}

function request(
  method: 'GET' | 'POST' | 'PATCH',
  token?: string,
  body?: unknown,
): Request {
  return new Request('https://api.test/api/turso/v1/test', {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function call<T = TestEnvelope>(
  handler: (request: Request) => Promise<Response>,
  req: Request,
) {
  const response = await handler(req);
  return { status: response.status, body: (await response.json()) as T };
}

function pendingRequest(token: string, query = ''): Request {
  return new Request(
    `https://api.test/api/turso/v1/retailers/pending${query}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
}

function reviewRequest(token: string, id: string, body: unknown) {
  return reviewPOST(request('POST', token, body), {
    params: Promise.resolve({ id }),
  });
}

function accessRequest(token: string, id: string, body: unknown) {
  return accessPATCH(request('PATCH', token, body), {
    params: Promise.resolve({ id }),
  });
}

describe('Turso API session and retailer review', () => {
  it('requires a bearer token and rejects an unverified token', async () => {
    const missing = await call(sessionGET, request('GET'));
    expect(missing.status).toBe(401);
    expect(missing.body.error?.code).toBe('missing_token');
    expect(h.verify).not.toHaveBeenCalled();

    const invalid = await call(sessionGET, request('GET', 'not-a-valid-token'));
    expect(invalid.status).toBe(401);
    expect(invalid.body.error?.code).toBe('invalid_token');
  });

  it('returns only server-resolved Turso identity and permissions', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    const result = await call(sessionGET, request('GET', 'super-token'));
    expect(result.status).toBe(200);
    expect(result.body.data?.user).toMatchObject({
      id: SUPER,
      role: 'SUPER_ADMIN',
      isActive: true,
    });
    expect(result.body.data?.permissions).toEqual([]);
  });

  it('denies pending retailers and allows only an ACTIVE retailer', async () => {
    await addProfile(RETAILER, 'RETAILER');
    await addRetailer(RETAILER, 'PENDING');
    const pending = await call(sessionGET, request('GET', 'retailer-token'));
    expect(pending.status).toBe(403);
    expect(pending.body.error?.code).toBe('retailer_pending_approval');

    await client.execute({
      sql: 'UPDATE retailer_profiles SET status = ? WHERE supabase_user_id = ?',
      args: ['ACTIVE', RETAILER],
    });
    const active = await call(sessionGET, request('GET', 'retailer-token'));
    expect(active.status).toBe(200);
    expect(active.body.data?.retailer?.status).toBe('ACTIVE');
  });

  it('reloads role and approval state on every request', async () => {
    await addProfile(RETAILER, 'RETAILER');
    await addRetailer(RETAILER, 'ACTIVE');
    expect((await call(sessionGET, request('GET', 'retailer-token'))).status).toBe(200);

    await client.execute({
      sql: 'UPDATE profiles SET role = ? WHERE supabase_user_id = ?',
      args: ['ADMIN', RETAILER],
    });
    const changed = await call(sessionGET, request('GET', 'retailer-token'));
    expect(changed.status).toBe(200);
    expect(changed.body.data?.user?.role).toBe('ADMIN');

    await client.execute({
      sql: 'UPDATE profiles SET is_active = 0 WHERE supabase_user_id = ?',
      args: [RETAILER],
    });
    expect((await call(sessionGET, request('GET', 'retailer-token'))).status).toBe(403);
  });

  it('allows only Super Admin to review and isolates other retailers', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    await addProfile(ADMIN, 'ADMIN');
    await addProfile(RETAILER, 'RETAILER');
    await addProfile(OTHER_RETAILER, 'RETAILER');
    await addRetailer(RETAILER);
    await addRetailer(OTHER_RETAILER);

    const denied = await reviewRequest('admin-token', RETAILER, { decision: 'APPROVED' });
    expect(denied.status).toBe(403);

    const approved = await reviewRequest('super-token', RETAILER, { decision: 'APPROVED' });
    expect(approved.status).toBe(200);
    const statuses = await client.execute(
      'SELECT supabase_user_id, status FROM retailer_profiles ORDER BY supabase_user_id',
    );
    expect(statuses.rows).toEqual([
      { supabase_user_id: RETAILER, status: 'ACTIVE' },
      { supabase_user_id: OTHER_RETAILER, status: 'PENDING' },
    ]);
  });

  it('lists only pending active retailers and denies non-Super Admin actors', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    await addProfile(ADMIN, 'ADMIN');
    await addProfile(RETAILER, 'RETAILER');
    await addProfile(OTHER_RETAILER, 'RETAILER');
    await addRetailer(RETAILER, 'PENDING');
    await addRetailer(OTHER_RETAILER, 'ACTIVE');

    const denied = await call(pendingGET, pendingRequest('admin-token'));
    expect(denied.status).toBe(403);
    expect(denied.body.error?.code).toBe('forbidden');

    const result = await call<PendingEnvelope>(pendingGET, pendingRequest('super-token'));
    expect(result.status).toBe(200);
    expect(result.body.data).toHaveLength(1);
    expect(result.body.data?.[0]).toMatchObject({
      supabaseUserId: RETAILER,
      shopName: 'Test Shop',
      ownerName: 'Test Owner',
      fullAddress: 'Test address',
    });
    expect(result.body.data?.[0]).not.toHaveProperty('password');
    expect(result.body.page).toMatchObject({ nextCursor: null, hasMore: false, limit: 50 });
  });

  it('bounds pending-list pagination and rejects invalid page sizes', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    for (const id of [RETAILER, OTHER_RETAILER, ADMIN]) {
      await addProfile(id, 'RETAILER');
      await addRetailer(id, 'PENDING');
    }

    const first = await call<PendingEnvelope>(pendingGET, pendingRequest('super-token', '?limit=2'));
    expect(first.status).toBe(200);
    expect(first.body.data).toHaveLength(2);
    expect(first.body.page).toMatchObject({ nextCursor: '2', hasMore: true, limit: 2 });

    const second = await call<PendingEnvelope>(
      pendingGET,
      pendingRequest('super-token', '?limit=2&offset=2'),
    );
    expect(second.status).toBe(200);
    expect(second.body.data).toHaveLength(1);
    expect(second.body.page).toMatchObject({ nextCursor: null, hasMore: false, limit: 2 });

    const invalid = await call<PendingEnvelope>(
      pendingGET,
      pendingRequest('super-token', '?limit=101'),
    );
    expect(invalid.status).toBe(400);
    expect(invalid.body.error?.code).toBe('validation_failed');
  });

  it('allows Super Admin profile access changes and reloads them on the next request', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    await addProfile(ADMIN, 'ADMIN');
    await addProfile(RETAILER, 'RETAILER');
    await addRetailer(RETAILER, 'ACTIVE');

    const denied = await accessRequest('admin-token', RETAILER, { role: 'STAFF' });
    expect(denied.status).toBe(403);

    const changed = await accessRequest('super-token', RETAILER, {
      role: 'STAFF',
      reason: 'Role review',
    });
    expect(changed.status).toBe(200);
    expect((await changed.json()) as TestEnvelope).toMatchObject({
      data: { profile: { id: RETAILER, role: 'STAFF', isActive: true } },
    });
    const session = await call(sessionGET, request('GET', 'retailer-token'));
    expect(session.body.data?.user?.role).toBe('STAFF');

    const deactivated = await accessRequest('super-token', RETAILER, { isActive: false });
    expect(deactivated.status).toBe(200);
    expect((await call(sessionGET, request('GET', 'retailer-token'))).status).toBe(403);
  });

  it('rejects invalid access payloads and protects the last Super Admin', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    await addProfile(RETAILER, 'RETAILER');

    const invalid = await accessRequest('super-token', RETAILER, {
      role: 'SUPER_ADMIN',
      isActive: true,
      unexpected: true,
    });
    expect(invalid.status).toBe(400);

    const lastAdmin = await accessRequest('super-token', SUPER, { isActive: false });
    expect(lastAdmin.status).toBe(409);
    expect((await call(sessionGET, request('GET', 'super-token'))).status).toBe(200);
  });

  it('records the approval event and audit event in the same transaction', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    await addProfile(RETAILER, 'RETAILER');
    await addRetailer(RETAILER);

    const response = await reviewRequest('super-token', RETAILER, {
      decision: 'APPROVED',
      reason: 'Documents checked',
    });
    expect(response.status).toBe(200);
    expect((await response.json()) as TestEnvelope).toMatchObject({
      data: { retailer: { id: RETAILER, status: 'ACTIVE' } },
    });
    expect((await client.execute('SELECT COUNT(*) AS count FROM audit_logs')).rows[0]?.count).toBe(1);
    expect((await client.execute('SELECT COUNT(*) AS count FROM retailer_approval_events')).rows[0]?.count).toBe(1);
  });

  it('rejects invalid review payloads without changing registration state', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    await addProfile(RETAILER, 'RETAILER');
    await addRetailer(RETAILER);

    const response = await reviewRequest('super-token', RETAILER, {
      decision: 'APPROVED',
      role: 'SUPER_ADMIN',
    });
    expect(response.status).toBe(400);
    expect(
      (await client.execute({
        sql: 'SELECT status FROM retailer_profiles WHERE supabase_user_id = ?',
        args: [RETAILER],
      })).rows[0]?.status,
    ).toBe('PENDING');
  });

  it('denies protected access after rejection', async () => {
    await addProfile(SUPER, 'SUPER_ADMIN');
    await addProfile(RETAILER, 'RETAILER');
    await addRetailer(RETAILER);

    const response = await reviewRequest('super-token', RETAILER, {
      decision: 'REJECTED',
      reason: 'Incomplete address',
    });
    expect(response.status).toBe(200);
    expect((await call(sessionGET, request('GET', 'retailer-token'))).status).toBe(403);
  });
});
