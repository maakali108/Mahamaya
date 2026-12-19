import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { supabaseFixture } from './helpers/supabase-fixture';
const mocks = vi.hoisted(() => ({ guard: vi.fn(), client: vi.fn(), service: vi.fn(), cleanup: vi.fn() }));
vi.mock('@/lib/admin/control-center/guard', () => ({ requireSuperAdmin: mocks.guard }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.client, createServiceRoleClient: mocks.service }));
vi.mock('@/lib/admin/cleanup-actions', () => ({ runCleanupDryRun: mocks.cleanup }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { deleteUnusedFilesAction, executeDeletionAction, exportRecordsAction, getRecordDetailAction, issueStorageDeleteToken, prepareDeletionAction, runTemporaryDataDryRunAction } from '@/lib/database-management/actions';
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
beforeEach(() => { vi.resetAllMocks(); mocks.guard.mockResolvedValue({ id }); vi.stubEnv('DB_MANAGEMENT_SIGNING_SECRET', 'x'.repeat(40)); });
afterEach(() => vi.unstubAllEnvs());
describe('database management privacy and fail-closed deletion', () => {
  it('blocks unauthorized requests before constructing a client', async () => {
    mocks.guard.mockRejectedValue(new Error('unauthorized'));
    await expect(exportRecordsAction('products', { page: 1 })).rejects.toThrow('unauthorized');
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it('does not expose database errors from detail and export', async () => {
    const client = supabaseFixture({}, { products: 'email token password postgres://sensitive' });
    mocks.client.mockResolvedValue(client);
    await expect(getRecordDetailAction('products', id)).rejects.toThrow('Record could not be loaded.');
    await expect(exportRecordsAction('products', { page: 1 })).rejects.toThrow('Export failed.');
  });
  it('does not echo dry-run errors or exceptions', async () => {
    mocks.cleanup.mockResolvedValueOnce({ ok: false, error: 'private secret' }).mockRejectedValueOnce(new Error('private secret'));
    await expect(runTemporaryDataDryRunAction()).resolves.toEqual({ ok: false, error: 'Cleanup dry run failed.' });
    await expect(runTemporaryDataDryRunAction()).resolves.toEqual({ ok: false, error: 'Cleanup dry run failed.' });
  });
  it('refuses replay-prone file deletion before any storage or database write', async () => {
    const client = supabaseFixture(); mocks.client.mockResolvedValue(client);
    const files = [{ bucket: 'product-images', path: 'example.png' }];
    const token = await issueStorageDeleteToken(files);
    const input = { files, token, typedConfirmation: 'DELETE FILES' };
    const results = await Promise.allSettled([deleteUnusedFilesAction(input), deleteUnusedFilesAction(input)]);
    expect(results.every((result) => result.status === 'rejected' && result.reason.message.includes('temporarily disabled'))).toBe(true);
    expect(client.queries).toHaveLength(0);
    expect(mocks.service).not.toHaveBeenCalled();
  });
  it('refuses a valid record deletion token before performing a write', async () => {
    const client = supabaseFixture({ products: [{ id, name: 'fixture' }] });
    mocks.client.mockResolvedValue(client);
    const preview = await prepareDeletionAction('products', [id]);
    const before = client.queries.length;
    await expect(executeDeletionAction({ table: 'products', ids: [id], token: preview.token, typedConfirmation: 'products' })).rejects.toThrow('temporarily disabled');
    expect(client.queries.slice(before)).toHaveLength(0);
  });
  it('rejects a forged record deletion token without performing a write', async () => {
    const client = supabaseFixture(); mocks.client.mockResolvedValue(client);
    await expect(executeDeletionAction({ table: 'products', ids: [id], token: 'bad.token', typedConfirmation: 'products' })).rejects.toThrow('Invalid confirmation token.');
    expect(client.queries).toHaveLength(0);
  });
});
