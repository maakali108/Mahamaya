import 'server-only';

// Only fixed labels and a closed set of protocol codes may reach logs. Never
// log an error object, message, query, filter, URL, identity or database row.
const SAFE_CODES = new Set(['42501', '42P01', '42703', '57014', 'PGRST116', 'PGRST123', 'PGRST202', 'PGRST301']);
export type AdminLoadStage = 'catalog.categories.count' | 'catalog.brands.count' | 'catalog.categories.list' | 'catalog.brands.list' | 'database.page.load' | 'database.records.load';

export function logAdminLoadFailure(stage: AdminLoadStage, error: unknown): void {
  const code = error && typeof error === 'object' && 'code' in error ? (error as { code?: unknown }).code : null;
  console.error('[admin-load]', stage, typeof code === 'string' && SAFE_CODES.has(code) ? code : 'unknown');
}
