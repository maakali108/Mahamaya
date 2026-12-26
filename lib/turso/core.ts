import 'server-only';

import type { Client } from '@libsql/client';

export const MAHAMAYA_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'STAFF',
  'SALESMAN',
  'CA',
  'RETAILER',
] as const;

export type MahamayaRole = (typeof MAHAMAYA_ROLES)[number];
export type RetailerStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';
export type RetailerDecision = 'APPROVED' | 'REJECTED';

export interface ProfileRecord {
  supabaseUserId: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: MahamayaRole;
  isActive: boolean;
}

interface ProfileRow {
  supabase_user_id: string;
  email: string | null;
  phone: string | null;
  full_name: string;
  role: string;
  is_active: number;
}

interface RetailerRow {
  supabase_user_id: string;
  status: string;
  role: string;
  is_active: number;
}

function isMahamayaRole(value: string): value is MahamayaRole {
  return (MAHAMAYA_ROLES as readonly string[]).includes(value);
}

function toProfile(row: ProfileRow): ProfileRecord | null {
  if (!isMahamayaRole(row.role)) return null;
  return {
    supabaseUserId: row.supabase_user_id,
    email: row.email,
    phone: row.phone,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active === 1,
  };
}

/** Load only the caller's Turso profile; never accept a role from the request. */
export async function getProfile(
  client: Client,
  supabaseUserId: string,
): Promise<ProfileRecord | null> {
  const result = await client.execute({
    sql: `SELECT supabase_user_id, email, phone, full_name, role, is_active
          FROM profiles
          WHERE supabase_user_id = ?`,
    args: [supabaseUserId],
  });
  const row = result.rows[0] as ProfileRow | undefined;
  return row ? toProfile(row) : null;
}

/**
 * Resolve effective permissions from the Turso role and explicit overrides.
 * Revokes win over grants and role defaults. An unknown/missing profile returns
 * an empty set, which is the deny-by-default behavior required by the API layer.
 */
export async function getEffectivePermissions(
  client: Client,
  supabaseUserId: string,
): Promise<string[]> {
  // Both role defaults and overrides are restricted by the active profile in
  // the same query. This prevents a stale override from granting access after
  // deactivation and makes a missing/unknown profile deny by default.
  const result = await client.execute({
    sql: `SELECT permission_code, effect
          FROM (
            SELECT rp.permission_code, 'GRANT' AS effect
            FROM profiles u
            JOIN app_roles ar ON ar.code = u.role
            JOIN role_permissions rp ON rp.role_code = u.role
            WHERE u.supabase_user_id = ? AND u.is_active = 1

            UNION ALL

            SELECT uo.permission_code, uo.effect
            FROM user_permission_overrides uo
            JOIN profiles u ON u.supabase_user_id = uo.supabase_user_id
            JOIN app_roles ar ON ar.code = u.role
            WHERE uo.supabase_user_id = ? AND u.is_active = 1
          ) AS permission_sources`,
    args: [supabaseUserId, supabaseUserId],
  });

  const revoked = new Set<string>();
  const granted = new Set<string>();
  for (const row of result.rows as unknown as Array<{
    permission_code: string;
    effect: string;
  }>) {
    if (row.effect === 'REVOKE') revoked.add(row.permission_code);
    if (row.effect === 'GRANT') granted.add(row.permission_code);
  }

  return [...new Set([...granted].filter((code) => !revoked.has(code)))].sort();
}

export async function hasPermission(
  client: Client,
  supabaseUserId: string,
  permission: string,
): Promise<boolean> {
  return (await getEffectivePermissions(client, supabaseUserId)).includes(permission);
}

export interface ReviewRetailerInput {
  actorId: string;
  supabaseUserId: string;
  decision: RetailerDecision;
  reason?: string;
}

export interface PendingRetailerListItem {
  supabaseUserId: string;
  shopName: string;
  ownerName: string;
  email: string | null;
  phone: string | null;
  gstNumber: string | null;
  state: string;
  district: string;
  cityVillage: string;
  pinCode: string;
  fullAddress: string;
  createdAt: string;
}

export interface PendingRetailerPage {
  items: PendingRetailerListItem[];
  nextOffset: number | null;
}

interface PendingRetailerRow {
  supabase_user_id: string;
  shop_name: string;
  owner_name: string;
  email: string | null;
  phone: string | null;
  gst_number: string | null;
  state: string;
  district: string;
  city_village: string;
  pin_code: string;
  full_address: string;
  created_at: string;
}

/**
 * List pending registrations for an active Super Admin. The actor check is
 * repeated in the list query, and the query never selects credentials or
 * client-supplied approval state. Fetching one extra row provides a bounded
 * offset cursor without an unbounded count query.
 */
export async function listPendingRetailers(
  client: Client,
  actorId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<PendingRetailerPage> {
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('INVALID_PAGINATION');
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > 1_000_000) {
    throw new Error('INVALID_PAGINATION');
  }

  const actorResult = await client.execute({
    sql: `SELECT role, is_active FROM profiles WHERE supabase_user_id = ?`,
    args: [actorId],
  });
  const actor = actorResult.rows[0] as { role?: string; is_active?: number } | undefined;
  if (!actor || actor.role !== 'SUPER_ADMIN' || actor.is_active !== 1) {
    throw new Error('FORBIDDEN');
  }

  const result = await client.execute({
    sql: `SELECT rp.supabase_user_id, rp.shop_name, rp.owner_name,
                 u.email, u.phone, rp.gst_number, rp.state, rp.district,
                 rp.city_village, rp.pin_code, rp.full_address, rp.created_at
          FROM retailer_profiles rp
          JOIN profiles u ON u.supabase_user_id = rp.supabase_user_id
          WHERE rp.status = 'PENDING'
            AND u.role = 'RETAILER'
            AND u.is_active = 1
            AND EXISTS (
              SELECT 1 FROM profiles actor
              WHERE actor.supabase_user_id = ?
                AND actor.role = 'SUPER_ADMIN'
                AND actor.is_active = 1
            )
          ORDER BY rp.created_at, rp.supabase_user_id
          LIMIT ? OFFSET ?`,
    args: [actorId, limit + 1, offset],
  });
  const rows = result.rows as unknown as PendingRetailerRow[];
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map((row) => ({
    supabaseUserId: row.supabase_user_id,
    shopName: row.shop_name,
    ownerName: row.owner_name,
    email: row.email,
    phone: row.phone,
    gstNumber: row.gst_number,
    state: row.state,
    district: row.district,
    cityVillage: row.city_village,
    pinCode: row.pin_code,
    fullAddress: row.full_address,
    createdAt: row.created_at,
  }));
  return { items, nextOffset: hasMore ? offset + limit : null };
}

/**
 * Review a pending retailer in one transaction. The actor's role and active
 * state are checked in Turso, not inferred from a client-supplied role.
 */
export async function reviewRetailerRegistration(
  client: Client,
  input: ReviewRetailerInput,
): Promise<{ status: 'ACTIVE' | 'REJECTED' }> {
  if (input.decision !== 'APPROVED' && input.decision !== 'REJECTED') {
    throw new Error('INVALID_DECISION');
  }

  const tx = await client.transaction('write');
  try {
    const actorResult = await tx.execute({
      sql: `SELECT role, is_active FROM profiles WHERE supabase_user_id = ?`,
      args: [input.actorId],
    });
    const actor = actorResult.rows[0] as { role?: string; is_active?: number } | undefined;
    if (!actor || actor.role !== 'SUPER_ADMIN' || actor.is_active !== 1) {
      throw new Error('FORBIDDEN');
    }

    const retailerResult = await tx.execute({
      sql: `SELECT rp.supabase_user_id, rp.status, u.role, u.is_active
            FROM retailer_profiles rp
            JOIN profiles u ON u.supabase_user_id = rp.supabase_user_id
            WHERE rp.supabase_user_id = ?`,
      args: [input.supabaseUserId],
    });
    const retailer = retailerResult.rows[0] as RetailerRow | undefined;
    if (!retailer) throw new Error('NOT_FOUND');
    if (
      retailer.status !== 'PENDING' ||
      retailer.role !== 'RETAILER' ||
      retailer.is_active !== 1
    ) {
      throw new Error('INVALID_STATE');
    }

    const nextStatus = input.decision === 'APPROVED' ? 'ACTIVE' : 'REJECTED';
    const reason = input.reason?.trim() || null;
    const now = new Date().toISOString();

    const updateResult = await tx.execute({
      sql: `UPDATE retailer_profiles
            SET status = ?, reviewed_by = ?, review_reason = ?,
                approved_at = CASE WHEN ? = 'ACTIVE' THEN ? ELSE approved_at END,
                rejected_at = CASE WHEN ? = 'REJECTED' THEN ? ELSE rejected_at END,
                updated_at = ?
            WHERE supabase_user_id = ? AND status = 'PENDING'`,
      args: [
        nextStatus,
        input.actorId,
        reason,
        nextStatus,
        now,
        nextStatus,
        now,
        now,
        input.supabaseUserId,
      ],
    });
    if (updateResult.rowsAffected !== 1) throw new Error('INVALID_STATE');

    await tx.execute({
      sql: `INSERT INTO retailer_approval_events
              (supabase_user_id, actor_id, decision, from_status, to_status, reason)
            VALUES (?, ?, ?, 'PENDING', ?, ?)`,
      args: [input.supabaseUserId, input.actorId, input.decision, nextStatus, reason],
    });

    await tx.execute({
      sql: `INSERT INTO audit_logs
              (actor_id, action, entity_type, entity_id, reason, metadata_json)
            VALUES (?, 'RETAILER_REVIEWED', 'retailer', ?, ?, ?)`,
      args: [
        input.actorId,
        input.supabaseUserId,
        reason,
        JSON.stringify({ decision: input.decision, from: 'PENDING', to: nextStatus }),
      ],
    });

    await tx.commit();
    return { status: nextStatus };
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally {
    tx.close();
  }
}
