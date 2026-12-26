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
import { updateProfileAccess } from '@/lib/turso/admin';
import { getCoreTursoClient } from '@/lib/turso/core-client';
import { MAHAMAYA_ROLES } from '@/lib/turso/core';

export const dynamic = 'force-dynamic';

const targetIdSchema = z.string().uuid();
const accessSchema = z
  .object({
    role: z.enum(MAHAMAYA_ROLES).optional(),
    isActive: z.boolean().optional(),
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .strict()
  .refine((value) => value.role !== undefined || value.isActive !== undefined, {
    message: 'Provide a role or active-state change.',
  });

function accessError(cause: unknown, requestId: string): Response {
  const code = cause instanceof Error ? cause.message : '';
  if (code === 'FORBIDDEN') {
    return jsonError('forbidden', 'Only Super Admin can change profile access.', {
      status: 403,
      requestId,
    });
  }
  if (code === 'NOT_FOUND') {
    return jsonError('not_found', 'Profile was not found.', { status: 404, requestId });
  }
  if (code === 'LAST_SUPER_ADMIN') {
    return jsonError(
      'conflict',
      'A different active Super Admin is required before changing the last one.',
      { status: 409, requestId },
    );
  }
  if (code === 'INVALID_STATE' || code === 'NO_CHANGE') {
    return jsonError('conflict', 'The requested profile access change is not valid.', {
      status: 409,
      requestId,
    });
  }
  if (code === 'INVALID_ROLE') {
    return jsonError('validation_failed', 'The requested role is not valid.', {
      status: 400,
      requestId,
    });
  }
  return tursoApiError('profiles.access', requestId, cause);
}

/** PATCH /api/turso/v1/admin/profiles/{id}/access */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const requestId = newRequestId();
  let auth: Awaited<ReturnType<typeof requireTursoRequestIdentity>>;
  try {
    auth = await requireTursoRequestIdentity(request, requestId);
  } catch (cause) {
    return tursoApiError('profiles.access.identity', requestId, cause);
  }
  if (!auth.ok) return auth.response;
  if (auth.identity.role !== 'SUPER_ADMIN') {
    return jsonError('forbidden', 'Only Super Admin can change profile access.', {
      status: 403,
      requestId,
    });
  }

  const target = targetIdSchema.safeParse((await context.params).id);
  if (!target.success) {
    return jsonError('not_found', 'Profile was not found.', { status: 404, requestId });
  }
  const body = await parseJsonBody(request, accessSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const profile = await updateProfileAccess(getCoreTursoClient(), {
      actorId: auth.identity.userId,
      targetUserId: target.data,
      role: body.data.role,
      isActive: body.data.isActive,
      reason: body.data.reason,
    });
    return jsonOk(
      {
        profile: {
          id: profile.supabaseUserId,
          role: profile.role,
          isActive: profile.isActive,
        },
      },
      { requestId },
    );
  } catch (cause) {
    return accessError(cause, requestId);
  }
}

export async function GET(): Promise<Response> {
  return methodNotAllowed(['PATCH']);
}

export async function POST(): Promise<Response> {
  return methodNotAllowed(['PATCH']);
}
