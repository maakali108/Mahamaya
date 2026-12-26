import { z } from 'zod';

import {
  jsonError,
  jsonOkPage,
  methodNotAllowed,
  newRequestId,
} from '@/lib/mobile/http';
import {
  requireTursoRequestIdentity,
  tursoApiError,
} from '@/lib/turso/api';
import { getCoreTursoClient } from '@/lib/turso/core-client';
import { listPendingRetailers } from '@/lib/turso/core';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

/** GET /api/turso/v1/retailers/pending?limit=50&offset=0 */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  let auth: Awaited<ReturnType<typeof requireTursoRequestIdentity>>;
  try {
    auth = await requireTursoRequestIdentity(request, requestId);
  } catch (cause) {
    return tursoApiError('retailers.pending.identity', requestId, cause);
  }
  if (!auth.ok) return auth.response;
  if (auth.identity.role !== 'SUPER_ADMIN') {
    return jsonError('forbidden', 'Only Super Admin can review retailer registrations.', {
      status: 403,
      requestId,
    });
  }

  const url = new URL(request.url);
  const query = querySchema.safeParse({
    limit: url.searchParams.get('limit') ?? undefined,
    offset: url.searchParams.get('offset') ?? undefined,
  });
  if (!query.success) {
    return jsonError('validation_failed', 'Invalid pagination parameters.', {
      status: 400,
      requestId,
    });
  }

  try {
    const page = await listPendingRetailers(getCoreTursoClient(), auth.identity.userId, query.data);
    return jsonOkPage(page.items, {
      nextCursor: page.nextOffset === null ? null : String(page.nextOffset),
      hasMore: page.nextOffset !== null,
      limit: query.data.limit,
    }, {
      requestId,
      meta: { offset: query.data.offset },
    });
  } catch (cause) {
    if (cause instanceof Error && cause.message === 'FORBIDDEN') {
      return jsonError('forbidden', 'Only Super Admin can review retailer registrations.', {
        status: 403,
        requestId,
      });
    }
    if (cause instanceof Error && cause.message === 'INVALID_PAGINATION') {
      return jsonError('validation_failed', 'Invalid pagination parameters.', {
        status: 400,
        requestId,
      });
    }
    return tursoApiError('retailers.pending', requestId, cause);
  }
}

export async function POST(): Promise<Response> {
  return methodNotAllowed(['GET']);
}
