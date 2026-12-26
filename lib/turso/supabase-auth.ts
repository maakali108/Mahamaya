import 'server-only';

import { createClient } from '@supabase/supabase-js';

import type { CoreAuthVerifier } from './identity';

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for Supabase Auth verification.`);
  return value;
}

/**
 * Build a server-only Supabase Auth verifier. It uses the public anon key only
 * for GoTrue token verification and never creates a PostgREST client or reads
 * an application table. The service-role key is not needed for this boundary.
 */
export function createSupabaseCoreAuthVerifier(): CoreAuthVerifier {
  const supabase = createClient(
    requiredEnvironment('NEXT_PUBLIC_SUPABASE_URL'),
    requiredEnvironment('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  return async (accessToken) => {
    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error || !data.user) return null;
    return {
      id: data.user.id,
      email: data.user.email ?? null,
      phone: data.user.phone ?? null,
    };
  };
}
