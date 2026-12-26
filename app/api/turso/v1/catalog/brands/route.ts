import { jsonError, jsonOk, newRequestId } from '@/lib/mobile/http';
import { loadTursoCatalogBrands } from '@/lib/turso/catalog';
import { getCoreTursoClient } from '@/lib/turso/core-client';
import {
  requireTursoRequestIdentity,
  tursoApiError,
} from '@/lib/turso/api';

export const dynamic = 'force-dynamic';

/** Isolated Turso replacement for the mobile active-brand read. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  let auth: Awaited<ReturnType<typeof requireTursoRequestIdentity>>;
  try {
    auth = await requireTursoRequestIdentity(request, requestId);
  } catch (cause) {
    return tursoApiError('catalog.brands.identity', requestId, cause);
  }
  if (!auth.ok) return auth.response;
  if (auth.identity.role !== 'RETAILER') {
    return jsonError('forbidden', 'You do not have permission to do that.', {
      status: 403,
      requestId,
    });
  }

  try {
    const brands = await loadTursoCatalogBrands(
      getCoreTursoClient(),
      auth.identity.userId,
    );
    return jsonOk({ brands }, { requestId });
  } catch (cause) {
    return tursoApiError('catalog.brands.read', requestId, cause);
  }
}
