import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadBrandCounts, loadCategoryCounts } from '@/lib/admin/taxonomy-data';
import { supabaseFixture } from './helpers/supabase-fixture';

const mocks = vi.hoisted(() => ({ guard: vi.fn(), overview: vi.fn(), browse: vi.fn() }));
vi.mock('@/lib/admin/guard', () => ({ requirePagePermission: mocks.guard }));
vi.mock('@/lib/database-management/actions', () => ({
  getTableOverviewAction: mocks.overview,
  browseRecordsAction: mocks.browse,
}));
vi.mock('@/components/database-management/manager', () => ({ DatabaseManager: () => null }));
import DatabaseManagementPage from '@/app/admin/database-management/page';

describe('admin taxonomy hub counts', () => {
  it.each(['categories', 'brands'] as const)('%s reports genuine counts, and retry issues a new read after failure', async (table) => {
    const load = table === 'categories' ? loadCategoryCounts : loadBrandCounts;
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = supabaseFixture({}, { [table]: { code: '42501', message: 'private message' } });
    await expect(load(failed as never)).rejects.toThrow('Catalog counts could not be loaded.');
    const recovered = supabaseFixture({ [table]: [{ id: 'a', is_active: true }, { id: 'b', is_active: false }] });
    await expect(load(recovered as never)).resolves.toEqual({ total: 2, active: 1 });
    expect(recovered.queries).toHaveLength(2);
    errorLog.mockRestore();
  });
});

describe('database management server page', () => {
  beforeEach(() => {
    mocks.guard.mockReset(); mocks.overview.mockReset(); mocks.browse.mockReset();
  });
  it('requires the database permission before loading data', async () => {
    mocks.guard.mockRejectedValue(new Error('unauthorized'));
    await expect(DatabaseManagementPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('unauthorized');
    expect(mocks.guard).toHaveBeenCalledWith('database.manage');
    expect(mocks.overview).not.toHaveBeenCalled();
    expect(mocks.browse).not.toHaveBeenCalled();
  });
  it('loads the page after an authorized request', async () => {
    mocks.guard.mockResolvedValue({ role: 'super_admin' });
    mocks.overview.mockResolvedValue({}); mocks.browse.mockResolvedValue({});
    const page = await DatabaseManagementPage({ searchParams: Promise.resolve({}) });
    expect(renderToStaticMarkup(page)).toContain('Database Management');
    expect(mocks.browse).toHaveBeenCalledTimes(1);
  });
  it('reports query failures without returning their raw text and retries with a new request', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.guard.mockResolvedValue({ role: 'super_admin' });
    mocks.overview.mockResolvedValue({});
    mocks.browse.mockRejectedValueOnce(new Error('private secret data')).mockResolvedValueOnce({});
    await expect(DatabaseManagementPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('Database management data could not be loaded.');
    await expect(DatabaseManagementPage({ searchParams: Promise.resolve({}) })).resolves.toBeTruthy();
    expect(mocks.browse).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain('private secret data');
    log.mockRestore();
  });
});
