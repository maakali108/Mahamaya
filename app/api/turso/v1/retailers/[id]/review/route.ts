import { z } from 'zod';

import {
  jsonError,
  jsonOk,
  methodNotAllowed,
  newRequestId,
  parseJsonBody,
} from '@/lib/mobile/http';
import {
  requireTursoRequestIdentity,
  tursoApiError,
} from '@/lib/turso/api';
import { getCoreTursoClient } from '@/lib/turso/core-client';
import { reviewRetailerRegistration } from '@/lib/turso/core';

export const dynamic = 'force-dynamic';

const targetIdSchema = z.string().uuid();
const reviewSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    reason: z.string().trim().max(1000).optional(),
  })
  .strict();

function reviewError(cause: unknown, requestId: string): Response {
  const code = cause instanceof Error ? cause.message : '';
  if (code === 'FORBIDDEN') {
    return jsonError('forbidden', 'Only Super Admin can review retailer registration.', {
      status: 403,
      requestId,
    });
  }
  if (code === 'NOT_FOUND') {
    return jsonError('not_found', 'Retailer registration was not found.', { status: 404, requestId });
  }
  if (code === 'INVALID_STATE' || code === 'INVALID_DECISION') {
    return jsonError('conflict', 'Retailer registration is not pending review.', {
      status: 409,
      requestId,
    });
  }
  return tursoApiError('retailers.review', requestId, cause);
}

/**
 * POST /api/turso/v1/retailers/{id}/review
 *
 * The actor is the verified Supabase user ID resolved to an active Turso
 * SUPER_ADMIN profile. The target ID is route input, never a client-supplied
 * actor/role/approval field. The repository repeats the actor check inside the
 * write transaction and records approval/rejection plus an audit event.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const requestId = newRequestId();
  let auth: Awaited<ReturnType<typeof requireTursoRequestIdentity>>;
  try {
    auth = await requireTursoRequestIdentity(request, requestId);
  } catch (cause) {
    return tursoApiError('retailers.review.identity', requestId, cause);
  }
  if (!auth.ok) return auth.response;
  if (auth.identity.role !== 'SUPER_ADMIN') {
    return jsonError('forbidden', 'Only Super Admin can review retailer registration.', {
      status: 403,
      requestId,
    });
  }

  const target = targetIdSchema.safeParse((await context.params).id);
  if (!target.success) {
    return jsonError('not_found', 'Retailer registration was not found.', { status: 404, requestId });
  }

  const body = await parseJsonBody(request, reviewSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const result = await reviewRetailerRegistration(getCoreTursoClient(), {
      actorId: auth.identity.userId,
      supabaseUserId: target.data,
      decision: body.data.decision,
      reason: body.data.reason,
    });
    return jsonOk(
      { retailer: { id: target.data, status: result.status } },
      { requestId },
    );
  } catch (cause) {
    return reviewError(cause, requestId);
  }
}

export async function GET(): Promise<Response> {
  return methodNotAllowed(['POST']);
}
