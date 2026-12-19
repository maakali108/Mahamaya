import { describe, expect, it, vi } from 'vitest';
import { logAdminLoadFailure } from '@/lib/diagnostics/admin-load';
import { loadBrandCounts, loadCategoryCounts } from '@/lib/admin/taxonomy-data';
import { supabaseFixture } from './helpers/supabase-fixture';

describe('privacy-safe admin load diagnostics', () => {
  it('logs only a known code and fixed stage, never the error payload', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    logAdminLoadFailure('database.page.load', { code: '42501', message: 'private password and customer' });
    logAdminLoadFailure('database.page.load', { code: 'private password and customer' });
    expect(log.mock.calls).toEqual([
      ['[admin-load]', 'database.page.load', '42501'],
      ['[admin-load]', 'database.page.load', 'unknown'],
    ]);
    log.mockRestore();
  });

  it.each(['categories', 'brands'] as const)('reports %s failures without fabricating counts', async (table) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = supabaseFixture({}, { [table]: { code: '42703', message: 'secret customer data' } });
    const load = table === 'categories' ? loadCategoryCounts : loadBrandCounts;
    await expect(load(client as never)).rejects.toThrow('Catalog counts could not be loaded.');
    expect(log).toHaveBeenCalledWith('[admin-load]', `catalog.${table}.count`, '42703');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret customer data');
    log.mockRestore();
  });
});
