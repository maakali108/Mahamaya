'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { requireSuperAdmin } from '@/lib/admin/control-center/guard';
import { recordSuperAdminAudit } from '@/lib/admin/super-admin-audit';
import { normalizePhone } from '@/lib/utils/phone';
import { createStaffAction, type TeamFormState } from '@/lib/admin/team-actions';
import {
  DIRECT_CREATE_ACCOUNTS,
  DIRECT_CREATE_ROLE_LABELS,
  type DirectCreateAccountType,
} from '@/lib/accounts/rules';

/**
 * Direct Super Admin account creation from the Staff Add screen — the owner
 * requirement: Ajay Kumar (AJAY GENERAL Business Admin) and the Chartered
 * Accountant are added like staff, with the password typed by the owner.
 * NO invitation email, NO invitation acceptance, NO link.
 *
 * SEVEN SERVER-SIDE CHECKS, in this order — none of them is the UI:
 *   1. Staff/salesman types delegate to the existing `createStaffAction`,
 *      which requires `team.manage` (admin + super_admin only — a Business
 *      Admin, a CA or plain staff calling directly is refused there).
 *   2. Privileged types call `requireSuperAdmin()` FIRST: an authenticated,
 *      active Super Admin, checked against the profile row on every request.
 *      Business Admin / CA / staff callers are refused before any parsing.
 *   3. The account TYPE is validated by a closed zod enum — the role is
 *      mapped server-side from the type through DIRECT_CREATE_ACCOUNTS;
 *      a client-supplied `role` field is never read for privileged types,
 *      and `super_admin` is not a member of any accepted enum.
 *   4. The email must equal the owner-pinned address for that type, and the
 *      password confirmation must match — both checked server-side.
 *   5. Best-effort rate check from audit rows. It is not an atomic limiter:
 *      concurrent requests and unaudited failures can evade the count.
 *   6. The database RPC `create_account_invite` re-checks
 *      `current_user_role() = 'super_admin'` itself and reserves the one-time
 *      authorization row (0129); `handle_new_user()` consumes it and assigns
 *      the role — roles never come from user_metadata. Migration 0131's
 *      partial unique index, when actually installed, is the race-safe
 *      role-uniqueness backstop; it is absent in the observed live schema.
 *   7. `auth.admin.createUser()` runs ONLY here, server-side, with the
 *      owner-typed password; the service-role key never leaves the server.
 *      The password is passed to the Auth API in memory and is NEVER logged,
 *      audited, put in a URL, or written to profiles/application tables.
 *      The email is confirmed at creation (email_confirm: true) — the same
 *      policy the existing staff flow uses; no confirmation email is sent.
 *
 * Partial-failure safety (compensating workflow):
 *   - returned Auth errors trigger best-effort invite cleanup; failures are
 *     reported, not assumed clean; a thrown request has an unknown outcome.
 *   - profile verification failure triggers best-effort Auth user deletion;
 *     deletion failure is reported and requires investigation.
 *   - the audit helper is best-effort and does not cover every failure.
 *
 * CSRF: this is a Next.js Server Action ('use server') — Next validates the
 * Origin/Host header of every action POST, so a cross-site form post cannot
 * invoke it. Defense-in-depth: requireSuperAdmin + the RPC's own role check
 * + RLS (no API write policy on account_invites).
 */

export type AccountFormState = {
  error?: string;
  /** Rendered once after a successful creation. Never contains a password. */
  created?: {
    fullName: string;
    email: string;
    roleLabel: string;
    status: string;
  };
} | null;

const privilegedSchema = z.object({
  accountType: z.enum(['business_admin', 'chartered_accountant']),
  fullName: z.string().trim().min(2, 'Enter a full name.'),
  email: z.string().trim().email('Enter a valid email address.'),
  phone: z.string().transform((value) => normalizePhone(value) ?? '').pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.')),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be 128 characters or fewer.'),
  confirmPassword: z.string().min(1, 'Re-enter the password to confirm it.'),
});

/** Attempts per Super Admin per window, counted from append-only audit rows. */
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export async function createAccountAction(
  prevState: AccountFormState,
  formData: FormData
): Promise<AccountFormState> {
  const accountType = String(formData.get('accountType') ?? 'staff');

  // Staff / salesman keep the existing, unchanged creation path (invite +
  // handle_new_user, team.manage guard, phone uniqueness checks).
  if (accountType === 'staff' || accountType === 'salesman') {
    return createStaffAction(prevState as TeamFormState, formData);
  }

  // Privileged types: Super Admin only — checked before any validation so a
  // Business Admin, CA or staff member learns nothing from the error shape.
  const actor = await requireSuperAdmin();

  // Closed set: the role is derived from this type server-side. `super_admin`
  // (or any forged value) is refused before the schema even runs.
  if (accountType !== 'business_admin' && accountType !== 'chartered_accountant') {
    return { error: 'Choose a valid account type.' };
  }

  const parsed = privilegedSchema.safeParse({
    accountType,
    fullName: formData.get('fullName'),
    email: formData.get('email'),
    phone: formData.get('phone'),
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input.' };
  }
  const { fullName, phone, password, confirmPassword } = parsed.data;
  const email = parsed.data.email.trim().toLowerCase();
  const role = parsed.data.accountType as DirectCreateAccountType;

  if (password !== confirmPassword) {
    return { error: 'Passwords do not match.' };
  }

  // The address is owner-pinned, never client-chosen.
  const pinned = DIRECT_CREATE_ACCOUNTS[role];
  if (email !== pinned.email) {
    return {
      error: `The ${DIRECT_CREATE_ROLE_LABELS[role]} must use the owner-supplied address (${pinned.email}).`,
    };
  }

  const supabase = await createClient();

  // Best-effort audit-based rate check; not atomic under concurrent requests
  // and not every failed attempt produces an audit row.
  const cutoff = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString();
  const { count: recentAttempts, error: rateLimitError } = await supabase
    .from('super_admin_audit_logs' as never)
    .select('id', { count: 'exact', head: true } as never)
    .eq('actor_id', actor.id)
    .in('action', ['ACCOUNT_INVITE_CREATED', 'ADMIN_ACCOUNT_CREATED'])
    .gte('created_at', cutoff);
  if (rateLimitError || recentAttempts === null) {
    return { error: 'Unable to verify the creation rate limit. Nothing was created.' };
  }
  if (recentAttempts >= RATE_LIMIT_MAX) {
    return {
      error: `Rate limit: at most ${RATE_LIMIT_MAX} privileged accounts may be created per 15 minutes. Wait a few minutes and try again.`,
    };
  }

  // The role pre-check is not race-safe without 0131's unique index.
  // Confirm the migration exists before deploying this flow.
  const { data: existingRoleProfile, error: roleCheckError } = await supabase
    .from('profiles' as never)
    .select('id')
    .eq('role', role)
    .maybeSingle();
  if (roleCheckError) return { error: 'Unable to verify existing accounts. Nothing was created.' };
  if (existingRoleProfile) {
    return {
      error: `A ${DIRECT_CREATE_ROLE_LABELS[role]} account already exists. Manage it from Accounts & Access instead of creating another.`,
    };
  }

  const adminClient = createServiceRoleClient();

  // Never delete an existing invitation: another workflow may own it.
  // A conflict is reported by the reservation RPC and requires review.

  // 6) Reserve the one-time authorization (the RPC re-checks Super Admin in
  // PostgreSQL and writes its own ACCOUNT_INVITE_CREATED audit row).
  const { data: inviteId, error: inviteError } = await supabase.rpc(
    'create_account_invite' as never,
    {
      p_email: pinned.email,
      p_role: role,
      p_expires_hours: 1,
      p_label: pinned.label,
    } as never
  );
  if (inviteError || !inviteId) {
    const message = inviteError?.message ?? '';
    if (message.includes('ACCOUNT_INVITE_DUPLICATE')) {
      return { error: 'ACCOUNT_INVITE_DUPLICATE: an authorization already exists for this email. Review it before retrying.' };
    }
    return {
      error:
        'The account could not be authorised. Nothing was created; check the address and try again.',
    };
  }

  // 7) Create the auth user with the owner-typed password — server-side only.
  //    handle_new_user() (0129) consumes the invite and assigns the role; the
  //    real mobile number is stored by the trigger in profiles.phone.
  let authResult: Awaited<ReturnType<typeof adminClient.auth.admin.createUser>>;
  try {
    authResult = await adminClient.auth.admin.createUser({
      email: pinned.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone },
    });
  } catch {
    // The server may have committed despite a transport failure. Do not delete
    // a potentially in-flight reservation or log/return the exception object.
    return { error: 'Account creation outcome is unknown. Contact support to verify it before retrying.' };
  }
  const { data: created, error: createError } = authResult;

  if (createError || !created?.user) {
    // Compensate: remove the reserved invite so a retry starts clean.
    const { error: cleanupError } = await adminClient.from('account_invites' as never).delete().eq('id', String(inviteId)).is('consumed_at', null);
    if (cleanupError) return { error: 'Account creation failed and authorization cleanup could not be confirmed. Contact support before retrying.' };
    const message = (createError?.message ?? '').toLowerCase();
    if (
      message.includes('already registered') ||
      message.includes('already been registered') ||
      message.includes('already exists')
    ) {
      return { error: 'An account with this email already exists.' };
    }
    if (message.includes('phone_already_registered')) {
      // The trigger maps every unique violation to this code, including the
      // singleton role index; do not claim the phone alone caused it.
      return { error: 'The phone number or account role may already be in use. Review existing accounts before retrying.' };
    }
    return {
      error: 'The account could not be created. Check the account details and contact support before retrying.',
    };
  }

  // Verify the profile created by the trigger; fail closed on any mismatch.
  const { data: profile } = await adminClient
    .from('profiles' as never)
    .select('role, full_name, phone, is_active')
    .eq('id', created.user.id)
    .maybeSingle<{ role: string; full_name: string; phone: string; is_active: boolean }>();
  if (profile?.role !== role || !profile.is_active || profile.full_name !== fullName || profile.phone !== phone) {
    const { error: rollbackError } = await adminClient.auth.admin.deleteUser(created.user.id);
    if (rollbackError) {
      return { error: 'Account verification failed and rollback could not be confirmed. Contact support immediately; do not retry.' };
    }
    return {
      error:
        'The account profile could not be verified and has been rolled back. Investigate before retrying.',
    };
  }

  // Append-only audit: creator, target email, assigned role, timestamp.
  // The password is deliberately absent from this payload.
  await recordSuperAdminAudit(supabase, {
    actorId: actor.id,
    actorRole: actor.role,
    action: 'ADMIN_ACCOUNT_CREATED',
    targetProfileId: created.user.id,
    afterData: {
      email: pinned.email,
      role,
      full_name: fullName,
      flow: 'direct_staff_add',
    },
    reason:
      'Direct Super Admin account creation from the Staff Add screen (password set by the owner; no invitation email sent).',
  });

  revalidatePath('/admin/team');

  return {
    created: {
      fullName,
      email: pinned.email,
      roleLabel: DIRECT_CREATE_ROLE_LABELS[role],
      status: 'Active — email confirmed',
    },
  };
}
