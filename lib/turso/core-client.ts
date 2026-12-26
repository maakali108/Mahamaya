import 'server-only';

import { createClient, type Client } from '@libsql/client';

let cachedClient: Client | null = null;

function requiredEnvironment(name: 'TURSO_DATABASE_URL' | 'TURSO_AUTH_TOKEN'): string {
  const value = process.env[name]?.trim();
  if (!value) {
    // This is deliberately fail-closed. The legacy optional search cache has a
    // separate client; this client is only for the new authoritative core path.
    throw new Error(`${name} is required for the Turso core backend.`);
  }
  return value;
}

/**
 * Create the server-only client for the new Turso core backend.
 *
 * Unlike the legacy search cache, this function never returns null and never
 * falls back to Supabase. Credentials are read only from server environment
 * variables and are never included in logs or client/APK configuration.
 */
export function getCoreTursoClient(): Client {
  if (cachedClient) return cachedClient;

  cachedClient = createClient({
    url: requiredEnvironment('TURSO_DATABASE_URL'),
    authToken: requiredEnvironment('TURSO_AUTH_TOKEN'),
  });
  return cachedClient;
}

/** Test-only reset; production callers should not need to reset the client. */
export function resetCoreTursoClientForTests(): void {
  cachedClient?.close();
  cachedClient = null;
}
