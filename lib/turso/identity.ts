import 'server-only';

import type { Client } from '@libsql/client';

import {
  MAHAMAYA_ROLES,
  type MahamayaRole,
  type ProfileRecord,
} from './core';

export interface VerifiedAuthUser {
  /** Supabase Auth user ID. This is the only identity accepted from the verifier. */
  id: string;
  email?: string | null;
  phone?: string | null;
}

/**
 * A verifier must call Supabase Auth (for example auth.getUser(token)); it must
 * not decode a JWT locally or accept identity fields from the request body.
 */
export type CoreAuthVerifier = (accessToken: string) => Promise<VerifiedAuthUser | null>;

export type CoreIdentityFailureCode =
  | 'missing_token'
  | 'invalid_token'
  | 'account_inactive'
  | 'retailer_not_approved';

export interface CoreIdentity {
  userId: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: MahamayaRole;
  permissions: string[];
  retailer: { status: 'ACTIVE'; shopName: string | null } | null;
}

export type CoreIdentityResult =
  | { ok: true; identity: CoreIdentity }
  | { ok: false; code: CoreIdentityFailureCode };

interface IdentitySnapshotRow {
  supabase_user_id: string;
  email: string | null;
  phone: string | null;
  full_name: string;
  role: string;
  is_active: number;
  retailer_status: string | null;
  shop_name: string | null;
  permission_code: string | null;
  effect: string | null;
}

interface IdentitySnapshot {
  profile: ProfileRecord;
  retailerStatus: string | null;
  shopName: string | null;
  permissions: string[];
}

/**
 * Read identity, approval state, and permissions in one SQL statement. This
 * avoids returning a role from one instant with permissions from another if an
 * administrator changes access while a request is being resolved.
 */
async function getIdentitySnapshot(
  client: Client,
  supabaseUserId: string,
): Promise<IdentitySnapshot | null> {
  const result = await client.execute({
    sql: `WITH identity AS (
            SELECT u.supabase_user_id, u.email, u.phone, u.full_name, u.role,
                   u.is_active, rp.status AS retailer_status, rp.shop_name
            FROM profiles u
            LEFT JOIN retailer_profiles rp
              ON rp.supabase_user_id = u.supabase_user_id
            WHERE u.supabase_user_id = ?
          ),
          permission_sources AS (
            SELECT rp.permission_code, 'GRANT' AS effect
            FROM identity i
            JOIN role_permissions rp ON rp.role_code = i.role
            WHERE i.is_active = 1

            UNION ALL

            SELECT uo.permission_code, uo.effect
            FROM identity i
            JOIN user_permission_overrides uo
              ON uo.supabase_user_id = i.supabase_user_id
            WHERE i.is_active = 1
          )
          SELECT i.supabase_user_id, i.email, i.phone, i.full_name, i.role,
                 i.is_active, i.retailer_status, i.shop_name,
                 p.permission_code, p.effect
          FROM identity i
          LEFT JOIN permission_sources p ON 1 = 1`,
    args: [supabaseUserId],
  });
  const rows = result.rows as unknown as IdentitySnapshotRow[];
  const first = rows[0];
  if (
    !first ||
    !(MAHAMAYA_ROLES as readonly string[]).includes(first.role)
  ) {
    return null;
  }

  const profile: ProfileRecord = {
    supabaseUserId: first.supabase_user_id,
    email: first.email,
    phone: first.phone,
    fullName: first.full_name,
    role: first.role as MahamayaRole,
    isActive: first.is_active === 1,
  };
  const revoked = new Set<string>();
  const granted = new Set<string>();
  for (const row of rows) {
    if (!row.permission_code) continue;
    if (row.effect === 'REVOKE') revoked.add(row.permission_code);
    if (row.effect === 'GRANT') granted.add(row.permission_code);
  }
  const permissions = [...new Set([...granted].filter((code) => !revoked.has(code)))].sort();
  return {
    profile,
    retailerStatus: first.retailer_status,
    shopName: first.shop_name,
    permissions,
  };
}

/**
 * Resolve a request's identity entirely from a verified Auth user ID and
 * Turso. No role, approval status, permissions, or retailer ID is accepted
 * from the caller. Business API handlers must use this result before querying
 * or mutating application data.
 */
export async function resolveCoreIdentity(
  client: Client,
  accessToken: string | null | undefined,
  verifyAuthUser: CoreAuthVerifier,
): Promise<CoreIdentityResult> {
  const token = accessToken?.trim();
  if (!token) return { ok: false, code: 'missing_token' };

  const verified = await verifyAuthUser(token);
  if (!verified || typeof verified.id !== 'string' || verified.id.trim() === '') {
    return { ok: false, code: 'invalid_token' };
  }

  const snapshot = await getIdentitySnapshot(client, verified.id);
  if (!snapshot || !snapshot.profile.isActive) {
    return { ok: false, code: 'account_inactive' };
  }
  const { profile } = snapshot;

  let retailer: CoreIdentity['retailer'] = null;
  if (profile.role === 'RETAILER') {
    // PENDING, REJECTED, SUSPENDED, and a missing row all fail closed. Only an
    // explicitly ACTIVE retailer can enter protected retailer APIs.
    if (snapshot.retailerStatus !== 'ACTIVE') {
      return { ok: false, code: 'retailer_not_approved' };
    }
    retailer = { status: 'ACTIVE', shopName: snapshot.shopName };
  }

  return {
    ok: true,
    identity: {
      userId: verified.id,
      email: profile.email ?? verified.email ?? null,
      phone: profile.phone ?? verified.phone ?? null,
      fullName: profile.fullName,
      role: profile.role,
      permissions: snapshot.permissions,
      retailer,
    },
  };
}

/** Check a permission on an already-resolved server identity. */
export function hasCorePermission(identity: CoreIdentity, permission: string): boolean {
  return identity.permissions.includes(permission);
}

/**
 * Owner check for retailer-scoped records. The target ID must be the verified
 * Supabase user ID; a request body can never substitute another retailer ID.
 */
export function isOwnActiveRetailer(identity: CoreIdentity, targetUserId: string): boolean {
  return (
    identity.role === 'RETAILER' &&
    identity.retailer?.status === 'ACTIVE' &&
    identity.userId === targetUserId
  );
}
