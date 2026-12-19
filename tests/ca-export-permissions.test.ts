import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), createClient: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }));
import { GET } from '@/app/api/ca/reports/[report]/route';

const request = () => new Request('https://example.test/api/ca/reports/sales-register?from=2026-01-01&to=2026-01-31');
const context = () => ({ params: Promise.resolve({ report: 'sales-register' }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.createClient.mockResolvedValue({ rpc: mocks.rpc });
});
describe('CA CSV export permission and error privacy', () => {
  it.each(['business_admin', 'staff', 'salesman', 'retailer'])('rejects %s before making an RPC', async (role) => {
    mocks.requireUser.mockResolvedValue({ role });
    const response = await GET(request(), context());
    expect(response.status).toBe(403);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
  it('lets the accountant export a labeled preparation CSV', async () => {
    mocks.requireUser.mockResolvedValue({ role: 'chartered_accountant' });
    mocks.rpc.mockReturnValue({ returns: vi.fn().mockResolvedValue({ data: { rows: [] }, error: null }) });
    const response = await GET(request(), context());
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('NOT a filed GST return');
    expect(mocks.rpc).toHaveBeenCalledWith('ca_sales_register', { p_from: '2026-01-01', p_to: '2026-01-31' });
  });
  it('does not echo the raw database error', async () => {
    mocks.requireUser.mockResolvedValue({ role: 'chartered_accountant' });
    mocks.rpc.mockReturnValue({ returns: vi.fn().mockResolvedValue({ data: null, error: { message: 'private password OTP phone token' } }) });
    const response = await GET(request(), context());
    expect(response.status).toBe(503);
    expect(await response.text()).toBe('{"error":"Report export is temporarily unavailable."}');
  });
});
