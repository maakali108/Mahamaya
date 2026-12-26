import 'server-only';

import type { Client } from '@libsql/client';
import { z } from 'zod';

import { normalizePhone } from '@/lib/utils/phone';

/**
 * v1.3 retailer registration contract. `fullName` is the Owner Name and
 * `phone` is the Mobile Number, retaining the existing wire naming where
 * practical. Password is validated here only for the Supabase Auth boundary;
 * it is deliberately omitted from every Turso insert and audit record.
 *
 * `.strict()` is intentional: role, status, reviewer, and other privileged
 * fields must not be accepted from a public registration request.
 */
export const retailerRegistrationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter the owner name.').max(120),
    shopName: z.string().trim().min(2, 'Enter the shop name.').max(120),
    areaId: z.string().uuid('Select a valid service area.'),
    phone: z
      .string()
      .transform((value) => normalizePhone(value))
      .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.')),
    email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
    state: z.string().trim().min(2, 'Enter the state.').max(100),
    district: z.string().trim().min(2, 'Enter the district.').max(100),
    cityVillage: z.string().trim().min(1, 'Enter the city or village.').max(120),
    pinCode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code.'),
    fullAddress: z.string().trim().min(5, 'Enter the full address.').max(1000),
    gstNumber: z
      .preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
        z.string().trim().toUpperCase().max(15).optional(),
      ),
  })
  .strict();

export type RetailerRegistrationInput = z.infer<typeof retailerRegistrationSchema>;

export interface PendingRetailerRecord {
  supabaseUserId: string;
  status: 'PENDING';
}

/**
 * Create the Turso identity and pending retailer in one transaction.
 *
 * The caller must pass the user ID returned by Supabase Auth verification or
 * the controlled Auth signup flow. This function does not create an Auth user,
 * does not accept a role/status from the request, and does not store a password.
 * Auth and Turso cannot be one distributed transaction; the future API must
 * record and compensate for partial Auth creation failures explicitly.
 */
export async function createPendingRetailer(
  client: Client,
  supabaseUserId: string,
  input: unknown,
): Promise<PendingRetailerRecord> {
  if (!supabaseUserId.trim()) throw new Error('INVALID_IDENTITY');
  const data = retailerRegistrationSchema.parse(input);

  const tx = await client.transaction('write');
  try {
    const area = await tx.execute({
      sql: 'SELECT id FROM areas WHERE id = ? AND is_active = 1',
      args: [data.areaId],
    });
    if (area.rows.length !== 1) throw new Error('INVALID_AREA');

    await tx.execute({
      sql: `INSERT INTO profiles
              (supabase_user_id, email, phone, full_name, role, is_active)
            VALUES (?, ?, ?, ?, 'RETAILER', 1)`,
      args: [supabaseUserId, data.email, data.phone, data.fullName],
    });

    await tx.execute({
      sql: `INSERT INTO retailer_profiles
              (supabase_user_id, shop_name, owner_name, gst_number, state,
               district, city_village, pin_code, full_address, status, area_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    args: [
      supabaseUserId,
      data.shopName,
      data.fullName,
      data.gstNumber ?? null,
      data.state,
      data.district,
      data.cityVillage,
      data.pinCode,
      data.fullAddress,
      data.areaId,
    ],
    });

    await tx.execute({
      sql: `INSERT INTO audit_logs
              (actor_id, action, entity_type, entity_id, metadata_json)
            VALUES (?, 'RETAILER_REGISTERED', 'retailer', ?, '{}')`,
      args: [supabaseUserId, supabaseUserId],
    });

    await tx.commit();
    return { supabaseUserId, status: 'PENDING' };
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally {
    tx.close();
  }
}
