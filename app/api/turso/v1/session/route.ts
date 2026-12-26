import { jsonOk, methodNotAllowed, newRequestId } from '@/lib/mobile/http';
import {
  requireTursoRequestIdentity,
  tursoApiError,
} from '@/lib/turso/api';

export const dynamic = 'force-dynamic';

/**
 * GET /api/turso/v1/session
 *
 * A Turso-backed session bootstrap for the controlled migration API. The
 * Supabase token proves identity; Turso proves current role, permissions,
 * active state, and retailer approval. No entitlement is cached in a token or
 * accepted from the request.
 */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  let auth: Awaited<ReturnType<typeof requireTursoRequestIdentity>>;
  try {
    auth = await requireTursoRequestIdentity(request, requestId);
  } catch (cause) {
    return tursoApiError('session.identity', requestId, cause);
  }
  if (!auth.ok) return auth.response;

  const { identity } = auth;
  return jsonOk(
    {
      user: {
        id: identity.userId,
        email: identity.email,
        phone: identity.phone,
        fullName: identity.fullName,
        role: identity.role,
        isActive: true,
      },
      retailer: identity.retailer,
      permissions: identity.permissions,
    },
    { requestId },
  );
}

export async function POST(): Promise<Response> {
  return methodNotAllowed(['GET']);
}
