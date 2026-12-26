import 'server-only';

import type { Client } from '@libsql/client';

import { getEffectivePermissions, getProfile, type MahamayaRole } from './core';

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

interface RetailerAccessRow {
  status: string;
  shop_name: string | null;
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

  const profile = await getProfile(client, verified.id);
  if (!profile || !profile.isActive) return { ok: false, code: 'account_inactive' };

  let retailer: CoreIdentity['retailer'] = null;
  if (profile.role === 'RETAILER') {
    const result = await client.execute({
      sql: `SELECT status, shop_name
            FROM retailer_profiles
            WHERE supabase_user_id = ?`,
      args: [verified.id],
    });
    const row = result.rows[0] as unknown as RetailerAccessRow | undefined;
    // PENDING, REJECTED, SUSPENDED, and a missing row all fail closed. Only an
    // explicitly ACTIVE retailer can enter protected retailer APIs.
    if (!row || row.status !== 'ACTIVE') {
      return { ok: false, code: 'retailer_not_approved' };
    }
    retailer = { status: 'ACTIVE', shopName: row.shop_name ?? null };
  }

  const permissions = await getEffectivePermissions(client, verified.id);
  return {
    ok: true,
    identity: {
      userId: verified.id,
      email: profile.email ?? verified.email ?? null,
      phone: profile.phone ?? verified.phone ?? null,
      fullName: profile.fullName,
      role: profile.role,
      permissions,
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
