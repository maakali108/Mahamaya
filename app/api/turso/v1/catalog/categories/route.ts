import { jsonError, jsonOk, newRequestId } from '@/lib/mobile/http';
import { loadTursoCatalogCategories } from '@/lib/turso/catalog';
import { getCoreTursoClient } from '@/lib/turso/core-client';
import {
  requireTursoRequestIdentity,
  tursoApiError,
} from '@/lib/turso/api';

export const dynamic = 'force-dynamic';

/** Isolated Turso replacement for the mobile active-category read. */
export async function GET(request: Request): Promise<Response> {
  const requestId = newRequestId();
  let auth: Awaited<ReturnType<typeof requireTursoRequestIdentity>>;
  try {
    auth = await requireTursoRequestIdentity(request, requestId);
  } catch (cause) {
    return tursoApiError('catalog.categories.identity', requestId, cause);
  }
  if (!auth.ok) return auth.response;
  if (auth.identity.role !== 'RETAILER') {
    return jsonError('forbidden', 'You do not have permission to do that.', {
      status: 403,
      requestId,
    });
  }

  try {
    const categories = await loadTursoCatalogCategories(
      getCoreTursoClient(),
      auth.identity.userId,
    );
    return jsonOk({ categories }, { requestId });
  } catch (cause) {
    return tursoApiError('catalog.categories.read', requestId, cause);
  }
}
