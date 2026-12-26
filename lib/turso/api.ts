import 'server-only';

import type { Client } from '@libsql/client';

import { jsonError } from '@/lib/mobile/http';

import { getCoreTursoClient } from './core-client';
import {
  resolveCoreIdentity,
  type CoreIdentity,
  type CoreIdentityFailureCode,
  type CoreAuthVerifier,
} from './identity';
import { createSupabaseCoreAuthVerifier } from './supabase-auth';

export interface TursoRequestDependencies {
  client: Client;
  verifyAuthUser: CoreAuthVerifier;
}

export type TursoRequestIdentity =
  | { ok: true; identity: CoreIdentity }
  | { ok: false; response: Response };

/** Tokens are accepted only from the Authorization header. */
export function tursoBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function identityFailure(code: CoreIdentityFailureCode, requestId: string): Response {
  const common = { requestId };
  switch (code) {
    case 'missing_token':
      return jsonError('missing_token', 'Sign in to continue.', { status: 401, ...common });
    case 'invalid_token':
      return jsonError('invalid_token', 'Your session is no longer valid. Please sign in again.', {
        status: 401,
        ...common,
      });
    case 'account_inactive':
      return jsonError('account_inactive', 'This account is not active.', {
        status: 403,
        ...common,
      });
    case 'retailer_not_approved':
      // Do not disclose whether a shop is pending, rejected, suspended, or
      // missing. Every non-ACTIVE retailer state has the same protected API
      // result; the account-state screen can be refined without weakening the
      // authorization gate.
      return jsonError('retailer_pending_approval', 'Retailer access is not active.', {
        status: 403,
        ...common,
      });
  }
}

/**
 * Resolve the request identity using verified Supabase Auth + Turso. Optional
 * dependencies are a test seam only; production handlers use the server-only
 * environment-backed adapters. No identity field is read from the request body.
 */
export async function requireTursoRequestIdentity(
  request: Request,
  requestId: string,
  dependencies?: TursoRequestDependencies,
): Promise<TursoRequestIdentity> {
  const token = tursoBearerToken(request);
  if (!token) return { ok: false, response: identityFailure('missing_token', requestId) };

  const client = dependencies?.client ?? getCoreTursoClient();
  const verifyAuthUser = dependencies?.verifyAuthUser ?? createSupabaseCoreAuthVerifier();
  const result = await resolveCoreIdentity(client, token, verifyAuthUser);
  if (!result.ok) return { ok: false, response: identityFailure(result.code, requestId) };
  return { ok: true, identity: result.identity };
}

/** Sanitize infrastructure failures at the HTTP boundary. */
export function tursoApiError(scope: string, requestId: string, cause: unknown): Response {
  // Do not log or return raw driver/provider errors: they can contain database
  // URLs, credentials, SQL, or other sensitive implementation details.
  const detail = cause instanceof Error ? cause.name : typeof cause;
  console.error(`[turso-api:${scope}] requestId=${requestId} ${detail}`);
  return jsonError('database_unavailable', 'The service is temporarily unavailable. Please try again.', {
    status: 503,
    requestId,
  });
}
