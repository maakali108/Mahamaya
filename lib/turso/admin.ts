import 'server-only';

import type { Client } from '@libsql/client';

import { MAHAMAYA_ROLES, type MahamayaRole } from './core';

export interface UpdateProfileAccessInput {
  actorId: string;
  targetUserId: string;
  role?: MahamayaRole;
  isActive?: boolean;
  reason?: string;
}

export interface ProfileAccessRecord {
  supabaseUserId: string;
  role: MahamayaRole;
  isActive: boolean;
}

interface ProfileAccessRow {
  supabase_user_id: string;
  role: string;
  is_active: number;
}

function isMahamayaRole(value: string): value is MahamayaRole {
  return (MAHAMAYA_ROLES as readonly string[]).includes(value);
}

/**
 * Change account role/active state without trusting any client-supplied actor
 * or permission fields. The target's retailer approval row is deliberately
 * untouched: role and active state are checked on every protected request, so
 * changing either takes effect immediately and cannot bypass approval.
 *
 * The last active Super Admin is protected from demotion/deactivation. A
 * second active Super Admin must exist before the final one can be changed.
 */
export async function updateProfileAccess(
  client: Client,
  input: UpdateProfileAccessInput,
): Promise<ProfileAccessRecord> {
  if (input.role !== undefined && !isMahamayaRole(input.role)) {
    throw new Error('INVALID_ROLE');
  }
  if (input.role === undefined && input.isActive === undefined) {
    throw new Error('INVALID_STATE');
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

    const targetResult = await tx.execute({
      sql: `SELECT supabase_user_id, role, is_active
            FROM profiles WHERE supabase_user_id = ?`,
      args: [input.targetUserId],
    });
    const target = targetResult.rows[0] as ProfileAccessRow | undefined;
    if (!target) throw new Error('NOT_FOUND');
    if (!isMahamayaRole(target.role)) throw new Error('INVALID_STATE');

    const nextRole = input.role ?? target.role;
    const nextActive = input.isActive ?? target.is_active === 1;
    if (nextRole === target.role && nextActive === (target.is_active === 1)) {
      throw new Error('NO_CHANGE');
    }

    const removesActiveSuperAdmin =
      target.role === 'SUPER_ADMIN' &&
      target.is_active === 1 &&
      (nextRole !== 'SUPER_ADMIN' || !nextActive);
    if (removesActiveSuperAdmin) {
      const replacementResult = await tx.execute({
        sql: `SELECT supabase_user_id FROM profiles
              WHERE role = 'SUPER_ADMIN' AND is_active = 1
                AND supabase_user_id <> ?
              LIMIT 1`,
        args: [input.targetUserId],
      });
      if (replacementResult.rows.length === 0) {
        throw new Error('LAST_SUPER_ADMIN');
      }
    }

    const now = new Date().toISOString();
    await tx.execute({
      sql: `UPDATE profiles
            SET role = ?, is_active = ?, updated_at = ?
            WHERE supabase_user_id = ?`,
      args: [nextRole, nextActive ? 1 : 0, now, input.targetUserId],
    });

    const reason = input.reason?.trim() || null;
    await tx.execute({
      sql: `INSERT INTO audit_logs
              (actor_id, action, entity_type, entity_id, reason, metadata_json)
            VALUES (?, 'PROFILE_ACCESS_CHANGED', 'profile', ?, ?, ?)`,
      args: [
        input.actorId,
        input.targetUserId,
        reason,
        JSON.stringify({
          fromRole: target.role,
          toRole: nextRole,
          fromActive: target.is_active === 1,
          toActive: nextActive,
        }),
      ],
    });

    await tx.commit();
    return {
      supabaseUserId: input.targetUserId,
      role: nextRole,
      isActive: nextActive,
    };
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally {
    tx.close();
  }
}
